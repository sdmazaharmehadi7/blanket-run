import json
import sys
from pathlib import Path

# Ensure backend/src is importable
BACKEND_SRC = Path(__file__).resolve().parents[1] / "src"
if str(BACKEND_SRC) not in sys.path:
    sys.path.insert(0, str(BACKEND_SRC))

from handlers import admin_ngos, initialize_profile, me, post_confirmation, update_profile  # noqa: E402


class MockConditionalCheckFailed(Exception):
    def __init__(self, message="ConditionalCheckFailedException"):
        super().__init__(message)
        self.response = {
            "Error": {
                "Code": "ConditionalCheckFailedException",
                "Message": message,
            }
        }


class InMemoryUsersTable:
    """Minimal DynamoDB Table mock supporting ConditionExpression for unit tests."""

    def __init__(self):
        self.items = {}

    def get_item(self, Key):
        item = self.items.get(Key["userId"])
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item, ConditionExpression=None):
        uid = Item["userId"]
        if ConditionExpression == "attribute_not_exists(userId)" and uid in self.items:
            raise MockConditionalCheckFailed("Exists")
        self.items[uid] = dict(Item)

    # Apply SET clauses
    def update_item(
        self,
        Key,
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
        ConditionExpression=None,
        ReturnValues="ALL_NEW",
    ):
        uid = Key["userId"]
        if ConditionExpression and "attribute_exists(userId)" in ConditionExpression and uid not in self.items:
            raise MockConditionalCheckFailed("Missing")
        item = dict(self.items[uid])
        if ConditionExpression and "#s <> :newStatus" in ConditionExpression:
            if item.get("status") == ExpressionAttributeValues[":newStatus"]:
                raise MockConditionalCheckFailed("Status conflict")
        clauses = UpdateExpression.replace("SET ", "", 1).split(", ")
        for clause in clauses:
            name_tok, val_tok = clause.split(" = ")
            field = ExpressionAttributeNames[name_tok]
            item[field] = ExpressionAttributeValues[val_tok]
        self.items[uid] = item
        return {"Attributes": dict(item)}

    def scan(
        self,
        FilterExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        **kwargs,
    ):
        results = []
        for item in self.items.values():
            if item.get("role") != "NGO":
                continue
            if ExpressionAttributeValues and ":s" in ExpressionAttributeValues:
                if item.get("status") != ExpressionAttributeValues[":s"]:
                    continue
            results.append(dict(item))
        return {"Items": results}


def _jwt_event(sub: str | None, body: dict | None = None, query: dict | None = None):
    event = {"requestContext": {"authorizer": {"jwt": {"claims": {}}}}}
    if sub:
        event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"] = sub
    if body is not None:
        event["body"] = json.dumps(body)
    if query is not None:
        event["queryStringParameters"] = query
    return event


def _cognito_confirm_event(
    sub: str,
    email: str,
    name: str,
    requested_role: str | None = None,
    trigger_source: str = "PostConfirmation_ConfirmSignUp",
):
    attrs = {"sub": sub, "email": email, "name": name}
    if requested_role is not None:
        attrs["custom:requestedRole"] = requested_role
    return {
        "triggerSource": trigger_source,
        "userName": sub,
        "request": {"userAttributes": attrs},
    }


def test_valid_donor_registration():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-donor", "donor@example.com", "Alice Donor", "DONOR"),
        None,
        table=table,
    )
    assert table.items["sub-donor"]["role"] == "DONOR"
    assert table.items["sub-donor"]["status"] == "ACTIVE"


def test_valid_volunteer_registration():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-vol", "vol@example.com", "Bob Vol", "VOLUNTEER"),
        None,
        table=table,
    )
    assert table.items["sub-vol"]["role"] == "VOLUNTEER"
    assert table.items["sub-vol"]["status"] == "ACTIVE"


def test_valid_ngo_registration_pending_verification():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo", "ngo@example.org", "Shelter Org", "NGO"),
        None,
        table=table,
    )
    assert table.items["sub-ngo"]["role"] == "NGO"
    assert table.items["sub-ngo"]["status"] == "PENDING_VERIFICATION"


