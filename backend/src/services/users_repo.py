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

ALLOWED_PROFILE_FIELDS = {
    "fullName",
    "phone",
    "city",
    "address",
    "profileInfo",
    "contactPerson",
    "orgRegId",
    "transportAvailability",
    "availability",
    "serviceRadiusKm",
    "pickupCapability",
    "skills",
    "latitude",
    "longitude",
    "volunteerAvailabilityStatus",
    "transportType",
    "carryingCapacity",
}
ALLOWED_PICKUP_CAPABILITIES = {"FULL_PICKUP", "LOCAL_ONLY", "DROP_OFF_ONLY", "FLEXIBLE"}
ALLOWED_VOLUNTEER_AVAILABILITY = {"AVAILABLE", "BUSY", "UNAVAILABLE"}
VOLUNTEER_AVAILABILITY_FIELDS = {
    "volunteerAvailabilityStatus",
    "availability",
    "transportAvailability",
    "transportType",
    "carryingCapacity",
    "skills",
    "city",
}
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


class AdminRequiredError(Exception):
    """Raised when a non-admin user attempts an administrator action."""


class NotFoundError(Exception):
    """Raised when a target user/NGO record does not exist."""


class ConflictError(Exception):
    """Raised on duplicate or invalid state transitions."""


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
        if key in {"serviceRadiusKm", "latitude", "longitude", "carryingCapacity"} and isinstance(val, (int, float)) and not isinstance(val, bool):
            val = str(val)
        elif not isinstance(val, str):
            raise ValidationError(f"Field '{key}' must be a string.")
        trimmed = val.strip()
        if key == "fullName" and not trimmed:
            raise ValidationError("Field 'fullName' cannot be empty.")
        if len(trimmed) > 300:
            raise ValidationError(f"Field '{key}' exceeds maximum length of 300 characters.")
        # Preserve existing valid profile fields by skipping empty optional values
        if trimmed:
            if key == "pickupCapability":
                cap = trimmed.upper()
                if cap not in ALLOWED_PICKUP_CAPABILITIES:
                    raise ValidationError(
                        "pickupCapability must be FULL_PICKUP, LOCAL_ONLY, DROP_OFF_ONLY, or FLEXIBLE."
                    )
                cleaned[key] = cap
            elif key == "volunteerAvailabilityStatus":
                st = trimmed.upper()
                if st not in ALLOWED_VOLUNTEER_AVAILABILITY:
                    raise ValidationError(
                        "volunteerAvailabilityStatus must be AVAILABLE, BUSY, or UNAVAILABLE."
                    )
                cleaned[key] = st
            elif key == "carryingCapacity":
                if len(trimmed) > 80:
                    raise ValidationError("carryingCapacity cannot exceed 80 characters.")
                cleaned[key] = trimmed
            elif key == "transportType":
                if len(trimmed) > 80:
                    raise ValidationError("transportType cannot exceed 80 characters.")
                cleaned[key] = trimmed
            elif key == "serviceRadiusKm":
                try:
                    rad = float(trimmed)
                except ValueError as exc:
                    raise ValidationError("serviceRadiusKm must be a number.") from exc
                if rad < 1 or rad > 500:
                    raise ValidationError("serviceRadiusKm must be between 1 and 500 km.")
                cleaned[key] = str(int(rad) if rad.is_integer() else rad)
            elif key == "latitude":
                try:
                    lat = float(trimmed)
                except ValueError as exc:
                    raise ValidationError("latitude must be a valid number.") from exc
                if lat < -90 or lat > 90:
                    raise ValidationError("latitude must be between -90 and 90.")
                cleaned[key] = str(lat)
            elif key == "longitude":
                try:
                    lon = float(trimmed)
                except ValueError as exc:
                    raise ValidationError("longitude must be a valid number.") from exc
                if lon < -180 or lon > 180:
                    raise ValidationError("longitude must be between -180 and 180.")
                cleaned[key] = str(lon)
            else:
                cleaned[key] = trimmed

    if not cleaned:
        raise ValidationError("At least one non-empty profile field is required.")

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


def update_volunteer_availability(user_id: str, payload: dict, table=None) -> dict:
    """Allow an ACTIVE Volunteer to update availability, transport, capacity, and skills."""
    caller = get_user_by_id(user_id, table=table)
    if (
        not caller
        or str(caller.get("role", "")).upper() != "VOLUNTEER"
        or str(caller.get("status", "")).upper() != "ACTIVE"
    ):
        raise AdminRequiredError("Active volunteer account required.")
    if not isinstance(payload, dict) or not payload:
        raise ValidationError("Request body must contain at least one availability field.")

    attempted_forbidden = [
        k for k in payload.keys() if str(k).strip().lower() in FORBIDDEN_FIELDS_LOWER
    ]
    if attempted_forbidden:
        raise ForbiddenFieldError(
            f"Cannot modify protected fields: {', '.join(sorted(attempted_forbidden))}"
        )

    unsupported = set(payload.keys()) - VOLUNTEER_AVAILABILITY_FIELDS
    if unsupported:
        raise ValidationError(
            f"Unsupported availability fields: {', '.join(sorted(unsupported))}"
        )
    return update_user_profile(user_id, payload, table=table)


