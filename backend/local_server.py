"""
Local development HTTP server for Blanket Run.

Executes the exact Python AWS Lambda handlers against persistent file-backed
DynamoDB & S3 stores on http://127.0.0.1:3001 without Docker or AWS mutations.
"""

import base64
from contextlib import ExitStack
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BACKEND_ROOT = Path(__file__).resolve().parent
BACKEND_SRC = BACKEND_ROOT / "src"
for p in (str(BACKEND_SRC), str(BACKEND_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

os.environ.setdefault("PHOTOS_BUCKET_NAME", "blanket-run-local-photos")

from handlers import (  # noqa: E402
    admin_ngos,
    allocations,
    donation_uploads,
    donations,
    initialize_profile,
    me,
    ngo_requirements,
    notifications,
    update_profile,
)

DATA_DIR = BACKEND_ROOT.parent / ".local_data"
S3_DIR = DATA_DIR / "s3"
USERS_FILE = DATA_DIR / "users.json"
DONATIONS_FILE = DATA_DIR / "donations.json"
ALLOCATIONS_FILE = DATA_DIR / "allocations.json"
CLAIMS_FILE = DATA_DIR / "claims.json"
REQUIREMENTS_FILE = DATA_DIR / "requirements.json"
NOTIFICATIONS_FILE = DATA_DIR / "notifications.json"

EXPECTED_ISS = "https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_yIYYSsFOh"
EXPECTED_AUD = "1t5439m1jhdpkbdjpp7ru3hft2"
PORT = int(os.environ.get("LOCAL_API_PORT", "3001"))


class LocalConditionalCheckFailed(Exception):
    def __init__(self, message="ConditionalCheckFailedException"):
        super().__init__(message)
        self.response = {
            "Error": {
                "Code": "ConditionalCheckFailedException",
                "Message": message,
            }
        }


class FileBackedTable:
    """Thread-safe JSON-file-backed DynamoDB table emulator for local dev."""

    def __init__(self, path: Path, pk: str):
        self.path = path
        self.pk = pk
        self._lock = threading.RLock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.write_text("{}", encoding="utf-8")

    def _load(self) -> dict:
        with self._lock:
            try:
                return json.loads(self.path.read_text(encoding="utf-8"))
            except Exception:
                return {}

    def _save(self, data: dict):
        with self._lock:
            self.path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def get_item(self, Key: dict):
        with self._lock:
            data = self._load()
            item = data.get(Key[self.pk])
            return {"Item": dict(item)} if item else {}

    def put_item(self, Item: dict, ConditionExpression: str | None = None):
        with self._lock:
            data = self._load()
            key_val = Item[self.pk]
            if (
                ConditionExpression
                and f"attribute_not_exists({self.pk})" in ConditionExpression
                and key_val in data
            ):
                raise LocalConditionalCheckFailed("Item already exists")
            data[key_val] = dict(Item)
            self._save(data)

    def update_item(
        self,
        Key: dict,
        UpdateExpression: str,
        ExpressionAttributeNames: dict,
        ExpressionAttributeValues: dict | None = None,
        ConditionExpression: str | None = None,
        ReturnValues: str = "ALL_NEW",
    ):
        ExpressionAttributeValues = ExpressionAttributeValues or {}
        with self._lock:
            return self._update_item_locked(
                Key=Key,
                UpdateExpression=UpdateExpression,
                ExpressionAttributeNames=ExpressionAttributeNames,
                ExpressionAttributeValues=ExpressionAttributeValues,
                ConditionExpression=ConditionExpression,
            )

    def _update_item_locked(
        self,
        Key: dict,
        UpdateExpression: str,
        ExpressionAttributeNames: dict,
        ExpressionAttributeValues: dict,
        ConditionExpression: str | None = None,
    ):
        data = self._load()
        key_val = Key[self.pk]
        item = data.get(key_val)
        if ConditionExpression and f"attribute_exists({self.pk})" in ConditionExpression and not item:
            raise LocalConditionalCheckFailed("Item missing")
        if ConditionExpression and "#d = :donorId" in ConditionExpression:
            if item.get("donorId") != ExpressionAttributeValues[":donorId"]:
                raise LocalConditionalCheckFailed("Ownership mismatch")
        if ConditionExpression and "#s = :avail" in ConditionExpression:
            if item.get("status") != "AVAILABLE":
                raise LocalConditionalCheckFailed("Status not AVAILABLE")
        if ConditionExpression and "#ql = :zero" in ConditionExpression:
            if int(item.get("quantityAllocated", 0)) != 0:
                raise LocalConditionalCheckFailed("Active allocations exist")
        if ConditionExpression and "#s = :curStatus" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":curStatus"]:
                raise LocalConditionalCheckFailed("Status changed")
        if ConditionExpression and "#ngo = :ngoId" in ConditionExpression:
            if item.get("ngoId") != ExpressionAttributeValues[":ngoId"]:
                raise LocalConditionalCheckFailed("NGO ownership mismatch")
        if ConditionExpression and "#n = :ngoId" in ConditionExpression:
            if item.get("ngoId") != ExpressionAttributeValues[":ngoId"]:
                raise LocalConditionalCheckFailed("NGO ownership mismatch")
        if ConditionExpression and "#s = :active" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":active"]:
                raise LocalConditionalCheckFailed("Requirement not ACTIVE")
        if ConditionExpression and "#rem >= :reqQty" in ConditionExpression:
            if int(item.get("remainingQuantity", 0)) < int(ExpressionAttributeValues[":reqQty"]):
                raise LocalConditionalCheckFailed("Insufficient remainingQuantity")
        if ConditionExpression and "#rec >= :allocatedQty" in ConditionExpression:
            if int(item.get("receivedQuantity", 0)) < int(ExpressionAttributeValues[":allocatedQty"]):
                raise LocalConditionalCheckFailed("Insufficient receivedQuantity")
        if ConditionExpression and "#s = :curDonStatus" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":curDonStatus"]:
                raise LocalConditionalCheckFailed("Donation status changed")
        if ConditionExpression and "#s = :availStatus" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":availStatus"]:
                raise LocalConditionalCheckFailed("Status not AVAILABLE")
        if ConditionExpression and "#qa >= :reqQty" in ConditionExpression:
            if int(item.get("quantityAvailable", 0)) < int(ExpressionAttributeValues[":reqQty"]):
                raise LocalConditionalCheckFailed("Insufficient quantityAvailable")
        if ConditionExpression and "#ql >= :allocatedQty" in ConditionExpression:
            if int(item.get("quantityAllocated", 0)) < int(ExpressionAttributeValues[":allocatedQty"]):
                raise LocalConditionalCheckFailed("Insufficient quantityAllocated")
        if ConditionExpression and "#vid = :vid" in ConditionExpression:
            if item.get("volunteerId") != ExpressionAttributeValues[":vid"]:
                raise LocalConditionalCheckFailed("Volunteer mismatch")
        if ConditionExpression and "#vid = :oldVid" in ConditionExpression:
            if item.get("volunteerId") != ExpressionAttributeValues[":oldVid"]:
                raise LocalConditionalCheckFailed("Old volunteer mismatch")
        if ConditionExpression and "attribute_not_exists(#vid)" in ConditionExpression:
            if item.get("volunteerId") not in (None, ""):
                raise LocalConditionalCheckFailed("Task already claimed")
        if ConditionExpression and "(#as = :unassigned OR #as = :reassignReq)" in ConditionExpression:
            if item.get("assignmentStatus") not in {
                ExpressionAttributeValues[":unassigned"],
                ExpressionAttributeValues[":reassignReq"],
            }:
                raise LocalConditionalCheckFailed("Assignment status not claimable")
        if ConditionExpression and "#av = :expectedVer" in ConditionExpression:
            if int(item.get("assignmentVersion", 0)) != int(ExpressionAttributeValues[":expectedVer"]):
                raise LocalConditionalCheckFailed("Assignment version conflict")
        if ConditionExpression and "attribute_not_exists(#av)" in ConditionExpression:
            if "assignmentVersion" in item:
                raise LocalConditionalCheckFailed("Version already present")
        if ConditionExpression and "#cs = :pending" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":pending"]:
                raise LocalConditionalCheckFailed("Claim status is not PENDING")
        if ConditionExpression and "#cs = :approved" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":approved"]:
                raise LocalConditionalCheckFailed("Claim status is not APPROVED")
        if ConditionExpression and "#aid = :allocationId" in ConditionExpression:
            if item.get("allocationId") != ExpressionAttributeValues[":allocationId"]:
                raise LocalConditionalCheckFailed("Allocation mismatch")
        if ConditionExpression and "#eds = :pending" in ConditionExpression:
            if item.get("excessDecisionStatus") != ExpressionAttributeValues[":pending"]:
                raise LocalConditionalCheckFailed("Excess intervention not pending")
        if ConditionExpression and "#crs = :pending" in ConditionExpression:
            if item.get("cancellationRequestStatus") != ExpressionAttributeValues[":pending"]:
                raise LocalConditionalCheckFailed("Cancellation request not pending")
        if ConditionExpression and "attribute_not_exists(#ca)" in ConditionExpression:
            if item.get("collectedAt"):
                raise LocalConditionalCheckFailed("Already collected")
        if ConditionExpression and "#ou = :false" in ConditionExpression:
            if item.get("otpUsed", False) is not False:
                raise LocalConditionalCheckFailed("OTP already used")
        if ConditionExpression and "#oh = :storedHash" in ConditionExpression:
            if item.get("otpHash") != ExpressionAttributeValues[":storedHash"]:
                raise LocalConditionalCheckFailed("OTP replaced or invalidated")
        if ConditionExpression and "#oa = :curAtt" in ConditionExpression:
            if int(item.get("otpAttempts", 0)) != int(ExpressionAttributeValues[":curAtt"]):
                raise LocalConditionalCheckFailed("OTP attempts race")
        if ConditionExpression and "#oa < #om" in ConditionExpression:
            if int(item.get("otpAttempts", 0)) >= int(item.get("otpMaxAttempts", 5)):
                raise LocalConditionalCheckFailed("OTP attempts exhausted")
        if ConditionExpression and "attribute_exists(#dh)" in ConditionExpression:
            if not item.get("donorHandoverConfirmedAt"):
                raise LocalConditionalCheckFailed("Handover not confirmed")
        if ConditionExpression and "#s <> :newStatus" in ConditionExpression:
            if item.get("status") == ExpressionAttributeValues[":newStatus"]:
                raise LocalConditionalCheckFailed("Status conflict")
        if ConditionExpression and "#s <> :closedStatus" in ConditionExpression:
            if item.get("status") == ExpressionAttributeValues[":closedStatus"]:
                raise LocalConditionalCheckFailed("Requirement is CLOSED")
        if ConditionExpression and "#s = :delivered" in ConditionExpression:
            if item.get("status") != ExpressionAttributeValues[":delivered"]:
                raise LocalConditionalCheckFailed("Allocation is not DELIVERED")
        if ConditionExpression and "(attribute_not_exists(#rfr) OR #rfr = :false)" in ConditionExpression:
            if item.get("requirementFulfilledRecorded") is True:
                raise LocalConditionalCheckFailed("Completion already recorded")
        if ConditionExpression and "(attribute_not_exists(#cm) OR #cm = :curCommitted)" in ConditionExpression:
            if "committedQuantity" in item and int(item.get("committedQuantity", 0)) != int(ExpressionAttributeValues[":curCommitted"]):
                raise LocalConditionalCheckFailed("Requirement committedQuantity race")
        if ConditionExpression and "(attribute_not_exists(#rec) OR #rec = :curFulfilled)" in ConditionExpression:
            if "receivedQuantity" in item and int(item.get("receivedQuantity", 0)) != int(ExpressionAttributeValues[":curFulfilled"]):
                raise LocalConditionalCheckFailed("Requirement receivedQuantity race")
        if ConditionExpression and "(attribute_not_exists(#qd) OR #qd = :curDelivered)" in ConditionExpression:
            if "quantityDelivered" in item and int(item.get("quantityDelivered", 0)) != int(ExpressionAttributeValues[":curDelivered"]):
                raise LocalConditionalCheckFailed("Donation quantityDelivered race")

        updated = dict(item)
        expr = UpdateExpression.strip()
        if expr.startswith("REMOVE "):
            if " SET " in expr:
                rem_part, set_part = expr[len("REMOVE "):].split(" SET ", 1)
            else:
                rem_part, set_part = expr[len("REMOVE "):], ""
            for token in rem_part.split(","):
                tok = token.strip()
                if tok in ExpressionAttributeNames:
                    updated.pop(ExpressionAttributeNames[tok], None)
        else:
            set_part = expr[len("SET "):] if expr.startswith("SET ") else expr
        if set_part:
            for clause in set_part.split(", "):
                nt, vt = clause.split(" = ")
                updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
        data[key_val] = updated
        self._save(data)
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
        data = self._load()
        filter_status = None
        if IndexName == "donationId-createdAt-index":
            key_field, val = "donationId", ExpressionAttributeValues[":did"]
        elif IndexName == "allocationId-createdAt-index":
            key_field, val = "allocationId", ExpressionAttributeValues[":aid"]
        elif IndexName == "ngoId-createdAt-index":
            key_field = "ngoId"
            val = ExpressionAttributeValues.get(":uid") or ExpressionAttributeValues.get(":ngoId")
        elif IndexName == "volunteerId-createdAt-index":
            key_field, val = "volunteerId", ExpressionAttributeValues[":uid"]
        elif IndexName == "recipientId-createdAt-index":
            key_field, val = "recipientId", ExpressionAttributeValues[":recipientId"]
        elif IndexName == "city-status-index":
            key_field, val = "city", ExpressionAttributeValues[":city"]
            filter_status = ExpressionAttributeValues.get(":avail")
        elif IndexName == "status-createdAt-index":
            key_field = "status"
            val = ExpressionAttributeValues.get(":avail") or ExpressionAttributeValues.get(":st")
        elif IndexName == "assignmentStatus-createdAt-index":
            key_field, val = "assignmentStatus", ExpressionAttributeValues[":st"]
        elif IndexName == "category-status-index":
            key_field, val = "category", ExpressionAttributeValues[":cat"]
            filter_status = ExpressionAttributeValues.get(":st")
        else:
            key_field = "donorId"
            val = ExpressionAttributeValues.get(":donorId") or ExpressionAttributeValues.get(":uid")

        rows = [
            dict(v)
            for v in data.values()
            if v.get(key_field) == val and (filter_status is None or v.get("status") == filter_status)
        ]
        rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)

        start = 0
        if ExclusiveStartKey:
            start_id = ExclusiveStartKey.get(self.pk)
            for idx, r in enumerate(rows):
                if r.get(self.pk) == start_id:
                    start = idx + 1
                    break

        sliced = rows[start : start + Limit]
        last_key = None
        if start + Limit < len(rows) and sliced:
            last_key = {
                self.pk: sliced[-1][self.pk],
                key_field: val,
                "createdAt": sliced[-1]["createdAt"],
            }
        resp = {"Items": sliced}
        if last_key:
            resp["LastEvaluatedKey"] = last_key
        return resp

    def scan(
        self,
        FilterExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        **kwargs,
    ):
        data = self._load()
        if self.pk == "userId" and ExpressionAttributeValues and ":s" in ExpressionAttributeValues:
            results = [
                dict(item)
                for item in data.values()
                if item.get("role") == "NGO" and item.get("status") == ExpressionAttributeValues[":s"]
            ]
            return {"Items": results}
        return {"Items": [dict(v) for v in data.values()]}


