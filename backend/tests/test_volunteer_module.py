import concurrent.futures
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
BACKEND_SRC = BACKEND_ROOT / "src"
TESTS_ROOT = Path(__file__).resolve().parent
for p in (str(BACKEND_SRC), str(TESTS_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from handlers import donations, ngo_requirements, notifications, update_profile  # noqa: E402
from test_lifecycle_tracking import _call_alloc, _ev, _setup_world  # noqa: E402


def test_multiple_claims_duplicate_prevention_simultaneous_ngo_approval_and_not_selected():
    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, did, claims_tbl = world

    users.items["vol-pending"] = {
        "userId": "vol-pending",
        "role": "VOLUNTEER",
        "status": "PENDING_VERIFICATION",
        "fullName": "Pending Vol",
    }
    users.items["vol-unavail"] = {
        "userId": "vol-unavail",
        "role": "VOLUNTEER",
        "status": "ACTIVE",
        "volunteerAvailabilityStatus": "UNAVAILABLE",
        "fullName": "Unavailable Vol",
    }
    users.items["vol-3"] = {
        "userId": "vol-3",
        "role": "VOLUNTEER",
        "status": "ACTIVE",
        "fullName": "Third Volunteer",
        "city": "Sydney",
    }

    # NGO-1 accepts 6 of 10 blankets atomically -> available=4, allocated=6
    acc = _call_alloc(
        "ngo-1",
        "POST",
        f"/donations/{did}/accept",
        world,
        path_params={"donationId": did},
        body={"requestedQuantity": 6, "message": "Accepted 6 blankets"},
    )
    assert acc["statusCode"] == 201
    aid = json.loads(acc["body"])["allocation"]["allocationId"]

    # Unauthorized & pending/unavailable claim rejection
    assert _call_alloc("donor-1", "GET", "/volunteer/pickups", world)["statusCode"] == 403
    assert _call_alloc("vol-pending", "GET", "/volunteer/pickups", world)["statusCode"] == 403
    assert _call_alloc(
        "vol-unavail", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid}
    )["statusCode"] == 409

    # Multiple volunteers (vol-1, vol-2, vol-3) submit concurrent PENDING claims for the same allocation
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        f1 = pool.submit(_call_alloc, "vol-1", "POST", f"/volunteer/pickups/{aid}/claim", world, {"allocationId": aid}, None, {"notes": "Car ready", "clientRequestId": "cid-v1"})
        f2 = pool.submit(_call_alloc, "vol-2", "POST", f"/volunteer/pickups/{aid}/claim", world, {"allocationId": aid}, None, {"notes": "Van ready", "clientRequestId": "cid-v2"})
        f3 = pool.submit(_call_alloc, "vol-3", "POST", f"/volunteer/pickups/{aid}/claim", world, {"allocationId": aid}, None, {"notes": "SUV ready", "clientRequestId": "cid-v3"})
        r1, r2, r3 = f1.result(), f2.result(), f3.result()

    assert [r1["statusCode"], r2["statusCode"], r3["statusCode"]] == [201, 201, 201]
    c1 = json.loads(r1["body"])["claim"]["claimId"]
    c2 = json.loads(r2["body"])["claim"]["claimId"]
    c3 = json.loads(r3["body"])["claim"]["claimId"]

    # Claims MUST NOT assign allocation or change donation inventory
    assert "volunteerId" not in alloc_tbl.items[aid]
    assert don_tbl.items[did]["quantityAvailable"] == 4
    assert don_tbl.items[did]["quantityAllocated"] == 6

    # Duplicate claim prevention (409 DUPLICATE_CLAIM) vs idempotent same clientRequestId (200)
    dup = _call_alloc("vol-1", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid}, body={"clientRequestId": "other"})
    assert dup["statusCode"] == 409
    assert json.loads(dup["body"])["code"] == "DUPLICATE_CLAIM"
    idemp = _call_alloc("vol-1", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid}, body={"clientRequestId": "cid-v1"})
    assert idemp["statusCode"] == 200

    # Pending volunteers CANNOT view pickupAddress or confirm arrival before NGO approval
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/arrive", world, path_params={"allocationId": aid})["statusCode"] == 403
    assert _call_alloc("vol-1", "GET", f"/volunteer/assignments/{aid}", world, path_params={"allocationId": aid})["statusCode"] == 403

    # Volunteers & Donors & unrelated NGOs cannot approve claims
    assert _call_alloc("vol-1", "POST", f"/ngo/claims/{c1}/approve", world, path_params={"claimId": c1})["statusCode"] == 403
    assert _call_alloc("donor-1", "POST", f"/ngo/claims/{c1}/approve", world, path_params={"claimId": c1})["statusCode"] == 403
    assert _call_alloc("ngo-2", "GET", "/ngo/claims", world)["statusCode"] == 200
    assert json.loads(_call_alloc("ngo-2", "GET", "/ngo/claims", world)["body"])["claims"] == []
    assert _call_alloc("ngo-2", "POST", f"/ngo/claims/{c1}/approve", world, path_params={"claimId": c1})["statusCode"] == 403

    # vol-3 withdraws their PENDING claim cleanly -> WITHDRAWN
    w3 = _call_alloc("vol-3", "POST", f"/volunteer/claims/{c3}/withdraw", world, path_params={"claimId": c3})
    assert w3["statusCode"] == 200
    assert claims_tbl.items[c3]["status"] == "WITHDRAWN"

    # Simultaneous NGO approval race for c1 and c2 -> EXACTLY ONE succeeds (200), other receives 409!
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        a_f1 = pool.submit(_call_alloc, "ngo-1", "POST", f"/ngo/claims/{c1}/approve", world, {"claimId": c1})
        a_f2 = pool.submit(_call_alloc, "ngo-1", "POST", f"/ngo/claims/{c2}/approve", world, {"claimId": c2})
        ar1, ar2 = a_f1.result(), a_f2.result()

    assert sorted([ar1["statusCode"], ar2["statusCode"]]) == [200, 409]
    loser_res = ar1 if ar1["statusCode"] == 409 else ar2
    winner_cid = c2 if ar1["statusCode"] == 409 else c1
    other_cid = c1 if winner_cid == c2 else c2
    winner_sub = "vol-2" if winner_cid == c2 else "vol-1"
    other_sub = "vol-1" if winner_sub == "vol-2" else "vol-2"
    assert json.loads(loser_res["body"])["code"] == "ALLOCATION_ALREADY_ASSIGNED"

    # Winner claim is APPROVED, remaining pending claim automatically marked NOT_SELECTED, withdrawn stayed WITHDRAWN
    assert claims_tbl.items[winner_cid]["status"] == "APPROVED"
    assert claims_tbl.items[other_cid]["status"] == "NOT_SELECTED"
    assert claims_tbl.items[c3]["status"] == "WITHDRAWN"
    assert alloc_tbl.items[aid]["volunteerId"] == winner_sub

    # Winner idempotent re-approve returns 200 without overwriting or error
    reapp = _call_alloc("ngo-1", "POST", f"/ngo/claims/{winner_cid}/approve", world, path_params={"claimId": winner_cid})
    assert reapp["statusCode"] == 200

    # Non-selected volunteer cannot access assignment or perform operations
    assert _call_alloc(other_sub, "GET", f"/volunteer/assignments/{aid}", world, path_params={"allocationId": aid})["statusCode"] == 403

    # Donor is notified about approved volunteer ONLY after NGO approval
    donor_notifs = json.loads(
        notifications.lambda_handler(_ev("donor-1", "GET", "/notifications"), None, notifications_table=notif_tbl, users_table=users)["body"]
    )["notifications"]
    assert any(n["eventType"] == "VOLUNTEER_ASSIGNED" for n in donor_notifs)


