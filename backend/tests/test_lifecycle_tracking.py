import json
import sys
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
BACKEND_SRC = BACKEND_ROOT / "src"
TESTS_ROOT = Path(__file__).resolve().parent
for p in (str(BACKEND_SRC), str(TESTS_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from handlers import allocations, donations, ngo_requirements, notifications  # noqa: E402
from test_auth_foundation import (  # noqa: E402
    InMemoryUsersTable,
    MockConditionalCheckFailed,
)
from test_donor_donations import InMemoryDonationsTable  # noqa: E402


class InMemoryRequirementsTable:
    def __init__(self):
        self.items = {}

    def get_item(self, Key):
        item = self.items.get(Key["requirementId"])
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        rid = Item["requirementId"]
        if ConditionExpression == "attribute_not_exists(requirementId)" and rid in self.items:
            raise MockConditionalCheckFailed("Duplicate requirement")
        self.items[rid] = dict(Item)

    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        rid = Key["requirementId"]
        item = self.items.get(rid)
        if not item:
            raise MockConditionalCheckFailed("Missing requirement")
        cond = ConditionExpression or ""
        if "#n = :ngoId" in cond and item.get("ngoId") != ExpressionAttributeValues[":ngoId"]:
            raise MockConditionalCheckFailed("NGO mismatch")
        if "#s = :active" in cond and item.get("status") != ExpressionAttributeValues[":active"]:
            raise MockConditionalCheckFailed("Requirement not ACTIVE")
        if "#rem >= :reqQty" in cond and int(item.get("remainingQuantity", 0)) < int(ExpressionAttributeValues[":reqQty"]):
            raise MockConditionalCheckFailed("Insufficient remainingQuantity")
        if "#rec >= :allocatedQty" in cond and int(item.get("receivedQuantity", 0)) < int(ExpressionAttributeValues[":allocatedQty"]):
            raise MockConditionalCheckFailed("Insufficient receivedQuantity")
        if "#s <> :closedStatus" in cond and item.get("status") == ExpressionAttributeValues[":closedStatus"]:
            raise MockConditionalCheckFailed("Requirement is CLOSED")
        if "(attribute_not_exists(#cm) OR #cm = :curCommitted)" in cond:
            if "committedQuantity" in item and int(item.get("committedQuantity", 0)) != int(ExpressionAttributeValues[":curCommitted"]):
                raise MockConditionalCheckFailed("Requirement committedQuantity race")
        if "(attribute_not_exists(#rec) OR #rec = :curFulfilled)" in cond:
            if "receivedQuantity" in item and int(item.get("receivedQuantity", 0)) != int(ExpressionAttributeValues[":curFulfilled"]):
                raise MockConditionalCheckFailed("Requirement receivedQuantity race")
        updated = dict(item)
        for clause in UpdateExpression.replace("SET ", "", 1).split(", "):
            nt, vt = clause.split(" = ")
            updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
        self.items[rid] = updated
        return {"Attributes": dict(updated)}

    def query(
        self,
        IndexName=None,
        KeyConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        ScanIndexForward=True,
        Limit=50,
    ):
        if IndexName == "ngoId-createdAt-index":
            nid = (ExpressionAttributeValues or {}).get(":uid") or (ExpressionAttributeValues or {}).get(":ngoId")
            rows = [dict(v) for v in self.items.values() if v.get("ngoId") == nid]
        elif IndexName == "category-status-index":
            cat = (ExpressionAttributeValues or {}).get(":cat")
            st = (ExpressionAttributeValues or {}).get(":st")
            rows = [
                dict(v)
                for v in self.items.values()
                if v.get("category") == cat and (st is None or v.get("status") == st)
            ]
        else:
            rows = []
        rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)
        return {"Items": rows[:Limit]}


class InMemoryAllocationsTable:
    def __init__(self):
        self.items = {}
        self._lock = threading.RLock()

    def get_item(self, Key):
        with self._lock:
            item = self.items.get(Key["allocationId"])
            return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        with self._lock:
            aid = Item["allocationId"]
            if ConditionExpression == "attribute_not_exists(allocationId)" and aid in self.items:
                raise MockConditionalCheckFailed("Duplicate allocation")
            if "volunteerId" in Item and Item["volunteerId"] == "":
                raise ValueError("GSI key attribute volunteerId cannot be an empty string")
            self.items[aid] = dict(Item)

    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        with self._lock:
            aid = Key["allocationId"]
            item = self.items.get(aid)
            if not item:
                raise MockConditionalCheckFailed("Missing")
            if ConditionExpression:
                if "#d = :donorId" in ConditionExpression and item.get("donorId") != ExpressionAttributeValues[":donorId"]:
                    raise MockConditionalCheckFailed("Donor mismatch")
                if "#ngo = :ngoId" in ConditionExpression and item.get("ngoId") != ExpressionAttributeValues[":ngoId"]:
                    raise MockConditionalCheckFailed("NGO mismatch")
                if "#vid = :vid" in ConditionExpression and item.get("volunteerId") != ExpressionAttributeValues[":vid"]:
                    raise MockConditionalCheckFailed("Volunteer mismatch")
                if "#vid = :oldVid" in ConditionExpression and item.get("volunteerId") != ExpressionAttributeValues[":oldVid"]:
                    raise MockConditionalCheckFailed("Old volunteer mismatch")
                if "attribute_not_exists(#vid)" in ConditionExpression and item.get("volunteerId") not in (None, ""):
                    raise MockConditionalCheckFailed("Task already claimed")
                if "(#as = :unassigned OR #as = :reassignReq)" in ConditionExpression and item.get("assignmentStatus") not in {
                    ExpressionAttributeValues[":unassigned"],
                    ExpressionAttributeValues[":reassignReq"],
                }:
                    raise MockConditionalCheckFailed("Assignment status not claimable")
                if "#av = :expectedVer" in ConditionExpression and int(item.get("assignmentVersion", 0)) != int(ExpressionAttributeValues[":expectedVer"]):
                    raise MockConditionalCheckFailed("Version conflict")
                if "attribute_not_exists(#av)" in ConditionExpression and "assignmentVersion" in item:
                    raise MockConditionalCheckFailed("Version already present")
                if "attribute_not_exists(#ca)" in ConditionExpression and item.get("collectedAt"):
                    raise MockConditionalCheckFailed("Already collected")
                if "#s = :requested" in ConditionExpression and item.get("status") != "REQUESTED":
                    raise MockConditionalCheckFailed("Not REQUESTED")
                if "#s = :scheduled" in ConditionExpression and item.get("status") != "PICKUP_SCHEDULED":
                    raise MockConditionalCheckFailed("Not PICKUP_SCHEDULED")
                if "#s = :verified" in ConditionExpression and item.get("status") != "OTP_VERIFIED":
                    raise MockConditionalCheckFailed("Not OTP_VERIFIED")
                if "#s = :collected" in ConditionExpression and item.get("status") != "COLLECTED":
                    raise MockConditionalCheckFailed("Not COLLECTED")
                if "#s = :delivered" in ConditionExpression and item.get("status") != "DELIVERED":
                    raise MockConditionalCheckFailed("Not DELIVERED")
                if "#s = :curStatus" in ConditionExpression and item.get("status") != ExpressionAttributeValues[":curStatus"]:
                    raise MockConditionalCheckFailed("Status race")
                if "#ou = :false" in ConditionExpression and item.get("otpUsed", False) is not False:
                    raise MockConditionalCheckFailed("OTP used")
                if "#oh = :storedHash" in ConditionExpression and item.get("otpHash") != ExpressionAttributeValues[":storedHash"]:
                    raise MockConditionalCheckFailed("OTP replaced or invalidated")
                if "#oa = :curAtt" in ConditionExpression and int(item.get("otpAttempts", 0)) != int(ExpressionAttributeValues[":curAtt"]):
                    raise MockConditionalCheckFailed("OTP attempts race")
                if "#oa < #om" in ConditionExpression and int(item.get("otpAttempts", 0)) >= int(item.get("otpMaxAttempts", 5)):
                    raise MockConditionalCheckFailed("OTP locked")
                if "attribute_exists(#dh)" in ConditionExpression and not item.get("donorHandoverConfirmedAt"):
                    raise MockConditionalCheckFailed("Missing donor handover confirmation")
                if "(attribute_not_exists(#rfr) OR #rfr = :false)" in ConditionExpression and item.get("requirementFulfilledRecorded") is True:
                    raise MockConditionalCheckFailed("Completion already recorded")

            updated = dict(item)
            expr = UpdateExpression.strip()
            if expr.startswith("REMOVE "):
                if " SET " in expr:
                    rem_part, set_part = expr[len("REMOVE "):].split(" SET ", 1)
                else:
                    rem_part, set_part = expr[len("REMOVE "):], ""
                for tok in rem_part.split(","):
                    t = tok.strip()
                    if t in ExpressionAttributeNames:
                        updated.pop(ExpressionAttributeNames[t], None)
            else:
                set_part = expr[len("SET "):] if expr.startswith("SET ") else expr
            if set_part:
                for clause in set_part.split(", "):
                    nt, vt = clause.split(" = ")
                    updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
            if "volunteerId" in updated and updated["volunteerId"] == "":
                raise ValueError("GSI key attribute volunteerId cannot be an empty string")
            self.items[aid] = updated
            return {"Attributes": dict(updated)}

    def query(
        self,
        IndexName=None,
        KeyConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        ScanIndexForward=True,
        Limit=50,
    ):
        with self._lock:
            if IndexName == "donationId-createdAt-index":
                field, val = "donationId", ExpressionAttributeValues[":did"]
            elif IndexName == "ngoId-createdAt-index":
                field, val = "ngoId", ExpressionAttributeValues[":uid"]
            elif IndexName == "volunteerId-createdAt-index":
                field, val = "volunteerId", ExpressionAttributeValues[":uid"]
            elif IndexName == "assignmentStatus-createdAt-index":
                field, val = "assignmentStatus", ExpressionAttributeValues[":st"]
            else:
                return {"Items": []}
            rows = [dict(v) for v in self.items.values() if v.get(field) == val]
            rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)
            return {"Items": rows[:Limit]}


