import logging
import os
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

USERS_TABLE_NAME = os.environ.get("USERS_TABLE_NAME", "BlanketRun-Users")

ROLE_STATUS_MAP = {
    "DONOR": ("DONOR", "ACTIVE"),
    "VOLUNTEER": ("VOLUNTEER", "ACTIVE"),
    "NGO": ("NGO", "PENDING_VERIFICATION"),
}

FALLBACK_ROLE = "UNASSIGNED"
FALLBACK_STATUS = "PENDING_REVIEW"

ALLOWED_PROFILE_FIELDS = {"fullName", "phone", "city", "address", "profileInfo"}
FORBIDDEN_FIELDS_LOWER = {
    "userid",
    "sub",
    "role",
    "status",
    "verificationstatus",
    "ngoverificationstatus",
    "emailverified",
    "email_verified",
    "permissions",
    "isadmin",
    "is_admin",
    "admin",
    "verified",
    "groups",
    "cognitogroups",
    "email",
    "createdat",
    "updatedat",
}


class ForbiddenFieldError(Exception):
    """Raised when a client attempts to modify protected identity/role fields."""


class ValidationError(Exception):
    """Raised when incoming profile fields fail validation."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_users_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(USERS_TABLE_NAME)


def is_conditional_check_failed(exc: Exception) -> bool:
    resp = getattr(exc, "response", None)
    return (
        isinstance(resp, dict)
        and resp.get("Error", {}).get("Code") == "ConditionalCheckFailedException"
    )


def resolve_role_and_status(requested_role: str | None) -> tuple[str, str]:
    """Strictly validate requested_role; never silently promote to DONOR/ACTIVE."""
    normalized = (requested_role or "").strip().upper()
    if normalized in ROLE_STATUS_MAP:
        return ROLE_STATUS_MAP[normalized]

    logger.warning(
        "Invalid or missing custom:requestedRole during registration; assigning restricted status %s.",
        FALLBACK_STATUS,
    )
    return (FALLBACK_ROLE, FALLBACK_STATUS)


def get_user_by_id(user_id: str, table=None) -> dict | None:
    tbl = get_users_table(table)
    resp = tbl.get_item(Key={"userId": user_id})
    return resp.get("Item")


def create_user_if_absent(
    *,
    user_id: str,
    email: str,
    full_name: str,
    requested_role: str | None,
    table=None,
) -> tuple[dict, bool]:
    """Create a user profile idempotently; returns (item, created_bool)."""
    tbl = get_users_table(table)
    role, status = resolve_role_and_status(requested_role)
    now = _now_iso()

    item = {
        "userId": user_id,
        "email": (email or "").strip().lower(),
        "fullName": (full_name or "").strip(),
        "role": role,
        "status": status,
        "createdAt": now,
        "updatedAt": now,
    }

    try:
        tbl.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(userId)",
        )
        return item, True
    except Exception as exc:
        if is_conditional_check_failed(exc):
            logger.info("Duplicate PostConfirmation trigger ignored for existing user.")
            existing = get_user_by_id(user_id, table=tbl)
            return existing or item, False
        raise


def update_user_profile(user_id: str, payload: dict, table=None) -> dict:
    """Update only permitted profile fields for an authenticated user."""
    if not isinstance(payload, dict) or not payload:
        raise ValidationError("Request body must contain at least one profile field.")

    attempted_forbidden = [
        k for k in payload.keys() if str(k).strip().lower() in FORBIDDEN_FIELDS_LOWER
    ]
    if attempted_forbidden:
        raise ForbiddenFieldError(
            f"Cannot modify protected fields: {', '.join(sorted(attempted_forbidden))}"
        )

    unknown_fields = set(payload.keys()) - ALLOWED_PROFILE_FIELDS
    if unknown_fields:
        raise ValidationError(
            f"Unsupported profile fields: {', '.join(sorted(unknown_fields))}"
        )

    cleaned: dict[str, str] = {}
    for key, val in payload.items():
        if not isinstance(val, str):
            raise ValidationError(f"Field '{key}' must be a string.")
        trimmed = val.strip()
        if key == "fullName" and not trimmed:
            raise ValidationError("Field 'fullName' cannot be empty.")
        if len(trimmed) > 300:
            raise ValidationError(f"Field '{key}' exceeds maximum length of 300 characters.")
        cleaned[key] = trimmed

    cleaned["updatedAt"] = _now_iso()

    expr_names = {}
    expr_values = {}
    set_clauses = []
    for idx, (key, val) in enumerate(cleaned.items()):
        name_token = f"#f{idx}"
        val_token = f":v{idx}"
        expr_names[name_token] = key
        expr_values[val_token] = val
        set_clauses.append(f"{name_token} = {val_token}")

    tbl = get_users_table(table)
    resp = tbl.update_item(
        Key={"userId": user_id},
        UpdateExpression="SET " + ", ".join(set_clauses),
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ConditionExpression="attribute_exists(userId)",
        ReturnValues="ALL_NEW",
    )
    return resp["Attributes"]