def test_missing_requested_role_assigns_pending_review_not_donor():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-missing-role", "m@example.com", "No Role", None),
        None,
        table=table,
    )
    assert table.items["sub-missing-role"]["role"] == "UNASSIGNED"
    assert table.items["sub-missing-role"]["status"] == "PENDING_REVIEW"


def test_invalid_requested_role_assigns_pending_review_not_donor():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-admin", "bad@example.com", "Bad Actor", "ADMIN"),
        None,
        table=table,
    )
    assert table.items["sub-admin"]["role"] == "UNASSIGNED"
    assert table.items["sub-admin"]["status"] == "PENDING_REVIEW"


def test_duplicate_post_confirmation_preserves_existing_profile():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo", "ngo@example.org", "Shelter Org", "NGO"),
        None,
        table=table,
    )
    # Simulate an admin verifying the NGO, then a duplicate trigger arriving
    table.items["sub-ngo"]["status"] = "ACTIVE"
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo", "ngo@example.org", "Overwrite", "DONOR"),
        None,
        table=table,
    )
    assert table.items["sub-ngo"]["role"] == "NGO"
    assert table.items["sub-ngo"]["status"] == "ACTIVE"
    assert table.items["sub-ngo"]["fullName"] == "Shelter Org"


def test_get_me_unauthorized_and_authorized_and_ignores_spoofed_userid():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-1", "u1@example.com", "User One", "DONOR"),
        None,
        table=table,
    )
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-2", "u2@example.com", "User Two", "VOLUNTEER"),
        None,
        table=table,
    )

    # Unauthorized without JWT claims
    unauth = me.lambda_handler(_jwt_event(None), None, table=table)
    assert unauth["statusCode"] == 401

    # Missing profile returns 404
    missing = me.lambda_handler(_jwt_event("sub-missing"), None, table=table)
    assert missing["statusCode"] == 404

    # Authorized returns only caller's own sub, ignoring any query userId
    ok = me.lambda_handler(
        _jwt_event("sub-1", query={"userId": "sub-2"}),
        None,
        table=table,
    )
    assert ok["statusCode"] == 200
    body = json.loads(ok["body"])
    assert body["userId"] == "sub-1"
    assert body["email"] == "u1@example.com"


def test_patch_profile_allows_valid_fields_and_blocks_protected_fields():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo", "ngo@example.org", "North Shelter", "NGO"),
        None,
        table=table,
    )

    # Valid profile update
    res_ok = update_profile.lambda_handler(
        _jwt_event("sub-ngo", {"city": "Sydney", "phone": "+61400000000"}),
        None,
        table=table,
    )
    assert res_ok["statusCode"] == 200
    updated = json.loads(res_ok["body"])
    assert updated["city"] == "Sydney"
    assert updated["status"] == "PENDING_VERIFICATION"

    # Attempt to modify role
    res_role = update_profile.lambda_handler(
        _jwt_event("sub-ngo", {"role": "ADMIN"}),
        None,
        table=table,
    )
    assert res_role["statusCode"] == 403

    # Attempt to modify status / NGO verification status
    for forbidden_payload in [
        {"status": "ACTIVE"},
        {"verificationStatus": "VERIFIED"},
        {"ngoVerificationStatus": "ACTIVE"},
        {"userId": "sub-other"},
    ]:
        res_forbidden = update_profile.lambda_handler(
            _jwt_event("sub-ngo", forbidden_payload),
            None,
            table=table,
        )
        assert res_forbidden["statusCode"] == 403

    # Empty body rejected with 400
    res_empty = update_profile.lambda_handler(
        _jwt_event("sub-ngo", {}),
        None,
        table=table,
    )
    assert res_empty["statusCode"] == 400

    # Malformed JSON rejected with 400
    bad_json_event = _jwt_event("sub-ngo")
    bad_json_event["body"] = "{not-valid-json"
    res_bad_json = update_profile.lambda_handler(bad_json_event, None, table=table)
    assert res_bad_json["statusCode"] == 400