class InMemoryNotificationsTable:
    def __init__(self):
        self.items = {}

    def get_item(self, Key):
        item = self.items.get(Key["notificationId"])
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        nid = Item["notificationId"]
        if ConditionExpression and nid in self.items:
            raise MockConditionalCheckFailed("Duplicate notification")
        self.items[nid] = dict(Item)

    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        nid = Key["notificationId"]
        item = self.items.get(nid)
        if not item:
            raise MockConditionalCheckFailed("Missing")
        if "#r = :recipientId" in (ConditionExpression or "") and item.get("recipientId") != ExpressionAttributeValues[":recipientId"]:
            raise MockConditionalCheckFailed("Owner mismatch")
        updated = dict(item)
        for clause in UpdateExpression.replace("SET ", "", 1).split(", "):
            nt, vt = clause.split(" = ")
            updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
        self.items[nid] = updated
        return {"Attributes": dict(updated)}

    def query(
        self,
        IndexName=None,
        KeyConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        ScanIndexForward=True,
        Limit=20,
        ExclusiveStartKey=None,
        ProjectionExpression=None,
    ):
        rid = ExpressionAttributeValues[":recipientId"]
        rows = [dict(v) for v in self.items.values() if v.get("recipientId") == rid]
        rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)
        return {"Items": rows[:Limit]}