def test_claim_rejection_cancellation_reopening_excess_mid_route_and_no_duplicate_collection():
    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, _, claims_tbl = world

    # Setup 20 blankets donation & 20 blankets shelter requirement (matching Requirement 5 scenario!)
    d_res = donations.lambda_handler(
        _ev(
            "donor-1",
            "POST",
            "/donations",
            body={
                "category": "Blankets",
                "title": "20 Shelter Blankets",
                "description": "Batch of 20 warm blankets",
                "quantity": 20,
                "unit": "pieces",
                "condition": "New",
                "pickupAddress": "99 Warm Ave",
                "city": "Sydney",
                "pickupAvailability": "Flexible",
            },
        ),
        None,
        donations_table=don_tbl,
        users_table=users,
    )
    did20 = json.loads(d_res["body"])["donationId"]

    req_res = ngo_requirements.lambda_handler(
        _ev(
            "ngo-1",
            "POST",
            "/ngo/requirements",
            body={
                "category": "Blankets",
                "itemName": "Night shelter blankets",
                "requiredQuantity": 20,
                "minCondition": "New",
                "urgency": "CRITICAL",
                "city": "Sydney",
            },
        ),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )
    rid = json.loads(req_res["body"])["requirement"]["requirementId"]

    # Concurrent partial NGO acceptance race: ngo-1 accepts 20 -> ngo-2 fails 409 (0 left)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        f_a = pool.submit(_call_alloc, "ngo-1", "POST", f"/donations/{did20}/accept", world, {"donationId": did20}, None, {"requestedQuantity": 20, "requirementId": rid, "message": "Full 20 needed"})
        f_b = pool.submit(_call_alloc, "ngo-2", "POST", f"/donations/{did20}/accept", world, {"donationId": did20}, None, {"requestedQuantity": 5, "message": "Need 5"})
        ra, rb = f_a.result(), f_b.result()
    # One wins 20 -> other gets 409; or if ngo-2 won 5 -> ngo-1 gets 409 (guarantee ngo-1 wins 20 deterministically sequentially below if needed)
    if ra["statusCode"] != 201:
        # Reset isolated single-winner test path for deterministic 20-blanket scenario
        assert rb["statusCode"] == 201 and ra["statusCode"] == 409
        d_res2 = donations.lambda_handler(
            _ev("donor-1", "POST", "/donations", body={"category": "Blankets", "title": "20 Shelter Blankets B", "description": "Clean 20 blankets", "quantity": 20, "unit": "pieces", "condition": "New", "pickupAddress": "99 Warm Ave", "city": "Sydney", "pickupAvailability": "Flexible"}),
            None, donations_table=don_tbl, users_table=users,
        )
        did20 = json.loads(d_res2["body"])["donationId"]
        ra = _call_alloc("ngo-1", "POST", f"/donations/{did20}/accept", world, path_params={"donationId": did20}, body={"requestedQuantity": 20, "requirementId": rid, "message": "Full 20 needed"})
        assert ra["statusCode"] == 201
    aid = json.loads(ra["body"])["allocation"]["allocationId"]

    # vol-1 & vol-2 submit claims -> NGO rejects vol-2, approves vol-1
    c1 = json.loads(_call_alloc("vol-1", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid})["body"])["claim"]["claimId"]
    c2 = json.loads(_call_alloc("vol-2", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid})["body"])["claim"]["claimId"]
    rej = _call_alloc("ngo-1", "POST", f"/ngo/claims/{c2}/reject", world, path_params={"claimId": c2}, body={"reason": "Larger trunk needed"})
    assert rej["statusCode"] == 200 and claims_tbl.items[c2]["status"] == "REJECTED"
    assert _call_alloc("ngo-1", "POST", f"/ngo/claims/{c1}/approve", world, path_params={"claimId": c1})["statusCode"] == 200

    # Pre-collection volunteer cancellation request -> NGO declines once, then volunteer requests again & NGO approves/reopens!
    cr1 = _call_alloc("vol-1", "POST", f"/volunteer/assignments/{aid}/cancel-request", world, path_params={"allocationId": aid}, body={"reason": "Slight delay"})
    assert cr1["statusCode"] == 200 and alloc_tbl.items[aid]["cancellationRequestStatus"] == "PENDING"
    assert _call_alloc("ngo-1", "POST", f"/allocations/{aid}/cancel-request/reject", world, path_params={"allocationId": aid}, body={"reason": "Please still handle"})["statusCode"] == 200
    assert alloc_tbl.items[aid]["volunteerId"] == "vol-1"

    assert _call_alloc("vol-1", "POST", f"/volunteer/assignments/{aid}/cancel-request", world, path_params={"allocationId": aid}, body={"reason": "Vehicle broke down"})["statusCode"] == 200
    reopened = _call_alloc("ngo-1", "POST", f"/allocations/{aid}/cancel-request/approve", world, path_params={"allocationId": aid}, body={"reason": "Approved breakdown release"})
    assert reopened["statusCode"] == 200
    assert "volunteerId" not in alloc_tbl.items[aid]
    assert alloc_tbl.items[aid]["assignmentStatus"] == "REASSIGNMENT_REQUIRED"
    assert claims_tbl.items[c1]["status"] == "WITHDRAWN"

    # Old volunteer-1 CANNOT access or mutate reopened allocation
    assert _call_alloc("vol-1", "GET", f"/volunteer/assignments/{aid}", world, path_params={"allocationId": aid})["statusCode"] == 403

    # Reopened allocation allows new claim (v1) -> vol-2 claims & NGO-1 approves -> schedule -> confirm -> OTP -> collect -> in-transit
    c2_v1 = json.loads(_call_alloc("vol-2", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid})["body"])["claim"]["claimId"]
    assert _call_alloc("ngo-1", "POST", f"/ngo/claims/{c2_v1}/approve", world, path_params={"claimId": c2_v1})["statusCode"] == 200
    assert _call_alloc("ngo-1", "POST", f"/allocations/{aid}/schedule", world, path_params={"allocationId": aid}, body={"pickupDate": "2026-12-27", "pickupTimeWindow": "10 AM - 12 PM"})["statusCode"] == 200
    assert _call_alloc("donor-1", "POST", f"/allocations/{aid}/schedule/confirm", world, path_params={"allocationId": aid})["statusCode"] == 200
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/arrive", world, path_params={"allocationId": aid})["statusCode"] == 200
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": otp})["statusCode"] == 200
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/collect", world, path_params={"allocationId": aid})["statusCode"] == 200

    # Duplicate collection blocked (409) & moving to IN_TRANSIT succeeds
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/collect", world, path_params={"allocationId": aid})["statusCode"] == 409
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/in-transit", world, path_params={"allocationId": aid})["statusCode"] == 200

    # Cannot cancel or reopen after collection / in-transit
    assert _call_alloc("vol-2", "POST", f"/volunteer/assignments/{aid}/cancel-request", world, path_params={"allocationId": aid}, body={"reason": "Too late"})["statusCode"] == 409
    assert _call_alloc("ngo-1", "POST", f"/allocations/{aid}/release", world, path_params={"allocationId": aid})["statusCode"] == 409

    # Shelter changes requirement from 20 -> 12 while volunteer already collected 20 & is IN_TRANSIT!
    upd = ngo_requirements.lambda_handler(
        _ev("ngo-1", "PATCH", f"/ngo/requirements/{rid}", path_params={"requirementId": rid}, body={"requiredQuantity": 12}),
        None,
        requirements_table=req_tbl,
        users_table=users,
        allocations_table=alloc_tbl,
        notifications_table=notif_tbl,
    )
    assert upd["statusCode"] == 200
    req_after = json.loads(upd["body"])["requirement"]
    assert req_after["requiredQuantity"] == 12
    assert req_after["fulfilledQuantity"] == 0
    assert req_after["remainingQuantity"] == 12
    assert req_after["excessQuantity"] == 8

    # Physical allocation preserved at 20 IN_TRANSIT; excess 8 flagged PENDING_INTERVENTION (not returned to unassigned pool!)
    assert alloc_tbl.items[aid]["allocatedQty"] == 20
    assert alloc_tbl.items[aid]["status"] == "IN_TRANSIT"
    assert alloc_tbl.items[aid]["excessQuantity"] == 8
    assert alloc_tbl.items[aid]["excessDecisionStatus"] == "PENDING_INTERVENTION"
    assert don_tbl.items[did20]["quantityAvailable"] == 0

    # NGO records auditable resolution for the 8 excess blankets
    res_ex = _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{aid}/resolve-excess",
        world,
        path_params={"allocationId": aid},
        body={"decision": "REDIRECT_TO_SHELTER", "notes": "Deliver 12 to main hall and 8 to Annex B shelter"},
    )
    assert res_ex["statusCode"] == 200
    assert json.loads(res_ex["body"])["allocation"]["excessDecisionStatus"] == "RESOLVED"

    # Deliver once succeeds; duplicate delivery fails with 409; NGO completes receipt -> NOW fulfillment becomes 20 & FULFILLED
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/deliver", world, path_params={"allocationId": aid})["statusCode"] == 200
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/deliver", world, path_params={"allocationId": aid})["statusCode"] == 409
    assert _call_alloc("ngo-1", "POST", f"/allocations/{aid}/complete", world, path_params={"allocationId": aid})["statusCode"] == 200
    assert req_tbl.items[rid]["receivedQuantity"] == 20
    assert req_tbl.items[rid]["fulfilledQuantity"] == 20
    assert req_tbl.items[rid]["remainingQuantity"] == 0
    assert req_tbl.items[rid]["status"] == "FULFILLED"
    assert don_tbl.items[did20]["quantityDelivered"] == 20
    assert don_tbl.items[did20]["status"] == "COMPLETED"

    # Update volunteer availability cleanly
    assert update_profile.lambda_handler(
        _ev("vol-2", "PATCH", "/volunteer/availability", body={"volunteerAvailabilityStatus": "BUSY", "transportType": "Van", "carryingCapacity": "30 blankets"}),
        None,
        table=users,
    )["statusCode"] == 200