def test_unexpected_dynamodb_error_returns_safe_500():
    class BrokenTable:
        def get_item(self, Key):
            raise RuntimeError("sensitive internal connection string")

        def update_item(self, **kwargs):
            raise RuntimeError("sensitive internal connection string")

    res_me = me.lambda_handler(_jwt_event("sub-1"), None, table=BrokenTable())
    assert res_me["statusCode"] == 500
    assert "sensitive" not in res_me["body"]

    res_patch = update_profile.lambda_handler(
        _jwt_event("sub-1", {"city": "Sydney"}), None, table=BrokenTable()
    )
    assert res_patch["statusCode"] == 500
    assert "sensitive" not in res_patch["body"]


def test_incomplete_existing_user_completes_profile_and_preserves_existing_fields():
    table = InMemoryUsersTable()
    # Existing donor created before signup-to-profile persistence
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-existing", "donor@example.com", "Existing Donor", "DONOR"),
        None,
        table=table,
    )

    # First GET /me returns base profile without contact fields
    initial_res = me.lambda_handler(_jwt_event("sub-existing"), None, table=table)
    assert initial_res["statusCode"] == 200
    initial = json.loads(initial_res["body"])
    assert initial["fullName"] == "Existing Donor"
    assert "phone" not in initial

    # User completes missing contact fields via PATCH /me/profile
    res_save = update_profile.lambda_handler(
        _jwt_event(
            "sub-existing",
            {
                "phone": "+61 400 123 456",
                "city": "Sydney",
                "address": "42 George St",
            },
        ),
        None,
        table=table,
    )
    assert res_save["statusCode"] == 200

    # Empty optional values must NOT overwrite existing valid profile fields
    res_partial = update_profile.lambda_handler(
        _jwt_event(
            "sub-existing",
            {
                "phone": "",
                "city": "Melbourne",
                "address": "   ",
            },
        ),
        None,
        table=table,
    )
    assert res_partial["statusCode"] == 200
    updated = json.loads(res_partial["body"])
    assert updated["phone"] == "+61 400 123 456"
    assert updated["city"] == "Melbourne"
    assert updated["address"] == "42 George St"

    # GET /me returns all persisted fields
    after_res = me.lambda_handler(_jwt_event("sub-existing"), None, table=table)
    assert after_res["statusCode"] == 200
    after = json.loads(after_res["body"])
    assert after["phone"] == "+61 400 123 456"
    assert after["city"] == "Melbourne"
    assert after["address"] == "42 George St"


def test_role_specific_signup_profile_fields_and_all_empty_rejection():
    table = InMemoryUsersTable()
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-vol", "vol@example.com", "Vol User", "VOLUNTEER"),
        None,
        table=table,
    )

    res_vol = update_profile.lambda_handler(
        _jwt_event(
            "sub-vol",
            {
                "phone": "+61 400 999 888",
                "city": "Sydney",
                "transportAvailability": "Car",
                "availability": "Weekends",
            },
        ),
        None,
        table=table,
    )
    assert res_vol["statusCode"] == 200
    vol_data = json.loads(res_vol["body"])
    assert vol_data["transportAvailability"] == "Car"
    assert vol_data["availability"] == "Weekends"

    # Sending only empty optional strings is rejected with 400
    res_only_empty = update_profile.lambda_handler(
        _jwt_event("sub-vol", {"phone": "  ", "city": ""}),
        None,
        table=table,
    )
    assert res_only_empty["statusCode"] == 400