class LocalS3NotFoundError(Exception):
    def __init__(self, key: str):
        super().__init__(f"Key not found: {key}")
        self.response = {"Error": {"Code": "404", "Message": "Not Found"}}


class LocalS3Client:
    """Issues local presigned PUT/GET URLs and serves head_object against .local_data/s3."""

    def __init__(self, base_url: str, s3_dir: Path):
        self.base_url = base_url.rstrip("/")
        self.s3_dir = s3_dir

    def generate_presigned_url(self, op, Params, ExpiresIn=300):
        key = Params["Key"].lstrip("/")
        return f"{self.base_url}/_local_s3/{key}"

    def head_object(self, Bucket, Key):
        rel_key = Key.lstrip("/")
        if ".." in rel_key:
            raise LocalS3NotFoundError(rel_key)
        target = self.s3_dir / rel_key
        if not target.exists() or not target.is_file():
            raise LocalS3NotFoundError(rel_key)
        meta_path = self.s3_dir / f"{rel_key}.meta.json"
        content_type = ""
        if meta_path.exists():
            try:
                content_type = json.loads(meta_path.read_text(encoding="utf-8")).get(
                    "ContentType", ""
                )
            except Exception:
                content_type = ""
        return {
            "ContentLength": target.stat().st_size,
            "ContentType": content_type,
        }


