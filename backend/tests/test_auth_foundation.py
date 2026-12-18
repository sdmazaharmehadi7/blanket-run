import json
import sys
from pathlib import Path

# Ensure backend root is importable
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from handlers import me, post_confirmation, update_profile  # noqa: E402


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
        if ConditionExpression == "attribute_exists(userId)" and uid not in self.items:
            raise MockConditionalCheckFailed("Missing")
        item = dict(self.items[uid])
        clauses = UpdateExpression.replace("SET ", "", 1).split(", ")
        for clause in clauses:
            name_tok, val_tok = clause.split(" = ")
            field = ExpressionAttributeNames[name_tok]
            item[field] = ExpressionAttributeValues[val_tok]
        self.items[uid] = item
        return {"Attributes": dict(item)}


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