def test_initialize_profile_recovers_missing_user_and_is_idempotent():
    table = InMemoryUsersTable()

    # Unauthorized without JWT
    unauth = initialize_profile.lambda_handler(_jwt_event(None), None, table=table)
    assert unauth["statusCode"] == 401

    # Valid Cognito user whose PostConfirmation ran before trigger was attached
    ev = {
        "requestContext": {
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": "699e24e8-9091-70dd-7d4f-fbc4e955bfda",
                        "email": "legacy@example.com",
                        "name": "Legacy Donor",
                        "custom:requestedRole": "DONOR",
                    }
                }
            }
        },
        "body": json.dumps({"role": "ADMIN", "status": "ACTIVE"}),
    }
    res_create = initialize_profile.lambda_handler(ev, None, table=table)
    assert res_create["statusCode"] == 201
    created = json.loads(res_create["body"])
    # Role & status come strictly from verified JWT claims, never body
    assert created["role"] == "DONOR"
    assert created["status"] == "ACTIVE"

    # Calling initialize again does NOT overwrite existing profile
    table.items["699e24e8-9091-70dd-7d4f-fbc4e955bfda"]["city"] = "Sydney"
    res_second = initialize_profile.lambda_handler(ev, None, table=table)
    assert res_second["statusCode"] == 200
    second = json.loads(res_second["body"])
    assert second["city"] == "Sydney"


def test_initialize_profile_enforces_ngo_pending_and_invalid_role_rules():
    table = InMemoryUsersTable()

    ngo_ev = {
        "requestContext": {
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": "sub-legacy-ngo",
                        "email": "ngo@example.org",
                        "name": "Legacy Shelter",
                        "custom:requestedRole": "NGO",
                    }
                }
            }
        },
        "body": json.dumps({"city": "Sydney", "status": "ACTIVE"}),
    }
    res_ngo = initialize_profile.lambda_handler(ngo_ev, None, table=table)
    assert res_ngo["statusCode"] == 201
    ngo_data = json.loads(res_ngo["body"])
    assert ngo_data["role"] == "NGO"
    assert ngo_data["status"] == "PENDING_VERIFICATION"
    assert ngo_data["city"] == "Sydney"

    bad_ev = {
        "requestContext": {
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": "sub-legacy-bad",
                        "email": "bad@example.com",
                        "name": "No Role",
                    }
                }
            }
        },
        "body": "{}",
    }
    res_bad = initialize_profile.lambda_handler(bad_ev, None, table=table)
    assert res_bad["statusCode"] == 201
    bad_data = json.loads(res_bad["body"])
    assert bad_data["role"] == "UNASSIGNED"
    assert bad_data["status"] == "PENDING_REVIEW"


def test_initialize_profile_concurrent_race_does_not_overwrite():
    table = InMemoryUsersTable()
    # Pre-seed as if a concurrent request won the PutItem race milliseconds earlier
    table.items["sub-race"] = {
        "userId": "sub-race",
        "email": "race@example.com",
        "fullName": "Winner",
        "role": "NGO",
        "status": "ACTIVE",
        "city": "Sydney",
    }

    race_ev = {
        "requestContext": {
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": "sub-race",
                        "email": "race@example.com",
                        "name": "Loser",
                        "custom:requestedRole": "DONOR",
                    }
                }
            }
        },
        "body": json.dumps({"city": "Overwritten"}),
    }
    res = initialize_profile.lambda_handler(race_ev, None, table=table)
    assert res["statusCode"] == 200
    body = json.loads(res["body"])
    assert body["fullName"] == "Winner"
    assert body["role"] == "NGO"
    assert body["status"] == "ACTIVE"
    assert body["city"] == "Sydney"