class InMemoryClaimsTable:
    def __init__(self):
        self.items = {}
        self._lock = threading.RLock()

    def get_item(self, Key):
        with self._lock:
            item = self.items.get(Key["claimId"])
            return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        with self._lock:
            cid = Item["claimId"]
            if ConditionExpression and "attribute_not_exists(claimId)" in ConditionExpression and cid in self.items:
                raise MockConditionalCheckFailed("Duplicate claim")
            self.items[cid] = dict(Item)

    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        with self._lock:
            cid = Key["claimId"]
            item = self.items.get(cid)
            if not item:
                raise MockConditionalCheckFailed("Missing claim")
            cond = ConditionExpression or ""
            if "#ngo = :ngoId" in cond and item.get("ngoId") != ExpressionAttributeValues[":ngoId"]:
                raise MockConditionalCheckFailed("NGO mismatch")
            if "#vid = :vid" in cond and item.get("volunteerId") != ExpressionAttributeValues[":vid"]:
                raise MockConditionalCheckFailed("Volunteer mismatch")
            if "#vid = :volId" in cond and item.get("volunteerId") != ExpressionAttributeValues[":volId"]:
                raise MockConditionalCheckFailed("Volunteer mismatch")
            if "#aid = :allocationId" in cond and item.get("allocationId") != ExpressionAttributeValues[":allocationId"]:
                raise MockConditionalCheckFailed("Allocation mismatch")
            if "#cs = :pending" in cond and item.get("status") != ExpressionAttributeValues[":pending"]:
                raise MockConditionalCheckFailed("Claim not PENDING")
            if "#cs = :approved" in cond and item.get("status") != ExpressionAttributeValues[":approved"]:
                raise MockConditionalCheckFailed("Claim not APPROVED")
            updated = dict(item)
            for clause in UpdateExpression.replace("SET ", "", 1).split(", "):
                nt, vt = clause.split(" = ")
                updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
            self.items[cid] = updated
            return {"Attributes": dict(updated)}

    def query(
        self,
        IndexName=None,
        KeyConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        ScanIndexForward=True,
        Limit=50,
    ):
        with self._lock:
            if IndexName == "allocationId-createdAt-index":
                field, val = "allocationId", ExpressionAttributeValues[":aid"]
            elif IndexName == "volunteerId-createdAt-index":
                field, val = "volunteerId", ExpressionAttributeValues[":uid"]
            elif IndexName == "ngoId-createdAt-index":
                field, val = "ngoId", ExpressionAttributeValues[":ngoId"]
            else:
                return {"Items": []}
            rows = [dict(v) for v in self.items.values() if v.get(field) == val]
            rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)
            return {"Items": rows[:Limit]}