class LocalDdbTxClient:
    """Minimal TransactWriteItems emulator backed by FileBackedTable instances."""

    uses_python_types = True

    def __init__(self, tables: dict[str, FileBackedTable]):
        self.tables = tables
        self._tx_lock = threading.RLock()

    def transact_write_items(self, TransactItems):
        with self._tx_lock:
            touched_names = []
            for entry in TransactItems:
                spec = entry.get("Put") or entry.get("Update")
                if spec and spec["TableName"] not in touched_names:
                    touched_names.append(spec["TableName"])
            with ExitStack() as stack:
                for name in sorted(touched_names):
                    stack.enter_context(self.tables[name]._lock)
                snapshots = {name: self.tables[name]._load() for name in touched_names}
                try:
                    for entry in TransactItems:
                        if "Put" in entry:
                            spec = entry["Put"]
                            tbl = self.tables[spec["TableName"]]
                            tbl.put_item(
                                Item=spec["Item"],
                                ConditionExpression=spec.get("ConditionExpression"),
                            )
                        elif "Update" in entry:
                            spec = entry["Update"]
                            tbl = self.tables[spec["TableName"]]
                            cond = spec.get("ConditionExpression", "")
                            vals = spec.get("ExpressionAttributeValues", {})
                            item = tbl.get_item(Key=spec["Key"]).get("Item")
                            if not item:
                                raise LocalConditionalCheckFailed("Missing item in tx")
                            tbl.update_item(
                                Key=spec["Key"],
                                UpdateExpression=spec["UpdateExpression"],
                                ExpressionAttributeNames=spec["ExpressionAttributeNames"],
                                ExpressionAttributeValues=vals,
                                ConditionExpression=cond,
                            )
                except Exception as exc:
                    for name, snap in snapshots.items():
                        self.tables[name]._save(snap)
                    tx_err = Exception(str(exc))
                    tx_err.response = {
                        "Error": {"Code": "TransactionCanceledException", "Message": str(exc)}
                    }
                    raise tx_err from exc