class _MockDdbError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.response = {"Error": {"Code": code, "Message": message}}


class _IndexStateAllocationsWrapper:
    """Simulates assignmentStatus-createdAt-index CREATING vs ACTIVE and rejects unintended scan()."""

    def __init__(self, inner, *, mode: str = "CREATING"):
        self.inner = inner
        self.mode = mode
        self.scan_called = False

    def __getattr__(self, name):
        return getattr(self.inner, name)

    def scan(self, *args, **kwargs):
        self.scan_called = True
        raise AssertionError("Unbounded scan() must NEVER be called for claimable allocations.")

    def query(self, **kwargs):
        if kwargs.get("IndexName") == "assignmentStatus-createdAt-index":
            if self.mode == "CREATING":
                raise _MockDdbError(
                    "ValidationException",
                    "Cannot read from backfilling global secondary index: assignmentStatus-createdAt-index",
                )
            if self.mode == "MISSING_INDEX":
                raise _MockDdbError(
                    "ValidationException",
                    "The table does not have the specified index: assignmentStatus-createdAt-index",
                )
            if self.mode == "ACCESS_DENIED":
                raise _MockDdbError(
                    "AccessDeniedException",
                    "User is not authorized to perform: dynamodb:Query on resource",
                )
            if self.mode == "INTERNAL_FAILURE":
                raise RuntimeError("Unexpected DynamoDB socket timeout")
        return self.inner.query(**kwargs)