class InMemoryTxClient:
    uses_python_types = True

    def __init__(self, donations_tbl, allocations_tbl, requirements_tbl=None, claims_tbl=None):
        self.tables = {
            "BlanketRun-Donations": donations_tbl,
            "BlanketRun-Allocations": allocations_tbl,
        }
        if requirements_tbl is not None:
            self.tables["BlanketRun-Requirements"] = requirements_tbl
        if claims_tbl is not None:
            self.tables["BlanketRun-VolunteerClaims"] = claims_tbl

    def transact_write_items(self, TransactItems):
        snapshots = {name: {k: dict(v) for k, v in tbl.items.items()} for name, tbl in self.tables.items()}
        try:
            for entry in TransactItems:
                if "Put" in entry:
                    spec = entry["Put"]
                    tbl = self.tables[spec["TableName"]]
                    tbl.put_item(Item=spec["Item"], ConditionExpression=spec.get("ConditionExpression"))
                elif "Update" in entry:
                    spec = entry["Update"]
                    tbl = self.tables[spec["TableName"]]
                    cond = spec.get("ConditionExpression", "")
                    vals = spec["ExpressionAttributeValues"]
                    key = spec["Key"]
                    pk_val = next(iter(key.values()))
                    item = tbl.items.get(pk_val)
                    if not item:
                        raise MockConditionalCheckFailed("Missing")
                    if "#qa >= :reqQty" in cond and int(item.get("quantityAvailable", 0)) < int(vals[":reqQty"]):
                        raise MockConditionalCheckFailed("Insufficient quantityAvailable")
                    if "#ql >= :allocatedQty" in cond and int(item.get("quantityAllocated", 0)) < int(vals[":allocatedQty"]):
                        raise MockConditionalCheckFailed("Insufficient quantityAllocated")
                    if "#s = :availStatus" in cond and item.get("status") != vals[":availStatus"]:
                        raise MockConditionalCheckFailed("Not AVAILABLE")
                    if "#s = :curDonStatus" in cond and item.get("status") != vals[":curDonStatus"]:
                        raise MockConditionalCheckFailed("Donation status changed")
                    tbl.update_item(
                        Key=key,
                        UpdateExpression=spec["UpdateExpression"],
                        ExpressionAttributeNames=spec["ExpressionAttributeNames"],
                        ExpressionAttributeValues=vals,
                        ConditionExpression=cond,
                    )
        except Exception as exc:
            for name, snap in snapshots.items():
                self.tables[name].items = snap
            err = Exception(str(exc))
            err.response = {"Error": {"Code": "TransactionCanceledException", "Message": str(exc)}}
            raise err from exc


class ScanCapableDonationsTable(InMemoryDonationsTable):
    def scan(self, **kwargs):
        return {"Items": [dict(v) for v in self.items.values()]}


class ScanCapableUsersTable(InMemoryUsersTable):
    def scan(self, **kwargs):
        return {"Items": [dict(v) for v in self.items.values()]}


def _ev(sub, method, path, path_params=None, query=None, body=None):
    ev = {
        "requestContext": {
            "http": {"method": method, "path": path},
            "authorizer": {"jwt": {"claims": {"sub": sub} if sub else {}}},
        },
        "pathParameters": path_params or {},
        "queryStringParameters": query or {},
    }
    if body is not None:
        ev["body"] = json.dumps(body)
    return ev