def test_ngo_initialization_preserves_org_metadata_and_enforces_isolation():
    table = InMemoryUsersTable()

    ngo_ev = {
        "requestContext": {
            "authorizer": {
                "jwt": {
                    "claims": {
                        "sub": "sub-ngo-init",
                        "email": "shelter@example.org",
                        "name": "Winter Haven Shelter",
                        "custom:requestedRole": "NGO",
                    }
                }
            }
        },
        "body": json.dumps(
            {
                "fullName": "Winter Haven Shelter",
                "contactPerson": "Jane Coordinator",
                "orgRegId": "REG-2026-99",
                "phone": "+61 400 555 000",
                "city": "Sydney",
                "address": "88 Shelter Rd",
                "role": "ADMIN",
                "status": "ACTIVE",
                "userId": "sub-other",
            }
        ),
    }

    res_init = initialize_profile.lambda_handler(ngo_ev, None, table=table)
    assert res_init["statusCode"] == 201
    created = json.loads(res_init["body"])
    assert created["userId"] == "sub-ngo-init"
    assert created["role"] == "NGO"
    assert created["status"] == "PENDING_VERIFICATION"
    assert created["contactPerson"] == "Jane Coordinator"
    assert created["orgRegId"] == "REG-2026-99"
    assert created["phone"] == "+61 400 555 000"
    assert created["city"] == "Sydney"
    assert created["address"] == "88 Shelter Rd"

    # Subsequent partial update preserves contactPerson and orgRegId
    res_patch = update_profile.lambda_handler(
        _jwt_event("sub-ngo-init", {"city": "Melbourne"}),
        None,
        table=table,
    )
    assert res_patch["statusCode"] == 200
    patched = json.loads(res_patch["body"])
    assert patched["city"] == "Melbourne"
    assert patched["contactPerson"] == "Jane Coordinator"
    assert patched["orgRegId"] == "REG-2026-99"
    assert patched["status"] == "PENDING_VERIFICATION"

    # Different user cannot access NGO's profile via GET /me
    other_res = me.lambda_handler(
        _jwt_event("sub-other-user", query={"userId": "sub-ngo-init"}),
        None,
        table=table,
    )
    assert other_res["statusCode"] == 404


def _admin_http_event(
    sub: str | None,
    method: str,
    path: str,
    path_params: dict | None = None,
    query: dict | None = None,
    body: dict | None = None,
):
    event = {
        "requestContext": {
            "http": {"method": method, "path": path},
            "authorizer": {"jwt": {"claims": {}}},
        },
        "pathParameters": path_params or {},
        "queryStringParameters": query or {},
    }
    if sub:
        event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"] = sub
    if body is not None:
        event["body"] = json.dumps(body)
    return event


def test_admin_authorization_and_ngo_approval_rejection_flow():
    table = InMemoryUsersTable()
    # Seed 1 ADMIN, 1 DONOR, 2 PENDING_VERIFICATION NGOs
    table.items["sub-admin"] = {
        "userId": "sub-admin",
        "email": "admin@blanketrun.org",
        "fullName": "Root Admin",
        "role": "ADMIN",
        "status": "ACTIVE",
    }
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-donor", "donor@example.com", "Donor", "DONOR"),
        None,
        table=table,
    )
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo-1", "ngo1@example.org", "Shelter One", "NGO"),
        None,
        table=table,
    )
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo-2", "ngo2@example.org", "Shelter Two", "NGO"),
        None,
        table=table,
    )

    # 1. Unauthenticated -> 401
    res_unauth = admin_ngos.lambda_handler(
        _admin_http_event(None, "GET", "/admin/ngos"), None, table=table
    )
    assert res_unauth["statusCode"] == 401

    # 2. Non-admin (Donor / NGO) -> 403
    for non_admin in ("sub-donor", "sub-ngo-1"):
        res_forbid = admin_ngos.lambda_handler(
            _admin_http_event(non_admin, "GET", "/admin/ngos"), None, table=table
        )
        assert res_forbid["statusCode"] == 403

        res_forbid_approve = admin_ngos.lambda_handler(
            _admin_http_event(
                non_admin,
                "POST",
                "/admin/ngos/sub-ngo-1/approve",
                path_params={"ngoUserId": "sub-ngo-1"},
            ),
            None,
            table=table,
        )
        assert res_forbid_approve["statusCode"] == 403

    # 3. Admin lists pending NGOs -> returns 2
    res_list = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "GET",
            "/admin/ngos",
            query={"status": "PENDING_VERIFICATION"},
        ),
        None,
        table=table,
    )
    assert res_list["statusCode"] == 200
    assert len(json.loads(res_list["body"])["ngos"]) == 2

    # 4. Admin approves Shelter One -> ACTIVE + history recorded
    res_app = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-ngo-1/approve",
            path_params={"ngoUserId": "sub-ngo-1"},
        ),
        None,
        table=table,
    )
    assert res_app["statusCode"] == 200
    ngo1 = json.loads(res_app["body"])
    assert ngo1["status"] == "ACTIVE"
    assert ngo1["reviewedBy"] == "sub-admin"
    assert len(ngo1["verificationHistory"]) == 1

    # 5. Duplicate approval -> 409 Conflict
    res_dup = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-ngo-1/approve",
            path_params={"ngoUserId": "sub-ngo-1"},
        ),
        None,
        table=table,
    )
    assert res_dup["statusCode"] == 409

    # 6. Reject without reason -> 400
    res_no_reason = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-ngo-2/reject",
            path_params={"ngoUserId": "sub-ngo-2"},
            body={"reason": "   "},
        ),
        None,
        table=table,
    )
    assert res_no_reason["statusCode"] == 400

    # 7. Admin rejects Shelter Two with reason -> REJECTED
    res_rej = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-ngo-2/reject",
            path_params={"ngoUserId": "sub-ngo-2"},
            body={"reason": "Invalid registration ID"},
        ),
        None,
        table=table,
    )
    assert res_rej["statusCode"] == 200
    ngo2 = json.loads(res_rej["body"])
    assert ngo2["status"] == "REJECTED"
    assert ngo2["rejectionReason"] == "Invalid registration ID"