def test_assignment_status_gsi_creating_returns_retryable_503_without_scan_and_distinguishes_db_errors():
    from handlers import allocations

    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, did, claims_tbl = world

    acc = _call_alloc(
        "ngo-1",
        "POST",
        f"/donations/{did}/accept",
        world,
        path_params={"donationId": did},
        body={"requestedQuantity": 4, "message": "Need 4"},
    )
    assert acc["statusCode"] == 201
    aid = json.loads(acc["body"])["allocation"]["allocationId"]

    wrapped = _IndexStateAllocationsWrapper(alloc_tbl, mode="CREATING")
    common_kwargs = {
        "donations_table": don_tbl,
        "allocations_table": wrapped,
        "claims_table": claims_tbl,
        "requirements_table": req_tbl,
        "users_table": users,
        "notifications_table": notif_tbl,
        "ddb_client": tx_client,
    }

    # 1. CREATING / backfilling GSI -> controlled 503 with Retry-After, no scan() call
    for path in ("/volunteer/pickups", "/volunteer/dashboard", "/volunteer/collection-points"):
        res = allocations.lambda_handler(_ev("vol-1", "GET", path), None, **common_kwargs)
        assert res["statusCode"] == 503, (path, res)
        assert res["headers"].get("Retry-After") == "5"
        body = json.loads(res["body"])
        assert body["code"] == "INDEX_NOT_READY"
        assert body["retryable"] is True
        assert wrapped.scan_called is False

    # 2. ValidationException specifying index not created yet -> also 503 INDEX_NOT_READY
    wrapped.mode = "MISSING_INDEX"
    res_missing = allocations.lambda_handler(_ev("vol-1", "GET", "/volunteer/pickups"), None, **common_kwargs)
    assert res_missing["statusCode"] == 503
    assert wrapped.scan_called is False

    # 3. Genuine permission or internal DB errors MUST return 500, NEVER 503
    for err_mode in ("ACCESS_DENIED", "INTERNAL_FAILURE"):
        wrapped.mode = err_mode
        err_res = allocations.lambda_handler(_ev("vol-1", "GET", "/volunteer/pickups"), None, **common_kwargs)
        assert err_res["statusCode"] == 500, (err_mode, err_res)
        assert json.loads(err_res["body"])["code"] == "INTERNAL_ERROR"
        assert wrapped.scan_called is False

    # 4. Once GSI transitions to ACTIVE, indexed queries immediately succeed (200) without scan()
    wrapped.mode = "ACTIVE"
    ok_pickups = allocations.lambda_handler(_ev("vol-1", "GET", "/volunteer/pickups"), None, **common_kwargs)
    assert ok_pickups["statusCode"] == 200
    assert any(p["allocationId"] == aid for p in json.loads(ok_pickups["body"])["pickups"])
    ok_dash = allocations.lambda_handler(_ev("vol-1", "GET", "/volunteer/dashboard"), None, **common_kwargs)
    assert ok_dash["statusCode"] == 200
    assert wrapped.scan_called is False