def _setup_world():
    users = ScanCapableUsersTable()
    users.items["donor-1"] = {"userId": "donor-1", "role": "DONOR", "status": "ACTIVE", "fullName": "Asha Donor", "phone": "9999000011"}
    users.items["donor-2"] = {"userId": "donor-2", "role": "DONOR", "status": "ACTIVE", "fullName": "Other Donor"}
    users.items["ngo-1"] = {
        "userId": "ngo-1",
        "role": "NGO",
        "status": "ACTIVE",
        "fullName": "Warmth Foundation",
        "contactPerson": "Priya",
        "orgRegId": "NGO-2026-01",
        "city": "Sydney",
        "address": "100 Charity Way",
        "phone": "8888000011",
    }
    users.items["ngo-2"] = {
        "userId": "ngo-2",
        "role": "NGO",
        "status": "ACTIVE",
        "fullName": "Winter Care Trust",
        "city": "Sydney",
        "address": "200 Relief Rd",
        "phone": "8888000022",
    }
    users.items["ngo-pending"] = {"userId": "ngo-pending", "role": "NGO", "status": "PENDING_VERIFICATION", "fullName": "Pending NGO"}
    users.items["vol-1"] = {
        "userId": "vol-1",
        "role": "VOLUNTEER",
        "status": "ACTIVE",
        "fullName": "Ravi Volunteer",
        "phone": "7777000011",
        "city": "Sydney",
        "transportAvailability": "Car",
        "availability": "Weekends",
    }
    users.items["vol-2"] = {"userId": "vol-2", "role": "VOLUNTEER", "status": "ACTIVE", "fullName": "Unassigned Vol", "city": "Sydney"}

    don_tbl = ScanCapableDonationsTable()
    alloc_tbl = InMemoryAllocationsTable()
    claims_tbl = InMemoryClaimsTable()
    req_tbl = InMemoryRequirementsTable()
    notif_tbl = InMemoryNotificationsTable()
    tx_client = InMemoryTxClient(don_tbl, alloc_tbl, req_tbl, claims_tbl)

    res = donations.lambda_handler(
        _ev(
            "donor-1",
            "POST",
            "/donations",
            body={
                "category": "Blankets",
                "title": "10 Heavy Wool Blankets",
                "description": "Clean warm wool blankets",
                "quantity": 10,
                "unit": "pieces",
                "condition": "New",
                "pickupAddress": "42 Secret Lane, Apt 9",
                "city": "Sydney",
                "pickupAvailability": "Weekends",
            },
        ),
        None,
        donations_table=don_tbl,
        users_table=users,
    )
    did = json.loads(res["body"])["donationId"]
    return users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, did, claims_tbl


def _call_alloc(sub, method, path, world, path_params=None, query=None, body=None):
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, tx_client, _, claims_tbl = world
    return allocations.lambda_handler(
        _ev(sub, method, path, path_params=path_params, query=query, body=body),
        None,
        donations_table=don_tbl,
        allocations_table=alloc_tbl,
        claims_table=claims_tbl,
        requirements_table=req_tbl,
        users_table=users,
        notifications_table=notif_tbl,
        ddb_client=tx_client,
    )