def require_admin(user_id: str, table=None) -> dict:
    """Verify caller has an ACTIVE ADMIN profile in DynamoDB."""
    caller = get_user_by_id(user_id, table=table)
    if (
        not caller
        or str(caller.get("role", "")).upper() != "ADMIN"
        or str(caller.get("status", "")).upper() != "ACTIVE"
    ):
        raise AdminRequiredError("Administrator privileges required.")
    return caller


def list_ngos(admin_user_id: str, status_filter: str | None = None, table=None) -> list[dict]:
    """List NGO accounts for an authorized Admin, optionally filtered by status."""
    require_admin(admin_user_id, table=table)
    tbl = get_users_table(table)

    expr_names = {"#r": "role"}
    expr_values = {":ngo": "NGO"}
    filter_expr = "#r = :ngo"

    if status_filter:
        clean_status = status_filter.strip().upper()
        if clean_status not in {"PENDING_VERIFICATION", "ACTIVE", "REJECTED"}:
            raise ValidationError("Invalid NGO status filter.")
        expr_names["#s"] = "status"
        expr_values[":s"] = clean_status
        filter_expr = "#r = :ngo AND #s = :s"

    items = []
    scan_kwargs = {
        "FilterExpression": filter_expr,
        "ExpressionAttributeNames": expr_names,
        "ExpressionAttributeValues": expr_values,
    }
    while True:
        resp = tbl.scan(**scan_kwargs)
        items.extend(resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key

    priority = {"PENDING_VERIFICATION": 0, "REJECTED": 1, "ACTIVE": 2}
    items.sort(
        key=lambda x: (
            priority.get(x.get("status", ""), 9),
            x.get("createdAt", ""),
        )
    )
    return items


def review_ngo_application(
    *,
    admin_user_id: str,
    ngo_user_id: str,
    decision: str,
    reason: str = "",
    table=None,
) -> dict:
    """Approve (ACTIVE) or reject (REJECTED) an NGO account safely and idempotently."""
    require_admin(admin_user_id, table=table)

    target_status = decision.strip().upper()
    if target_status not in {"ACTIVE", "REJECTED"}:
        raise ValidationError("Decision must be ACTIVE or REJECTED.")

    clean_reason = (reason or "").strip()
    if target_status == "REJECTED":
        if not clean_reason:
            raise ValidationError("Rejection reason is required.")
        if len(clean_reason) > 500:
            raise ValidationError("Rejection reason exceeds 500 characters.")

    tbl = get_users_table(table)
    target = get_user_by_id(ngo_user_id, table=tbl)
    if not target:
        raise NotFoundError("NGO account not found.")
    if str(target.get("role", "")).upper() != "NGO":
        raise ValidationError("Target user is not an NGO account.")
    if str(target.get("status", "")).upper() == target_status:
        raise ConflictError(f"NGO account is already {target_status}.")

    now = _now_iso()
    history = list(target.get("verificationHistory") or [])
    history.append(
        {
            "action": "APPROVED" if target_status == "ACTIVE" else "REJECTED",
            "status": target_status,
            "reason": clean_reason if target_status == "REJECTED" else "",
            "reviewedBy": admin_user_id,
            "reviewedAt": now,
        }
    )

    try:
        resp = tbl.update_item(
            Key={"userId": ngo_user_id},
            UpdateExpression=(
                "SET #s = :newStatus, #ra = :now, #rb = :adminId, "
                "#ua = :now, #rr = :reason, #vh = :history"
            ),
            ExpressionAttributeNames={
                "#r": "role",
                "#s": "status",
                "#ra": "reviewedAt",
                "#rb": "reviewedBy",
                "#ua": "updatedAt",
                "#rr": "rejectionReason",
                "#vh": "verificationHistory",
            },
            ExpressionAttributeValues={
                ":ngo": "NGO",
                ":newStatus": target_status,
                ":now": now,
                ":adminId": admin_user_id,
                ":reason": clean_reason if target_status == "REJECTED" else "",
                ":history": history,
            },
            ConditionExpression="attribute_exists(userId) AND #r = :ngo AND #s <> :newStatus",
            ReturnValues="ALL_NEW",
        )
        return resp["Attributes"]
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise ConflictError("NGO status changed concurrently; please refresh.") from exc
        raise