USERS_TABLE = FileBackedTable(USERS_FILE, "userId")
DONATIONS_TABLE = FileBackedTable(DONATIONS_FILE, "donationId")
ALLOCATIONS_TABLE = FileBackedTable(ALLOCATIONS_FILE, "allocationId")
CLAIMS_TABLE = FileBackedTable(CLAIMS_FILE, "claimId")
REQUIREMENTS_TABLE = FileBackedTable(REQUIREMENTS_FILE, "requirementId")
NOTIFICATIONS_TABLE = FileBackedTable(NOTIFICATIONS_FILE, "notificationId")
DDB_TX_CLIENT = LocalDdbTxClient(
    {
        "BlanketRun-Donations": DONATIONS_TABLE,
        "BlanketRun-Allocations": ALLOCATIONS_TABLE,
        "BlanketRun-VolunteerClaims": CLAIMS_TABLE,
        "BlanketRun-Requirements": REQUIREMENTS_TABLE,
    }
)
S3_CLIENT = LocalS3Client(f"http://127.0.0.1:{PORT}", S3_DIR)


def _decode_jwt_claims(auth_header: str) -> dict | None:
    if not auth_header or not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:].strip()
    parts = token.split(".")
    if len(parts) != 3:
        return None
    try:
        padded = parts[1] + "=" * (-len(parts[1]) % 4)
        claims = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if not isinstance(claims, dict):
            return None
        if claims.get("iss") != EXPECTED_ISS:
            return None
        if claims.get("aud") != EXPECTED_AUD:
            return None
        if int(claims.get("exp", 0)) < int(time.time()):
            return None
        if not claims.get("sub"):
            return None
        return claims
    except Exception:
        return None