def test_complete_end_to_end_11_step_lifecycle_partial_allocation_and_otp():
    world = _setup_world()
    users, don_tbl, alloc_tbl, req_tbl, notif_tbl, _, did, claims_tbl = world

    # Pending NGO cannot discover donations or accept donations
    assert _call_alloc("ngo-pending", "GET", "/donations/discover", world)["statusCode"] == 403
    assert _call_alloc(
        "ngo-pending", "POST", f"/donations/{did}/accept", world,
        path_params={"donationId": did}, body={"requestedQuantity": 4, "message": "Need help"},
    )["statusCode"] == 403

    # Active NGO discovers donations WITHOUT seeing private donor pickupAddress
    disc = _call_alloc("ngo-1", "GET", "/donations/discover", world)
    assert disc["statusCode"] == 200
    discovered = json.loads(disc["body"])["donations"]
    assert len(discovered) == 1
    assert "pickupAddress" not in discovered[0]

    # NGO-1 directly accepts 6 blankets atomically (no donor approval needed) -> quantityAvailable drops 10 -> 4
    r1 = _call_alloc(
        "ngo-1", "POST", f"/donations/{did}/accept", world,
        path_params={"donationId": did}, body={"requestedQuantity": 6, "message": "Need 6 for night shelter"},
    )
    assert r1["statusCode"] == 201
    a1 = json.loads(r1["body"])["allocation"]
    assert a1["status"] == "ACCEPTED"
    assert a1["pickupAddress"] == "42 Secret Lane, Apt 9"
    assert don_tbl.items[did]["quantityAvailable"] == 4
    assert don_tbl.items[did]["status"] == "AVAILABLE"

    # Competing NGO-2 requesting 6 blankets fails atomically with 409 Conflict (only 4 left)
    r2 = _call_alloc(
        "ngo-2", "POST", f"/donations/{did}/accept", world,
        path_params={"donationId": did}, body={"requestedQuantity": 6, "message": "Need 6 for seniors"},
    )
    assert r2["statusCode"] == 409

    # Donor CANNOT approve or reject NGO requests (403 FORBIDDEN)
    assert _call_alloc(
        "donor-1", "POST", f"/allocations/{a1['allocationId']}/accept", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 403
    assert _call_alloc(
        "donor-1", "POST", f"/allocations/{a1['allocationId']}/reject", world,
        path_params={"allocationId": a1["allocationId"]}, body={"reason": "No longer allowed"},
    )["statusCode"] == 403

    # Cannot cancel entire donation while active NGO allocation is in progress
    res_cancel_don = donations.lambda_handler(
        _ev("donor-1", "POST", f"/donations/{did}/cancel", path_params={"donationId": did}),
        None, donations_table=don_tbl, users_table=users,
    )
    assert res_cancel_don["statusCode"] == 409

    # NGO-2 (unrelated) cannot approve volunteer to NGO-1's allocation
    assert _call_alloc(
        "ngo-2", "POST", f"/allocations/{a1['allocationId']}/assign-volunteer", world,
        path_params={"allocationId": a1["allocationId"]}, body={"volunteerId": "vol-1"},
    )["statusCode"] == 403

    # Volunteer vol-1 submits a PENDING claim -> NGO-1 approves vol-1
    clm = _call_alloc(
        "vol-1", "POST", f"/volunteer/pickups/{a1['allocationId']}/claim", world,
        path_params={"allocationId": a1["allocationId"]}, body={"notes": "Ready with car"},
    )
    assert clm["statusCode"] == 201
    cid = json.loads(clm["body"])["claim"]["claimId"]
    asg = _call_alloc(
        "ngo-1", "POST", f"/ngo/claims/{cid}/approve", world,
        path_params={"claimId": cid},
    )
    assert asg["statusCode"] == 200
    assert json.loads(asg["body"])["allocation"]["volunteerName"] == "Ravi Volunteer"

    # Unassigned vol-2 cannot see tasks or mark arrived
    vol2_list = json.loads(_call_alloc("vol-2", "GET", "/allocations", world)["body"])["allocations"]
    assert vol2_list == []
    assert _call_alloc(
        "vol-2", "POST", f"/allocations/{a1['allocationId']}/arrive", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 403

    # NGO-1 proposes schedule, Donor-1 confirms schedule
    sch = _call_alloc(
        "ngo-1", "POST", f"/allocations/{a1['allocationId']}/schedule", world,
        path_params={"allocationId": a1["allocationId"]},
        body={"pickupDate": "2026-12-20", "pickupTimeWindow": "10:00 AM - 12:00 PM", "pickupInstructions": "Ring bell #9"},
    )
    assert sch["statusCode"] == 200
    conf = _call_alloc(
        "donor-1", "POST", f"/allocations/{a1['allocationId']}/schedule/confirm", world,
        path_params={"allocationId": a1["allocationId"]},
    )
    assert conf["statusCode"] == 200
    assert json.loads(conf["body"])["allocation"]["status"] == "SCHEDULE_CONFIRMED"

    # Confirm NO OTP exists after NGO acceptance & NGO claim approval
    assert not alloc_tbl.items[a1["allocationId"]].get("otpHash")

    # Vol-1 marks arrived
    arr = _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/arrive", world,
        path_params={"allocationId": a1["allocationId"]},
    )
    assert arr["statusCode"] == 200

    # Donor, NGO, and unassigned Volunteer CANNOT request OTP (403)
    for bad_actor in ("donor-1", "ngo-1", "vol-2"):
        assert _call_alloc(
            bad_actor, "POST", f"/allocations/{a1['allocationId']}/otp/request", world,
            path_params={"allocationId": a1["allocationId"]},
        )["statusCode"] == 403
    assert _call_alloc(
        "donor-1", "POST", f"/allocations/{a1['allocationId']}/otp", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 403

    # Collection & IN_TRANSIT blocked before OTP verification (409)
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/collect", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 409
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/in-transit", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 409

    # Approved Volunteer requests Pickup OTP -> response NEVER contains plaintext OTP or secrets!
    otp_req_res = _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/otp/request", world,
        path_params={"allocationId": a1["allocationId"]},
    )
    assert otp_req_res["statusCode"] == 200
    vol_alloc = json.loads(otp_req_res["body"])["allocation"]
    assert "pickupOtp" not in otp_req_res["body"]
    assert "donorOtp" not in vol_alloc["otpState"]
    assert "otpHash" not in vol_alloc and "otpSalt" not in vol_alloc and "otpSealed" not in vol_alloc

    # Stored DDB record stores PBKDF2 hash & sealed payload, NOT plaintext OTP; NGO never sees donorOtp
    ngo_allocs = json.loads(_call_alloc("ngo-1", "GET", "/allocations", world)["body"])["allocations"]
    assert "donorOtp" not in ngo_allocs[0]["otpState"]

    # Donor sees active 6-digit OTP in secure Pickup Verification section (with 5-min TTL)
    donor_allocs = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"]
    assert "otpHash" not in donor_allocs[0] and "otpSealed" not in donor_allocs[0]
    otp_code = donor_allocs[0]["otpState"]["donorOtp"]
    assert len(otp_code) == 6 and otp_code.isdigit()
    stored_alloc = alloc_tbl.items[a1["allocationId"]]
    assert stored_alloc["otpHash"] != otp_code and len(stored_alloc["otpHash"]) == 64
    assert otp_code not in json.dumps(stored_alloc)  # plaintext OTP never stored in DynamoDB!
    assert (datetime.fromisoformat(stored_alloc["otpExpiresAt"]) - datetime.fromisoformat(stored_alloc["otpIssuedAt"])).total_seconds() == 300

    # Notification sent to Donor without plaintext OTP in notification DB row
    donor_nots = json.loads(
        notifications.lambda_handler(_ev("donor-1", "GET", "/notifications"), None, notifications_table=notif_tbl, users_table=users)["body"]
    )["notifications"]
    assert any(n["eventType"] == "OTP_REQUESTED" and otp_code not in n["message"] for n in donor_nots)

    # Concurrent verification race -> EXACTLY one 200 and one 409 conflict
    import concurrent.futures as _cf
    with _cf.ThreadPoolExecutor(max_workers=2) as pool:
        fv1 = pool.submit(_call_alloc, "vol-1", "POST", f"/allocations/{a1['allocationId']}/otp/verify", world, {"allocationId": a1["allocationId"]}, None, {"otp": otp_code})
        fv2 = pool.submit(_call_alloc, "vol-1", "POST", f"/allocations/{a1['allocationId']}/otp/verify", world, {"allocationId": a1["allocationId"]}, None, {"otp": otp_code})
        vr1, vr2 = fv1.result(), fv2.result()
    assert sorted([vr1["statusCode"], vr2["statusCode"]]) == [200, 409]
    win_vr = vr1 if vr1["statusCode"] == 200 else vr2
    assert json.loads(win_vr["body"])["allocation"]["status"] == "OTP_VERIFIED"

    # Replay OTP -> rejected (409)
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/otp/verify", world,
        path_params={"allocationId": a1["allocationId"]}, body={"otp": otp_code},
    )["statusCode"] == 409

    # IN_TRANSIT blocked before collection confirmation (409)
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/in-transit", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 409

    # Volunteer collects immediately after verification (optional donor handover also accepted) -> in-transit -> deliver -> NGO complete
    assert _call_alloc(
        "donor-1", "POST", f"/allocations/{a1['allocationId']}/confirm-handover", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 200
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/collect", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 200
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/in-transit", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 200
    assert _call_alloc(
        "vol-1", "POST", f"/allocations/{a1['allocationId']}/deliver", world,
        path_params={"allocationId": a1["allocationId"]},
    )["statusCode"] == 200
    comp = _call_alloc(
        "ngo-1", "POST", f"/allocations/{a1['allocationId']}/complete", world,
        path_params={"allocationId": a1["allocationId"]},
    )
    assert comp["statusCode"] == 200
    assert json.loads(comp["body"])["allocation"]["status"] == "COMPLETED"

    # Check tracking timeline has chronological events from submitted -> completed
    trk = _call_alloc(
        "donor-1", "GET", f"/donations/{did}/tracking", world,
        path_params={"donationId": did},
    )
    assert trk["statusCode"] == 200
    timeline_types = [e["eventType"] for e in json.loads(trk["body"])["timeline"]]
    assert "DONATION_SUBMITTED" in timeline_types
    assert "NGO_ACCEPTED" in timeline_types
    assert "VOLUNTEER_ASSIGNED" in timeline_types
    assert "PICKUP_SCHEDULED" in timeline_types
    assert "SCHEDULE_CONFIRMED" in timeline_types
    assert "VOLUNTEER_ARRIVED" in timeline_types
    assert "OTP_VERIFIED" in timeline_types
    assert "DONOR_HANDOVER_CONFIRMED" in timeline_types
    assert "ITEMS_COLLECTED" in timeline_types
    assert "DELIVERED_TO_NGO" in timeline_types
    assert "DONATION_COMPLETED" in timeline_types

    # Notifications persisted for donor-1 & mark read works cleanly
    n_res = notifications.lambda_handler(
        _ev("donor-1", "GET", "/notifications"), None, notifications_table=notif_tbl, users_table=users
    )
    assert n_res["statusCode"] == 200
    ndata = json.loads(n_res["body"])
    assert ndata["unreadCount"] >= 5
    nid = ndata["notifications"][0]["notificationId"]
    # Cross-user cannot mark donor-1 notification read
    assert notifications.lambda_handler(
        _ev("donor-2", "PATCH", f"/notifications/{nid}/read", path_params={"notificationId": nid}),
        None, notifications_table=notif_tbl, users_table=users,
    )["statusCode"] == 403
    assert notifications.lambda_handler(
        _ev("donor-1", "POST", "/notifications/read-all"),
        None, notifications_table=notif_tbl, users_table=users,
    )["statusCode"] == 200


def test_otp_expiry_attempt_limits_and_pickup_cancel_restores_quantity():
    world = _setup_world()
    _, don_tbl, alloc_tbl, _, _, _, did, _ = world

    r = _call_alloc(
        "ngo-1", "POST", f"/donations/{did}/accept", world,
        path_params={"donationId": did}, body={"requestedQuantity": 10, "message": "Full batch"},
    )
    aid = json.loads(r["body"])["allocation"]["allocationId"]
    assert don_tbl.items[did]["quantityAvailable"] == 0
    assert don_tbl.items[did]["status"] == "ALLOCATED"

    c_res = _call_alloc("vol-1", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid}, body={"notes": "Applying"})
    cid = json.loads(c_res["body"])["claim"]["claimId"]
    _call_alloc("ngo-1", "POST", f"/ngo/claims/{cid}/approve", world, path_params={"claimId": cid})
    _call_alloc("ngo-1", "POST", f"/allocations/{aid}/schedule", world, path_params={"allocationId": aid}, body={"pickupDate": "2026-12-21", "pickupTimeWindow": "2 PM - 4 PM"})
    _call_alloc("donor-1", "POST", f"/allocations/{aid}/schedule/confirm", world, path_params={"allocationId": aid})

    # Volunteer requests OTP -> resend invalidates previous OTP -> 5 wrong attempts lock -> request new OTP -> simulate expiry
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp1 = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]

    # Resend / request new OTP MUST invalidate otp1 immediately!
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp_fresh = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]
    if otp1 != otp_fresh:
        assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": otp1})["statusCode"] == 400

    # Request a clean OTP and exhaust 5 invalid attempts -> 6th attempt even with right code is locked (409)
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp_fresh = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]

    # Exhaust 5 invalid attempts -> 6th attempt even with right code is locked (409)
    wrong = "000000" if otp_fresh != "000000" else "111111"
    for _ in range(5):
        bad = _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": wrong})
        assert bad["statusCode"] == 400
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": otp_fresh})["statusCode"] == 409

    # Volunteer requests new OTP, then test reassignment invalidates it cleanly
    assert _call_alloc("vol-1", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp_pre_release = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]
    assert _call_alloc("ngo-1", "POST", f"/allocations/{aid}/release", world, path_params={"allocationId": aid}, body={"reason": "Reassigning volunteer"})["statusCode"] == 200
    assert "otpHash" not in alloc_tbl.items[aid]
    assert "otpSealed" not in alloc_tbl.items[aid]
    # Reassign vol-2 and confirm old OTP cannot verify
    c2_res = _call_alloc("vol-2", "POST", f"/volunteer/pickups/{aid}/claim", world, path_params={"allocationId": aid})
    c2_id = json.loads(c2_res["body"])["claim"]["claimId"]
    assert _call_alloc("ngo-1", "POST", f"/ngo/claims/{c2_id}/approve", world, path_params={"claimId": c2_id})["statusCode"] == 200
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": otp_pre_release})["statusCode"] == 400

    # Request OTP as vol-2, then simulate 5-min expiry
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    otp2 = json.loads(_call_alloc("donor-1", "GET", "/allocations", world)["body"])["allocations"][0]["otpState"]["donorOtp"]
    alloc_tbl.items[aid]["otpExpiresAt"] = (datetime.now(timezone.utc) - timedelta(minutes=6)).isoformat()
    exp_res = _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/verify", world, path_params={"allocationId": aid}, body={"otp": otp2})
    assert exp_res["statusCode"] == 400
    assert "expired" in json.loads(exp_res["body"])["message"].lower()
    assert alloc_tbl.items[aid]["otpUsed"] is True

    # Cancel pickup -> invalidates OTP & restores quantityAvailable back to 10 & Donation status AVAILABLE
    assert _call_alloc("vol-2", "POST", f"/allocations/{aid}/otp/request", world, path_params={"allocationId": aid})["statusCode"] == 200
    can_res = _call_alloc("donor-1", "POST", f"/allocations/{aid}/cancel", world, path_params={"allocationId": aid}, body={"reason": "Donor unavailable"})
    assert can_res["statusCode"] == 200
    assert "otpHash" not in alloc_tbl.items[aid]
    assert alloc_tbl.items[aid]["otpUsed"] is True
    assert don_tbl.items[did]["quantityAvailable"] == 10
    assert don_tbl.items[did]["quantityAllocated"] == 0
    assert don_tbl.items[did]["status"] == "AVAILABLE"
