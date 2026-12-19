import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
BACKEND_SRC = BACKEND_ROOT / "src"
TESTS_ROOT = Path(__file__).resolve().parent
for p in (str(BACKEND_SRC), str(TESTS_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from handlers import allocations, donations, ngo_requirements, update_profile  # noqa: E402
from test_lifecycle_tracking import _call_alloc, _ev, _setup_world  # noqa: E402


def test_ngo_requirements_crud_atomic_fulfillment_and_cancel_restore():
    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, did, _ = world

    # Non-NGO cannot create requirement
    assert ngo_requirements.lambda_handler(
        _ev(
            "donor-1",
            "POST",
            "/ngo/requirements",
            body={
                "category": "Blankets",
                "itemName": "Wool blankets",
                "requiredQuantity": 10,
                "minCondition": "New",
                "urgency": "CRITICAL",
                "city": "Sydney",
            },
        ),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )["statusCode"] == 403

    # Pending NGO cannot create requirement
    assert ngo_requirements.lambda_handler(
        _ev(
            "ngo-pending",
            "POST",
            "/ngo/requirements",
            body={
                "category": "Blankets",
                "itemName": "Wool blankets",
                "requiredQuantity": 10,
                "minCondition": "New",
                "urgency": "CRITICAL",
                "city": "Sydney",
            },
        ),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )["statusCode"] == 403

    # Active NGO-1 creates requirement for 6 blankets
    c_res = ngo_requirements.lambda_handler(
        _ev(
            "ngo-1",
            "POST",
            "/ngo/requirements",
            body={
                "category": "Blankets",
                "itemName": "Heavy winter wool blankets",
                "requiredQuantity": 6,
                "minCondition": "Used - Good",
                "urgency": "CRITICAL",
                "requiredByDate": "2026-12-25",
                "city": "Sydney",
                "serviceRadiusKm": 25,
                "pickupCapability": "FULL_PICKUP",
                "allowPartial": True,
                "description": "Night shelter urgent winter stock",
            },
        ),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )
    assert c_res["statusCode"] == 201
    req = json.loads(c_res["body"])["requirement"]
    rid = req["requirementId"]
    assert req["remainingQuantity"] == 6
    assert req["receivedQuantity"] == 0
    assert req["status"] == "ACTIVE"

    # Cross-NGO cannot update or close NGO-1 requirement
    assert ngo_requirements.lambda_handler(
        _ev("ngo-2", "PATCH", f"/ngo/requirements/{rid}", path_params={"requirementId": rid}, body={"urgency": "LOW"}),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )["statusCode"] == 403
    assert ngo_requirements.lambda_handler(
        _ev("ngo-2", "POST", f"/ngo/requirements/{rid}/close", path_params={"requirementId": rid}),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )["statusCode"] == 403

    # NGO-1 matches & directly accepts 6 blankets linked to rid (idempotent with clientRequestId)
    acc1 = _call_alloc(
        "ngo-1",
        "POST",
        f"/donations/{did}/accept",
        world,
        path_params={"donationId": did},
        body={"requestedQuantity": 6, "requirementId": rid, "message": "Accepting for urgent winter shelter", "clientRequestId": "req-key-1"},
    )
    assert acc1["statusCode"] == 201
    aid = json.loads(acc1["body"])["allocation"]["allocationId"]
    assert req_tbl.items[rid]["receivedQuantity"] == 6
    assert req_tbl.items[rid]["remainingQuantity"] == 0
    assert req_tbl.items[rid]["status"] == "FULFILLED"
    assert don_tbl.items[did]["quantityAvailable"] == 4

    # Idempotent retry returns HTTP 200 without double decrementing
    acc1_retry = _call_alloc(
        "ngo-1",
        "POST",
        f"/donations/{did}/accept",
        world,
        path_params={"donationId": did},
        body={"requestedQuantity": 6, "requirementId": rid, "message": "Accepting for urgent winter shelter", "clientRequestId": "req-key-1"},
    )
    assert acc1_retry["statusCode"] == 200
    assert don_tbl.items[did]["quantityAvailable"] == 4

    # Cancelling allocation atomically restores BOTH donation quantityAvailable and requirement remainingQuantity
    can_res = _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{aid}/cancel",
        world,
        path_params={"allocationId": aid},
        body={"reason": "Vehicle breakdown, releasing allocation"},
    )
    assert can_res["statusCode"] == 200
    assert don_tbl.items[did]["quantityAvailable"] == 10
    assert req_tbl.items[rid]["receivedQuantity"] == 0
    assert req_tbl.items[rid]["remainingQuantity"] == 6
    assert req_tbl.items[rid]["status"] == "ACTIVE"

    # Pause & close requirement
    p_res = ngo_requirements.lambda_handler(
        _ev("ngo-1", "PATCH", f"/ngo/requirements/{rid}", path_params={"requirementId": rid}, body={"status": "PAUSED"}),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )
    assert p_res["statusCode"] == 200
    assert json.loads(p_res["body"])["requirement"]["status"] == "PAUSED"

    cl_res = ngo_requirements.lambda_handler(
        _ev("ngo-1", "POST", f"/ngo/requirements/{rid}/close", path_params={"requirementId": rid}),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )
    assert cl_res["statusCode"] == 200
    assert json.loads(cl_res["body"])["requirement"]["status"] == "CLOSED"


def test_ngo_matching_endpoints_and_volunteer_discovery_workload_conflicts():
    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, did, _ = world

    # Give NGO-1 an active requirement & coordinates
    ngo_requirements.lambda_handler(
        _ev(
            "ngo-1",
            "POST",
            "/ngo/requirements",
            body={
                "category": "Blankets",
                "itemName": "Heavy wool blankets",
                "requiredQuantity": 8,
                "minCondition": "Used - Good",
                "urgency": "HIGH",
                "city": "Sydney",
                "serviceRadiusKm": 20,
                "latitude": "-33.8688",
                "longitude": "151.2093",
            },
        ),
        None,
        requirements_table=req_tbl,
        users_table=users,
    )

    # Pending NGO or Donor cannot query /ngo/matches
    assert _call_alloc("ngo-pending", "GET", "/ngo/matches", world)["statusCode"] == 403
    assert _call_alloc("donor-1", "GET", "/ngo/matches", world)["statusCode"] == 403

    # Active NGO fetches ranked matches & detail breakdown WITHOUT pickupAddress
    m_res = _call_alloc("ngo-1", "GET", "/ngo/matches", world, query={"sortBy": "best_match", "category": "Blankets"})
    assert m_res["statusCode"] == 200
    matches = json.loads(m_res["body"])["matches"]
    assert len(matches) == 1
    assert matches[0]["matchScore"] >= 70
    assert matches[0]["matchQuality"] in {"Excellent Match", "Good Match"}
    assert "pickupAddress" not in matches[0]["donation"]
    assert len(matches[0]["reasons"]) >= 2

    md_res = _call_alloc(
        "ngo-1",
        "GET",
        f"/ngo/matches/{did}",
        world,
        path_params={"donationId": did},
    )
    assert md_res["statusCode"] == 200
    assert "pickupAddress" not in json.loads(md_res["body"])["match"]["donation"]

    # Volunteer discovery filters & privacy (no raw phone/email exposed)
    v_res = _call_alloc(
        "ngo-1",
        "GET",
        "/ngo/volunteers",
        world,
        query={"city": "Sydney", "transport": "Car"},
    )
    assert v_res["statusCode"] == 200
    vols = json.loads(v_res["body"])["volunteers"]
    assert len(vols) == 1
    assert vols[0]["userId"] == "vol-1"
    assert "phone" not in vols[0]
    assert "email" not in vols[0]
    assert vols[0]["activeAssignments"] == 0
    assert vols[0]["isAvailable"] is True

    # Accept 4 donations sequentially (2 units each) -> assign vol-1 up to max 3 active tasks -> 4th fails with 409!
    alloc_ids = []
    for idx in range(4):
        d_res = donations.lambda_handler(
            _ev(
                "donor-1",
                "POST",
                "/donations",
                body={
                    "category": "Blankets",
                    "title": f"Extra Batch {idx}",
                    "description": "Warm wool batch",
                    "quantity": 2,
                    "unit": "pieces",
                    "condition": "New",
                    "pickupAddress": "10 Relief St",
                    "city": "Sydney",
                    "pickupAvailability": "Weekends",
                },
            ),
            None,
            donations_table=don_tbl,
            users_table=users,
        )
        new_did = json.loads(d_res["body"])["donationId"]
        acc = _call_alloc(
            "ngo-1",
            "POST",
            f"/donations/{new_did}/accept",
            world,
            path_params={"donationId": new_did},
            body={"requestedQuantity": 2, "message": f"Accept batch {idx}"},
        )
        alloc_ids.append(json.loads(acc["body"])["allocation"]["allocationId"])

    # NGO cannot assign a volunteer who has not submitted a claim -> 409 CLAIM_REQUIRED
    assert _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{alloc_ids[0]}/assign",
        world,
        path_params={"allocationId": alloc_ids[0]},
        body={"volunteerId": "vol-1"},
    )["statusCode"] == 409

    # vol-1 claims all 4 tasks; NGO-1 approves first 3 -> 4th fails max active workload (3)
    for idx in range(4):
        assert _call_alloc(
            "vol-1",
            "POST",
            f"/volunteer/pickups/{alloc_ids[idx]}/claim",
            world,
            path_params={"allocationId": alloc_ids[idx]},
            body={"notes": f"Batch {idx} claim"},
        )["statusCode"] == 201

    for idx in range(3):
        asg = _call_alloc(
            "ngo-1",
            "POST",
            f"/allocations/{alloc_ids[idx]}/assign",
            world,
            path_params={"allocationId": alloc_ids[idx]},
            body={"volunteerId": "vol-1"},
        )
        assert asg["statusCode"] == 200

    # 4th concurrent active task exceeds MAX_VOLUNTEER_CONCURRENT_TASKS (3) -> 409 Conflict
    asg4 = _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{alloc_ids[3]}/assign",
        world,
        path_params={"allocationId": alloc_ids[3]},
        body={"volunteerId": "vol-1"},
    )
    assert asg4["statusCode"] == 409

    # vol-2 claims task 3 & NGO approves
    assert _call_alloc(
        "vol-2",
        "POST",
        f"/volunteer/pickups/{alloc_ids[3]}/claim",
        world,
        path_params={"allocationId": alloc_ids[3]},
    )["statusCode"] == 201
    _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{alloc_ids[3]}/assign",
        world,
        path_params={"allocationId": alloc_ids[3]},
        body={"volunteerId": "vol-2"},
    )
    _call_alloc(
        "ngo-1",
        "POST",
        f"/allocations/{alloc_ids[3]}/schedule",
        world,
        path_params={"allocationId": alloc_ids[3]},
        body={"pickupDate": "2026-12-28", "pickupTimeWindow": "10:00 AM - 12:00 PM"},
    )

    # Profile update supports NGO serviceRadiusKm, pickupCapability & Volunteer skills cleanly
    prof_res = update_profile.lambda_handler(
        _ev(
            "ngo-1",
            "PATCH",
            "/me/profile",
            body={"serviceRadiusKm": 40, "pickupCapability": "FULL_PICKUP", "latitude": "-33.8688", "longitude": "151.2093"},
        ),
        None,
        table=users,
    )
    assert prof_res["statusCode"] == 200
    assert json.loads(prof_res["body"])["serviceRadiusKm"] == "40"
