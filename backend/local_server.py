"""
Local development HTTP server for Blanket Run.

Executes the exact Python AWS Lambda handlers against persistent file-backed
DynamoDB & S3 stores on http://127.0.0.1:3001 without Docker or AWS mutations.
"""

import base64
import json
import os
import re
import sys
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
    donation_uploads,
    donations,
    initialize_profile,
    me,
    update_profile,
)

DATA_DIR = BACKEND_ROOT.parent / ".local_data"
S3_DIR = DATA_DIR / "s3"
USERS_FILE = DATA_DIR / "users.json"
DONATIONS_FILE = DATA_DIR / "donations.json"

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
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.write_text("{}", encoding="utf-8")

    def _load(self) -> dict:
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def _save(self, data: dict):
        self.path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def get_item(self, Key: dict):
        data = self._load()
        item = data.get(Key[self.pk])
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item: dict, ConditionExpression: str | None = None):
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
        ExpressionAttributeValues: dict,
        ConditionExpression: str | None = None,
        ReturnValues: str = "ALL_NEW",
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
        if ConditionExpression and "#s <> :newStatus" in ConditionExpression:
            if item.get("status") == ExpressionAttributeValues[":newStatus"]:
                raise LocalConditionalCheckFailed("Status conflict")

        updated = dict(item)
        clauses = UpdateExpression.replace("SET ", "", 1).split(", ")
        for clause in clauses:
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
        donor_id = ExpressionAttributeValues[":donorId"]
        rows = [dict(v) for v in data.values() if v.get("donorId") == donor_id]
        rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)

        start = 0
        if ExclusiveStartKey:
            start_id = ExclusiveStartKey.get("donationId")
            for idx, r in enumerate(rows):
                if r.get("donationId") == start_id:
                    start = idx + 1
                    break

        sliced = rows[start : start + Limit]
        last_key = None
        if start + Limit < len(rows) and sliced:
            last_key = {
                "donationId": sliced[-1]["donationId"],
                "donorId": donor_id,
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
        results = []
        for item in data.values():
            if item.get("role") != "NGO":
                continue
            if ExpressionAttributeValues and ":s" in ExpressionAttributeValues:
                if item.get("status") != ExpressionAttributeValues[":s"]:
                    continue
            results.append(dict(item))
        return {"Items": results}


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


USERS_TABLE = FileBackedTable(USERS_FILE, "userId")
DONATIONS_TABLE = FileBackedTable(DONATIONS_FILE, "donationId")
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
        elif path == "/me/profile" and method == "PATCH":
            res = update_profile.lambda_handler(event, None, table=USERS_TABLE)
        elif path == "/admin/ngos" and method == "GET":
            res = admin_ngos.lambda_handler(event, None, table=USERS_TABLE)
        elif m := re.fullmatch(r"/admin/ngos/([^/]+)/(approve|reject)", path):
            event["pathParameters"] = {"ngoUserId": m.group(1)}
            res = admin_ngos.lambda_handler(event, None, table=USERS_TABLE)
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
