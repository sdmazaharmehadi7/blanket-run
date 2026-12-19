import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
BACKEND_SRC = BACKEND_ROOT / "src"
TESTS_ROOT = Path(__file__).resolve().parent
for p in (str(BACKEND_SRC), str(TESTS_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from handlers import donation_uploads, donations  # noqa: E402
from test_auth_foundation import (  # noqa: E402
    InMemoryUsersTable,
    MockConditionalCheckFailed,
)


class InMemoryDonationsTable:
    def __init__(self):
        self.items = {}

    def get_item(self, Key):
        item = self.items.get(Key["donationId"])
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        did = Item["donationId"]
        if ConditionExpression == "attribute_not_exists(donationId)" and did in self.items:
            raise MockConditionalCheckFailed("Duplicate")
        self.items[did] = dict(Item)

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
        donor_id = ExpressionAttributeValues[":donorId"]
        rows = [
            dict(v)
            for v in self.items.values()
            if v.get("donorId") == donor_id
        ]
        rows.sort(key=lambda r: r.get("createdAt", ""), reverse=not ScanIndexForward)

        start = 0
        if ExclusiveStartKey:
            start_id = ExclusiveStartKey.get("donationId")
            for idx, r in enumerate(rows):
                if r["donationId"] == start_id:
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

    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        did = Key["donationId"]
        item = self.items.get(did)
        if not item:
            raise MockConditionalCheckFailed("Missing")
        if ConditionExpression:
            if "#d = :donorId" in ConditionExpression and item.get("donorId") != ExpressionAttributeValues[":donorId"]:
                raise MockConditionalCheckFailed("Ownership")
            if "#s = :avail" in ConditionExpression and item.get("status") != "AVAILABLE":
                raise MockConditionalCheckFailed("Status")
        updated = dict(item)
        clauses = UpdateExpression.replace("SET ", "", 1).split(", ")
        for clause in clauses:
            nt, vt = clause.split(" = ")
            updated[ExpressionAttributeNames[nt]] = ExpressionAttributeValues[vt]
        self.items[did] = updated
        return {"Attributes": dict(updated)}


def _event(sub: str | None, method: str, path: str, path_params=None, query=None, body=None):
    ev = {
        "requestContext": {
            "http": {"method": method, "path": path},
            "authorizer": {"jwt": {"claims": {}}},
        },
        "pathParameters": path_params or {},
        "queryStringParameters": query or {},
    }
    if sub:
        ev["requestContext"]["authorizer"]["jwt"]["claims"]["sub"] = sub
    if body is not None:
        ev["body"] = json.dumps(body)
    return ev


def _seed_users():
    users = InMemoryUsersTable()
    users.items["donor-1"] = {"userId": "donor-1", "role": "DONOR", "status": "ACTIVE"}
    users.items["donor-2"] = {"userId": "donor-2", "role": "DONOR", "status": "ACTIVE"}
    users.items["ngo-1"] = {"userId": "ngo-1", "role": "NGO", "status": "ACTIVE"}
    return users


def _sample_payload(**overrides):
    base = {
        "category": "Blankets",
        "title": "Warm Wool Blankets",
        "description": "Clean heavy winter wool blankets ready for pickup.",
        "quantity": 10,
        "unit": "pieces",
        "condition": "Gently Used",
        "pickupAddress": "42 George St",
        "city": "Sydney",
        "pickupAvailability": "Weekends",
    }
    base.update(overrides)
    return base


def test_create_donation_idempotency_and_role_restriction():
    users = _seed_users()
    table = InMemoryDonationsTable()

    # Non-donor rejected
    res_ngo = donations.lambda_handler(
        _event("ngo-1", "POST", "/donations", body=_sample_payload()),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_ngo["statusCode"] == 403

    # Valid donor creates donation with clientRequestId
    res_ok = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(clientRequestId="abc-123"),
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_ok["statusCode"] == 201
    created = json.loads(res_ok["body"])
    assert created["donorId"] == "donor-1"
    assert created["status"] == "AVAILABLE"
    assert created["quantityAvailable"] == 10

    # Duplicate submission with same clientRequestId returns 200 without creating a second item
    res_dup = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(clientRequestId="abc-123"),
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_dup["statusCode"] == 200
    assert len(table.items) == 1


def test_ownership_edit_cancel_and_status_transitions():
    users = _seed_users()
    table = InMemoryDonationsTable()

    res_create = donations.lambda_handler(
        _event("donor-1", "POST", "/donations", body=_sample_payload()),
        None,
        donations_table=table,
        users_table=users,
    )
    did = json.loads(res_create["body"])["donationId"]

    # Donor 2 cannot read, edit, or cancel Donor 1's donation
    assert (
        donations.lambda_handler(
            _event("donor-2", "GET", f"/donations/{did}", path_params={"donationId": did}),
            None,
            donations_table=table,
            users_table=users,
        )["statusCode"]
        == 403
    )
    assert (
        donations.lambda_handler(
            _event(
                "donor-2",
                "PATCH",
                f"/donations/{did}",
                path_params={"donationId": did},
                body={"quantity": 5},
            ),
            None,
            donations_table=table,
            users_table=users,
        )["statusCode"]
        == 403
    )

    # Donor 1 updates quantity while AVAILABLE
    res_patch = donations.lambda_handler(
        _event(
            "donor-1",
            "PATCH",
            f"/donations/{did}",
            path_params={"donationId": did},
            body={"quantity": 15},
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_patch["statusCode"] == 200
    assert json.loads(res_patch["body"])["quantityAvailable"] == 15

    # Donor 1 cancels donation
    res_cancel = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            f"/donations/{did}/cancel",
            path_params={"donationId": did},
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_cancel["statusCode"] == 200
    assert json.loads(res_cancel["body"])["status"] == "CANCELLED"

    # Cannot edit or cancel after CANCELLED
    assert (
        donations.lambda_handler(
            _event(
                "donor-1",
                "PATCH",
                f"/donations/{did}",
                path_params={"donationId": did},
                body={"quantity": 20},
            ),
            None,
            donations_table=table,
            users_table=users,
        )["statusCode"]
        == 409
    )


def test_list_pagination_and_stats():
    users = _seed_users()
    table = InMemoryDonationsTable()

    for idx in range(3):
        donations.lambda_handler(
            _event(
                "donor-1",
                "POST",
                "/donations",
                body=_sample_payload(title=f"Winter Item {idx}"),
            ),
            None,
            donations_table=table,
            users_table=users,
        )

    page1 = donations.lambda_handler(
        _event("donor-1", "GET", "/donations", query={"limit": "2"}),
        None,
        donations_table=table,
        users_table=users,
    )
    assert page1["statusCode"] == 200
    d1 = json.loads(page1["body"])
    assert len(d1["donations"]) == 2
    assert d1["nextToken"] is not None
    assert d1["stats"]["total"] == 3
    assert d1["stats"]["available"] == 3

    page2 = donations.lambda_handler(
        _event(
            "donor-1",
            "GET",
            "/donations",
            query={"limit": "2", "nextToken": d1["nextToken"]},
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    d2 = json.loads(page2["body"])
    assert len(d2["donations"]) == 1
    assert d2["nextToken"] is None


def test_presigned_upload_url_validation(monkeypatch):
    users = _seed_users()
    monkeypatch.setenv("PHOTOS_BUCKET_NAME", "blanket-run-photos-test")

    class FakeS3:
        def generate_presigned_url(self, op, Params, ExpiresIn):
            assert op == "put_object"
            assert Params["Key"].startswith("donations/donor-1/")
            return f"https://s3.ap-southeast-2.amazonaws.com/{Params['Bucket']}/{Params['Key']}?sig=1"

    # Non-donor -> 403
    res_ngo = donation_uploads.lambda_handler(
        _event("ngo-1", "POST", "/donations/upload-url", body={"contentType": "image/jpeg"}),
        None,
        s3_client=FakeS3(),
        users_table=users,
    )
    assert res_ngo["statusCode"] == 403

    # Unsupported MIME type -> 400
    res_bad = donation_uploads.lambda_handler(
        _event("donor-1", "POST", "/donations/upload-url", body={"contentType": "application/pdf"}),
        None,
        s3_client=FakeS3(),
        users_table=users,
    )
    assert res_bad["statusCode"] == 400

    # Missing fileSize -> 400
    res_missing_size = donation_uploads.lambda_handler(
        _event("donor-1", "POST", "/donations/upload-url", body={"contentType": "image/jpeg"}),
        None,
        s3_client=FakeS3(),
        users_table=users,
    )
    assert res_missing_size["statusCode"] == 400

    # Zero / negative / oversized / non-integer fileSize -> 400
    for bad_size in (0, -10, True, 12.5, 6 * 1024 * 1024):
        res_bad_size = donation_uploads.lambda_handler(
            _event(
                "donor-1",
                "POST",
                "/donations/upload-url",
                body={"contentType": "image/jpeg", "fileSize": bad_size},
            ),
            None,
            s3_client=FakeS3(),
            users_table=users,
        )
        assert res_bad_size["statusCode"] == 400

    # Valid JPEG -> 200
    res_ok = donation_uploads.lambda_handler(
        _event("donor-1", "POST", "/donations/upload-url", body={"contentType": "image/jpeg", "fileSize": 1024}),
        None,
        s3_client=FakeS3(),
        users_table=users,
    )
    assert res_ok["statusCode"] == 200
    body = json.loads(res_ok["body"])
    assert body["photoKey"].startswith("donations/donor-1/")
    assert body["uploadUrl"].startswith("https://s3.ap-southeast-2.amazonaws.com/")


def test_presigned_get_photo_urls_and_cross_donor_key_rejection(monkeypatch):
    users = _seed_users()
    table = InMemoryDonationsTable()
    monkeypatch.setenv("PHOTOS_BUCKET_NAME", "blanket-run-photos-test")

    class FakeS3Read:
        def __init__(self, objects):
            self.objects = objects

        def head_object(self, Bucket, Key):
            if Key not in self.objects:
                err = Exception("Not Found")
                err.response = {"Error": {"Code": "404", "Message": "Not Found"}}
                raise err
            return self.objects[Key]

        def generate_presigned_url(self, op, Params, ExpiresIn):
            assert op == "get_object"
            return f"https://s3.ap-southeast-2.amazonaws.com/{Params['Bucket']}/{Params['Key']}?get=1"

    s3_ok = FakeS3Read(
        {
            "donations/donor-1/coat.jpg": {
                "ContentLength": 2048,
                "ContentType": "image/jpeg",
            }
        }
    )

    # Cross-donor photoKey injection -> 403
    res_spoof = donations.lambda_handler(
        _event(
            "donor-2",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/secret.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_ok,
    )
    assert res_spoof["statusCode"] == 403
    assert len(table.items) == 0

    # Owning donor creates donation with photoKeys and retrieves presigned photoUrls
    res_create = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/coat.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_ok,
    )
    assert res_create["statusCode"] == 201
    did = json.loads(res_create["body"])["donationId"]

    res_get = donations.lambda_handler(
        _event("donor-1", "GET", f"/donations/{did}", path_params={"donationId": did}),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_ok,
    )
    assert res_get["statusCode"] == 200
    fetched = json.loads(res_get["body"])
    assert len(fetched["photoUrls"]) == 1
    assert "donations/donor-1/coat.jpg?get=1" in fetched["photoUrls"][0]


def test_server_side_s3_head_object_verification(monkeypatch):
    users = _seed_users()
    table = InMemoryDonationsTable()
    monkeypatch.setenv("PHOTOS_BUCKET_NAME", "blanket-run-photos-test")

    class FakeS3Strict:
        def __init__(self, objects, missing_code="404"):
            self.objects = objects
            self.missing_code = missing_code

        def head_object(self, Bucket, Key):
            if Key not in self.objects:
                err = Exception("Missing")
                err.response = {"Error": {"Code": self.missing_code, "Message": "Missing"}}
                raise err
            return self.objects[Key]

        def generate_presigned_url(self, op, Params, ExpiresIn):
            return f"https://s3.ap-southeast-2.amazonaws.com/{Params['Bucket']}/{Params['Key']}?get=1"

    s3_bad = FakeS3Strict(
        {
            "donations/donor-1/too-big.jpg": {
                "ContentLength": 6 * 1024 * 1024,
                "ContentType": "image/jpeg",
            },
            "donations/donor-1/empty.jpg": {
                "ContentLength": 0,
                "ContentType": "image/jpeg",
            },
            "donations/donor-1/evil.svg": {
                "ContentLength": 512,
                "ContentType": "image/svg+xml",
            },
            "donations/donor-1/valid.png": {
                "ContentLength": 1024,
                "ContentType": "image/png",
            },
        }
    )

    # 1. Missing object (404) rejected and nothing created
    res_missing = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/never-uploaded.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_missing["statusCode"] == 400
    assert len(table.items) == 0

    # 2. Missing object returning S3 403 (without s3:ListBucket) rejected safely
    s3_403 = FakeS3Strict({}, missing_code="403")
    res_missing_403 = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/never-uploaded.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_403,
    )
    assert res_missing_403["statusCode"] == 400
    assert len(table.items) == 0

    # 3. Oversized object (> 5 MB actual S3 size) rejected and nothing created
    res_big = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/too-big.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_big["statusCode"] == 400
    assert len(table.items) == 0

    # 4. Zero-byte object rejected
    res_empty = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/empty.jpg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_empty["statusCode"] == 400
    assert len(table.items) == 0

    # 5. Disallowed actual ContentType rejected
    res_bad_mime = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/evil.svg"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_bad_mime["statusCode"] == 400
    assert len(table.items) == 0

    # 6. Create valid donation, then verify PATCH rejects bad/cross-donor photos without mutating it
    res_ok = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            "/donations",
            body=_sample_payload(photoKeys=["donations/donor-1/valid.png"]),
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_ok["statusCode"] == 201
    did = json.loads(res_ok["body"])["donationId"]

    res_patch_bad = donations.lambda_handler(
        _event(
            "donor-1",
            "PATCH",
            f"/donations/{did}",
            path_params={"donationId": did},
            body={"title": "Should Not Save", "photoKeys": ["donations/donor-1/too-big.jpg"]},
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_patch_bad["statusCode"] == 400
    assert table.items[did]["title"] == "Warm Wool Blankets"
    assert table.items[did]["photoKeys"] == ["donations/donor-1/valid.png"]

    res_patch_cross = donations.lambda_handler(
        _event(
            "donor-1",
            "PATCH",
            f"/donations/{did}",
            path_params={"donationId": did},
            body={"title": "Should Not Save", "photoKeys": ["donations/donor-2/other.png"]},
        ),
        None,
        donations_table=table,
        users_table=users,
        s3_client=s3_bad,
    )
    assert res_patch_cross["statusCode"] == 403
    assert table.items[did]["title"] == "Warm Wool Blankets"
    assert table.items[did]["photoKeys"] == ["donations/donor-1/valid.png"]


def test_dynamodb_decimal_serialization_across_all_donation_endpoints():
    from decimal import Decimal
    from services import donations_repo

    class DecimalDonationsTable(InMemoryDonationsTable):
        def _as_ddb(self, item: dict) -> dict:
            out = dict(item)
            for key in ("quantity", "quantityAvailable", "quantityAllocated"):
                if key in out and isinstance(out[key], (int, float)):
                    out[key] = Decimal(str(out[key]))
            return out

        def get_item(self, Key):
            res = super().get_item(Key)
            return {"Item": self._as_ddb(res["Item"])} if "Item" in res else {}

        def query(self, **kwargs):
            res = super().query(**kwargs)
            res["Items"] = [self._as_ddb(it) for it in res.get("Items", [])]
            return res

        def update_item(self, **kwargs):
            res = super().update_item(**kwargs)
            res["Attributes"] = self._as_ddb(res["Attributes"])
            return res

    users = _seed_users()
    table = DecimalDonationsTable()

    # Create
    res_create = donations.lambda_handler(
        _event("donor-1", "POST", "/donations", body=_sample_payload(clientRequestId="dec-1")),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_create["statusCode"] == 201
    did = json.loads(res_create["body"])["donationId"]

    # Idempotent duplicate returning Decimal from get_item -> must serialize cleanly (200)
    res_dup = donations.lambda_handler(
        _event("donor-1", "POST", "/donations", body=_sample_payload(clientRequestId="dec-1")),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_dup["statusCode"] == 200
    assert json.loads(res_dup["body"])["quantity"] == 10

    # List -> must serialize Decimal fields cleanly (200)
    res_list = donations.lambda_handler(
        _event("donor-1", "GET", "/donations"),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_list["statusCode"] == 200
    listed = json.loads(res_list["body"])
    assert listed["donations"][0]["quantity"] == 10
    assert listed["stats"]["total"] == 1

    # Get detail -> must serialize Decimal fields cleanly (200)
    res_get = donations.lambda_handler(
        _event("donor-1", "GET", f"/donations/{did}", path_params={"donationId": did}),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_get["statusCode"] == 200
    assert json.loads(res_get["body"])["quantityAvailable"] == 10

    # Update -> ALL_NEW with Decimal must serialize cleanly (200)
    res_patch = donations.lambda_handler(
        _event(
            "donor-1",
            "PATCH",
            f"/donations/{did}",
            path_params={"donationId": did},
            body={"quantity": 14},
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_patch["statusCode"] == 200
    assert json.loads(res_patch["body"])["quantity"] == 14

    # Cancel -> ALL_NEW with Decimal must serialize cleanly (200)
    res_cancel = donations.lambda_handler(
        _event(
            "donor-1",
            "POST",
            f"/donations/{did}/cancel",
            path_params={"donationId": did},
        ),
        None,
        donations_table=table,
        users_table=users,
    )
    assert res_cancel["statusCode"] == 200
    assert json.loads(res_cancel["body"])["quantityAvailable"] == 0
    assert donations_repo.get_s3_client(s3_client="sentinel") == "sentinel"


def test_get_s3_client_uses_regional_virtual_sigv4(monkeypatch):
    import types
    from services import donations_repo

    captured = {}

    class FakeConfig:
        def __init__(self, **kwargs):
            self.kwargs = kwargs
            captured["config"] = kwargs

    class FakeBoto3:
        @staticmethod
        def client(service, **kwargs):
            captured["service"] = service
            captured["client_kwargs"] = kwargs
            return "regional-s3-client"

    botocore_mod = types.ModuleType("botocore")
    botocore_cfg_mod = types.ModuleType("botocore.config")
    botocore_cfg_mod.Config = FakeConfig
    botocore_mod.config = botocore_cfg_mod

    monkeypatch.setenv("AWS_REGION", "ap-southeast-2")
    monkeypatch.setitem(sys.modules, "boto3", FakeBoto3)
    monkeypatch.setitem(sys.modules, "botocore", botocore_mod)
    monkeypatch.setitem(sys.modules, "botocore.config", botocore_cfg_mod)

    client = donations_repo.get_s3_client()
    assert client == "regional-s3-client"
    assert captured["service"] == "s3"
    assert captured["client_kwargs"]["region_name"] == "ap-southeast-2"
    assert captured["client_kwargs"]["endpoint_url"] == "https://s3.ap-southeast-2.amazonaws.com"
    assert captured["config"]["signature_version"] == "s3v4"
    assert captured["config"]["s3"] == {"addressing_style": "virtual"}