def test_admin_edge_cases_volunteer_inactive_admin_race_and_db_failure():
    table = InMemoryUsersTable()
    table.items["sub-admin"] = {
        "userId": "sub-admin",
        "email": "admin@blanketrun.org",
        "fullName": "Root Admin",
        "role": "ADMIN",
        "status": "ACTIVE",
    }
    table.items["sub-inactive-admin"] = {
        "userId": "sub-inactive-admin",
        "email": "oldadmin@blanketrun.org",
        "fullName": "Suspended Admin",
        "role": "ADMIN",
        "status": "SUSPENDED",
    }
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-vol", "vol@example.com", "Vol", "VOLUNTEER"),
        None,
        table=table,
    )
    post_confirmation.lambda_handler(
        _cognito_confirm_event("sub-ngo", "ngo@example.org", "Shelter", "NGO"),
        None,
        table=table,
    )

    # Volunteer and inactive Admin receive 403
    for caller in ("sub-vol", "sub-inactive-admin"):
        res = admin_ngos.lambda_handler(
            _admin_http_event(caller, "GET", "/admin/ngos"), None, table=table
        )
        assert res["statusCode"] == 403

    # Approving a non-NGO (Volunteer) -> 400; missing NGO -> 404
    res_non_ngo = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-vol/approve",
            path_params={"ngoUserId": "sub-vol"},
        ),
        None,
        table=table,
    )
    assert res_non_ngo["statusCode"] == 400

    res_missing = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-none/approve",
            path_params={"ngoUserId": "sub-none"},
        ),
        None,
        table=table,
    )
    assert res_missing["statusCode"] == 404

    # Simulated concurrent update race -> 409 Conflict
    class RaceTable(InMemoryUsersTable):
        def update_item(self, **kwargs):
            raise MockConditionalCheckFailed("Concurrent status change")

    race_table = RaceTable()
    race_table.items = dict(table.items)
    res_race = admin_ngos.lambda_handler(
        _admin_http_event(
            "sub-admin",
            "POST",
            "/admin/ngos/sub-ngo/approve",
            path_params={"ngoUserId": "sub-ngo"},
        ),
        None,
        table=race_table,
    )
    assert res_race["statusCode"] == 409

    # Unexpected DynamoDB failure -> safe 500
    class BrokenScanTable(InMemoryUsersTable):
        def scan(self, **kwargs):
            raise RuntimeError("sensitive internal error")

    broken = BrokenScanTable()
    broken.items["sub-admin"] = table.items["sub-admin"]
    res_err = admin_ngos.lambda_handler(
        _admin_http_event("sub-admin", "GET", "/admin/ngos"), None, table=broken
    )
    assert res_err["statusCode"] == 500
    assert "sensitive" not in res_err["body"]