class LocalApiHandler(BaseHTTPRequestHandler):
    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "http://localhost:5173")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization,Content-Type")

    def _send_json(self, status: int, body_str: str):
        raw = body_str.encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_PUT(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/_local_s3/"):
            rel_key = parsed.path[len("/_local_s3/") :].lstrip("/")
            if ".." in rel_key or rel_key.endswith(".meta.json") or not rel_key.startswith("donations/"):
                self._send_json(403, json.dumps({"message": "Forbidden key"}))
                return
            length = int(self.headers.get("Content-Length", "0"))
            data = self.rfile.read(length) if length > 0 else b""
            target = S3_DIR / rel_key
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            meta_path = S3_DIR / f"{rel_key}.meta.json"
            content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            meta_path.write_text(
                json.dumps({"ContentType": content_type, "ContentLength": len(data)}),
                encoding="utf-8",
            )
            self.send_response(200)
            self._send_cors_headers()
            self.end_headers()
            return
        self._send_json(404, json.dumps({"message": "Not Found"}))

    def do_GET(self):
        self._handle_api("GET")

    def do_POST(self):
        self._handle_api("POST")

    def do_PATCH(self):
        self._handle_api("PATCH")

    def _handle_api(self, method: str):
        parsed = urlparse(self.path)
        path = parsed.path

        if method == "GET" and path == "/health":
            self._send_json(200, json.dumps({"status": "ok", "mode": "local"}))
            return

        if method == "GET" and path.startswith("/_local_s3/"):
            rel_key = path[len("/_local_s3/") :].lstrip("/")
            target = S3_DIR / rel_key
            if ".." in rel_key or rel_key.endswith(".meta.json") or not target.exists():
                self._send_json(404, json.dumps({"message": "Not Found"}))
                return
            raw = target.read_bytes()
            meta_path = S3_DIR / f"{rel_key}.meta.json"
            content_type = "application/octet-stream"
            if meta_path.exists():
                try:
                    content_type = (
                        json.loads(meta_path.read_text(encoding="utf-8")).get("ContentType")
                        or content_type
                    )
                except Exception:
                    pass
            self.send_response(200)
            self._send_cors_headers()
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        claims = _decode_jwt_claims(self.headers.get("Authorization", ""))
        if not claims:
            self._send_json(401, json.dumps({"message": "Unauthorized"}))
            return

        length = int(self.headers.get("Content-Length", "0"))
        body_raw = self.rfile.read(length).decode("utf-8") if length > 0 else ""
        query_raw = parse_qs(parsed.query)
        query = {k: v[0] for k, v in query_raw.items() if v}

        event = {
            "requestContext": {
                "http": {"method": method, "path": path},
                "authorizer": {"jwt": {"claims": claims}},
            },
            "pathParameters": {},
            "queryStringParameters": query,
            "body": body_raw,
        }

        if path == "/me" and method == "GET":
            res = me.lambda_handler(event, None, table=USERS_TABLE)
        elif path == "/me/initialize" and method == "POST":
            res = initialize_profile.lambda_handler(event, None, table=USERS_TABLE)
        elif path in ("/me/profile", "/volunteer/availability") and method == "PATCH":
            res = update_profile.lambda_handler(event, None, table=USERS_TABLE)
        elif path == "/admin/ngos" and method == "GET":
            res = admin_ngos.lambda_handler(event, None, table=USERS_TABLE)
        elif m := re.fullmatch(r"/admin/ngos/([^/]+)/(approve|reject)", path):
            event["pathParameters"] = {"ngoUserId": m.group(1)}
            res = admin_ngos.lambda_handler(event, None, table=USERS_TABLE)
        elif path == "/ngo/requirements" and method in ("GET", "POST"):
            res = ngo_requirements.lambda_handler(
                event, None, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                allocations_table=ALLOCATIONS_TABLE, notifications_table=NOTIFICATIONS_TABLE,
            )
        elif m := re.fullmatch(r"/ngo/requirements/([^/]+)/close", path):
            event["pathParameters"] = {"requirementId": m.group(1)}
            res = ngo_requirements.lambda_handler(
                event, None, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                allocations_table=ALLOCATIONS_TABLE, notifications_table=NOTIFICATIONS_TABLE,
            )
        elif m := re.fullmatch(r"/ngo/requirements/([^/]+)", path):
            event["pathParameters"] = {"requirementId": m.group(1)}
            res = ngo_requirements.lambda_handler(
                event, None, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                allocations_table=ALLOCATIONS_TABLE, notifications_table=NOTIFICATIONS_TABLE,
            )
        elif path in (
            "/volunteer/dashboard",
            "/volunteer/pickups",
            "/volunteer/claims",
            "/volunteer/assignments",
            "/volunteer/collection-points",
            "/volunteer/shelter-needs",
            "/volunteer/history",
            "/ngo/claims",
        ) and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/volunteer/claims/([^/]+)/withdraw", path):
            event["pathParameters"] = {"claimId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/ngo/claims/([^/]+)/(approve|reject)", path):
            event["pathParameters"] = {"claimId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/volunteer/pickups/([^/]+)/claim", path):
            event["pathParameters"] = {"allocationId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/volunteer/assignments/([^/]+)(/cancel|/cancel-request)?", path):
            event["pathParameters"] = {"allocationId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/ngo/matches" and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/ngo/matches/([^/]+)", path):
            event["pathParameters"] = {"donationId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/ngo/volunteers" and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/donations/discover" and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/volunteers/available" and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/allocations" and method == "GET":
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/donations/([^/]+)/(tracking|requests|accept)", path):
            event["pathParameters"] = {"donationId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif m := re.fullmatch(r"/allocations/([^/]+)/(accept|reject|assign-volunteer|assign|release|cancel-request/approve|cancel-request/reject|resolve-excess|schedule|schedule/confirm|pickup/delay|cancel|arriving|arrive|otp/request|otp/verify|otp|confirm-handover|collect|in-transit|deliver|complete)", path):
            event["pathParameters"] = {"allocationId": m.group(1)}
            res = allocations.lambda_handler(
                event, None, donations_table=DONATIONS_TABLE, allocations_table=ALLOCATIONS_TABLE,
                claims_table=CLAIMS_TABLE, requirements_table=REQUIREMENTS_TABLE, users_table=USERS_TABLE,
                notifications_table=NOTIFICATIONS_TABLE, s3_client=S3_CLIENT, ddb_client=DDB_TX_CLIENT,
            )
        elif path == "/notifications" and method == "GET":
            res = notifications.lambda_handler(
                event, None, notifications_table=NOTIFICATIONS_TABLE, users_table=USERS_TABLE,
            )
        elif path == "/notifications/read-all" and method == "POST":
            res = notifications.lambda_handler(
                event, None, notifications_table=NOTIFICATIONS_TABLE, users_table=USERS_TABLE,
            )
        elif m := re.fullmatch(r"/notifications/([^/]+)/read", path):
            event["pathParameters"] = {"notificationId": m.group(1)}
            res = notifications.lambda_handler(
                event, None, notifications_table=NOTIFICATIONS_TABLE, users_table=USERS_TABLE,
            )
        elif path == "/donations/upload-url" and method == "POST":
            res = donation_uploads.lambda_handler(
                event, None, s3_client=S3_CLIENT, users_table=USERS_TABLE
            )
        elif path == "/donations" and method in ("GET", "POST"):
            res = donations.lambda_handler(
                event,
                None,
                donations_table=DONATIONS_TABLE,
                users_table=USERS_TABLE,
                s3_client=S3_CLIENT,
            )
        elif m := re.fullmatch(r"/donations/([^/]+)/cancel", path):
            event["pathParameters"] = {"donationId": m.group(1)}
            res = donations.lambda_handler(
                event,
                None,
                donations_table=DONATIONS_TABLE,
                users_table=USERS_TABLE,
                s3_client=S3_CLIENT,
            )
        elif m := re.fullmatch(r"/donations/([^/]+)", path):
            event["pathParameters"] = {"donationId": m.group(1)}
            res = donations.lambda_handler(
                event,
                None,
                donations_table=DONATIONS_TABLE,
                users_table=USERS_TABLE,
                s3_client=S3_CLIENT,
            )
        else:
            res = {"statusCode": 404, "body": json.dumps({"message": "Not Found"})}

        self._send_json(res["statusCode"], res["body"])

    def log_message(self, format, *args):
        # Suppress verbose default stderr logging of request URLs
        pass


if __name__ == "__main__":
    S3_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), LocalApiHandler)
    print(f"Blanket Run local API server listening on http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
