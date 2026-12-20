import base64
import json
import logging
import os
import uuid
from datetime import datetime, timezone

from services.users_repo import get_user_by_id, is_conditional_check_failed

logger = logging.getLogger(__name__)

DONATIONS_TABLE_NAME = os.environ.get(
    "DONATIONS_TABLE_NAME", "BlanketRun-Donations"
)
PHOTOS_BUCKET_NAME = os.environ.get("PHOTOS_BUCKET_NAME", "")
MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_PHOTO_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}

ALLOWED_CATEGORIES = {
    "Blankets",
    "Jackets",
    "Sweaters",
    "Winter Clothes",
    "Other",
}
ALLOWED_UNITS = {"pieces", "sets", "boxes", "bags"}
ALLOWED_CONDITIONS = {"New", "Gently Used", "Used - Good"}
ALLOWED_AVAILABILITY = {
    "Weekdays",
    "Weekends",
    "Evenings",
    "Flexible",
}
EDITABLE_FIELDS = {
    "category",
    "title",
    "description",
    "quantity",
    "unit",
    "condition",
    "pickupAddress",
    "city",
    "pickupAvailability",
    "photoKeys",
}


class DonorRequiredError(Exception):
    """Raised when caller is not an ACTIVE DONOR."""


class DonationNotFoundError(Exception):
    """Raised when a donation does not exist."""


class DonationForbiddenError(Exception):
    """Raised when caller does not own the donation."""


class DonationValidationError(Exception):
    """Raised on invalid donation input."""


class DonationConflictError(Exception):
    """Raised on invalid status transition or duplicate request."""


class StorageNotConfiguredError(Exception):
    """Raised when S3 photo storage bucket is not configured."""


def get_s3_client(s3_client=None):
    """Return an S3 client pinned to the regional virtual-hosted SigV4 endpoint."""
    if s3_client is not None:
        return s3_client
    import boto3
    from botocore.config import Config

    region = (
        os.environ.get("AWS_REGION")
        or os.environ.get("AWS_DEFAULT_REGION")
        or "ap-southeast-2"
    )
    return boto3.client(
        "s3",
        region_name=region,
        endpoint_url=f"https://s3.{region}.amazonaws.com",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "virtual"},
        ),
    )


def _verify_uploaded_photos(
    *,
    photo_keys: list[str],
    donor_id: str,
    s3_client=None,
) -> None:
    """Verify via S3 head_object that every referenced photo exists, is <= 5 MB, and has a valid image ContentType."""
    if not photo_keys:
        return

    for key in photo_keys:
        if not key.startswith(f"donations/{donor_id}/") or ".." in key:
            raise DonationForbiddenError("Photo key does not belong to this donor.")

    bucket = PHOTOS_BUCKET_NAME or os.environ.get("PHOTOS_BUCKET_NAME", "")
    if not bucket:
        raise StorageNotConfiguredError("Photo storage is not configured.")

    client = get_s3_client(s3_client)
    for key in photo_keys:
        try:
            head = client.head_object(Bucket=bucket, Key=key)
        except FileNotFoundError as exc:
            raise DonationValidationError(
                "Uploaded photo was not found in storage. Please upload again."
            ) from exc
        except Exception as exc:
            err_code = str(
                getattr(exc, "response", {}).get("Error", {}).get("Code", "")
            )
            if err_code in {"404", "NoSuchKey", "NotFound", "403", "AccessDenied"}:
                raise DonationValidationError(
                    "Uploaded photo was not found in storage or is inaccessible. Please upload again."
                ) from exc
            raise

        actual_size = head.get("ContentLength")
        if (
            isinstance(actual_size, bool)
            or not isinstance(actual_size, (int, float))
            or actual_size <= 0
            or actual_size > MAX_PHOTO_SIZE_BYTES
        ):
            raise DonationValidationError(
                "Uploaded photo actual size must be between 1 byte and 5 MB."
            )

        actual_type = str(head.get("ContentType", "")).split(";")[0].strip().lower()
        if actual_type not in ALLOWED_PHOTO_CONTENT_TYPES:
            raise DonationValidationError(
                "Uploaded photo must have content type image/jpeg, image/png, or image/webp."
            )


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_donations_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(DONATIONS_TABLE_NAME)


def require_active_donor(user_id: str, users_table=None) -> dict:
    """Verify caller has an ACTIVE DONOR profile in BlanketRun-Users."""
    caller = get_user_by_id(user_id, table=users_table)
    if (
        not caller
        or str(caller.get("role", "")).upper() != "DONOR"
        or str(caller.get("status", "")).upper() != "ACTIVE"
    ):
        raise DonorRequiredError("Active Donor account required.")
    return caller


def _validate_donation_fields(payload: dict, *, partial: bool = False) -> dict:
    if not isinstance(payload, dict) or not payload:
        raise DonationValidationError("Request body must be a non-empty JSON object.")

    cleaned = {}

    if not partial or "category" in payload:
        cat = str(payload.get("category", "")).strip()
        if cat not in ALLOWED_CATEGORIES:
            raise DonationValidationError(
                f"Category must be one of: {', '.join(sorted(ALLOWED_CATEGORIES))}."
            )
        cleaned["category"] = cat

    if not partial or "title" in payload:
        title = str(payload.get("title", "")).strip()
        if len(title) < 3 or len(title) > 120:
            raise DonationValidationError("Title must be between 3 and 120 characters.")
        cleaned["title"] = title

    if not partial or "description" in payload:
        desc = str(payload.get("description", "")).strip()
        if len(desc) > 600:
            raise DonationValidationError("Description cannot exceed 600 characters.")
        if not partial and not desc:
            raise DonationValidationError("Description is required.")
        if desc:
            cleaned["description"] = desc

    if not partial or "quantity" in payload:
        qty_raw = payload.get("quantity")
        if isinstance(qty_raw, bool) or not isinstance(qty_raw, (int, float)):
            raise DonationValidationError("Quantity must be a positive integer.")
        qty = int(qty_raw)
        if qty != qty_raw or qty < 1 or qty > 10000:
            raise DonationValidationError("Quantity must be between 1 and 10,000.")
        cleaned["quantity"] = qty

    if not partial or "unit" in payload:
        unit = str(payload.get("unit", "")).strip().lower()
        if unit not in ALLOWED_UNITS:
            raise DonationValidationError(
                f"Unit must be one of: {', '.join(sorted(ALLOWED_UNITS))}."
            )
        cleaned["unit"] = unit

    if not partial or "condition" in payload:
        cond = str(payload.get("condition", "")).strip()
        if cond not in ALLOWED_CONDITIONS:
            raise DonationValidationError(
                f"Condition must be one of: {', '.join(sorted(ALLOWED_CONDITIONS))}."
            )
        cleaned["condition"] = cond

    if not partial or "pickupAddress" in payload:
        addr = str(payload.get("pickupAddress", "")).strip()
        if len(addr) < 4 or len(addr) > 250:
            raise DonationValidationError("Pickup address must be 4 to 250 characters.")
        cleaned["pickupAddress"] = addr

    if not partial or "city" in payload:
        city = str(payload.get("city", "")).strip()
        if len(city) < 2 or len(city) > 80:
            raise DonationValidationError("City must be 2 to 80 characters.")
        cleaned["city"] = city

    if not partial or "pickupAvailability" in payload:
        avail = str(payload.get("pickupAvailability", "")).strip()
        if avail not in ALLOWED_AVAILABILITY:
            raise DonationValidationError(
                f"Pickup availability must be one of: {', '.join(sorted(ALLOWED_AVAILABILITY))}."
            )
        cleaned["pickupAvailability"] = avail

    if "photoKeys" in payload:
        keys = payload.get("photoKeys")
        if not isinstance(keys, list) or len(keys) > 4:
            raise DonationValidationError("Up to 4 photo keys are allowed.")
        valid_keys = []
        for k in keys:
            if not isinstance(k, str) or not k.startswith("donations/") or ".." in k:
                raise DonationValidationError("Invalid photo key format.")
            valid_keys.append(k.strip())
        cleaned["photoKeys"] = valid_keys

    if not cleaned:
        raise DonationValidationError("No valid fields provided for update.")

    return cleaned


def create_donation(
    *,
    donor_id: str,
    payload: dict,
    donations_table=None,
    users_table=None,
    s3_client=None,
) -> tuple[dict, bool]:
    """Create a new donation for an active donor; supports idempotent clientRequestId."""
    require_active_donor(donor_id, users_table=users_table)
    cleaned = _validate_donation_fields(payload, partial=False)

    # Validate photoKeys belong to this donor's S3 prefix and verify actual S3 objects
    photo_keys = cleaned.get("photoKeys", [])
    for key in photo_keys:
        if not key.startswith(f"donations/{donor_id}/"):
            raise DonationForbiddenError("Photo key does not belong to this donor.")
    _verify_uploaded_photos(
        photo_keys=photo_keys, donor_id=donor_id, s3_client=s3_client
    )

    client_req_id = payload.get("clientRequestId")
    if client_req_id is not None:
        if not isinstance(client_req_id, str) or not client_req_id.strip():
            raise DonationValidationError("Invalid clientRequestId.")
        donation_id = f"req-{client_req_id.strip()[:64]}"
    else:
        donation_id = str(uuid.uuid4())

    now = _now_iso()
    qty = cleaned["quantity"]
    item = {
        "donationId": donation_id,
        "donorId": donor_id,
        "category": cleaned["category"],
        "title": cleaned["title"],
        "description": cleaned["description"],
        "quantity": qty,
        "quantityAvailable": qty,
        "quantityAllocated": 0,
        "quantityDelivered": 0,
        "unit": cleaned["unit"],
        "condition": cleaned["condition"],
        "pickupAddress": cleaned["pickupAddress"],
        "city": cleaned["city"],
        "pickupAvailability": cleaned["pickupAvailability"],
        "photoKeys": cleaned.get("photoKeys", []),
        "status": "AVAILABLE",
        "createdAt": now,
        "updatedAt": now,
    }

    tbl = get_donations_table(donations_table)
    try:
        tbl.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(donationId)",
        )
        return item, True
    except Exception as exc:
        if is_conditional_check_failed(exc):
            existing = tbl.get_item(Key={"donationId": donation_id}).get("Item")
            if existing and existing.get("donorId") == donor_id:
                return existing, False
            raise DonationConflictError("Duplicate donation request.") from exc
        raise


def _encode_cursor(key: dict | None) -> str | None:
    if not key:
        return None
    raw = json.dumps(key).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii")


def _decode_cursor(token: str | None) -> dict | None:
    if not token:
        return None
    try:
        raw = base64.urlsafe_b64decode(token.encode("ascii")).decode("utf-8")
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except Exception as exc:
        raise DonationValidationError("Invalid pagination token.") from exc


def list_donor_donations(
    *,
    donor_id: str,
    limit: int = 20,
    next_token: str | None = None,
    donations_table=None,
    users_table=None,
) -> dict:
    """List paginated donations for the authenticated donor + aggregate stats."""
    require_active_donor(donor_id, users_table=users_table)
    safe_limit = max(1, min(50, int(limit)))
    exclusive_start = _decode_cursor(next_token)

    tbl = get_donations_table(donations_table)

    # Query via donorId-createdAt-index (descending newest first)
    query_kwargs = {
        "IndexName": "donorId-createdAt-index",
        "KeyConditionExpression": "#d = :donorId",
        "ExpressionAttributeNames": {"#d": "donorId"},
        "ExpressionAttributeValues": {":donorId": donor_id},
        "ScanIndexForward": False,
        "Limit": safe_limit,
    }
    if exclusive_start:
        query_kwargs["ExclusiveStartKey"] = exclusive_start

    resp = tbl.query(**query_kwargs)
    items = [
        {
            **row,
            "quantity": int(row.get("quantity", 0) or 0),
            "quantityAvailable": int(row.get("quantityAvailable", 0) or 0),
            "quantityAllocated": int(row.get("quantityAllocated", 0) or 0),
            "quantityDelivered": int(row.get("quantityDelivered", 0) or 0),
        }
        for row in resp.get("Items", [])
    ]
    out_token = _encode_cursor(resp.get("LastEvaluatedKey"))

    # Compute donor summary stats across their items
    stats_kwargs = {
        "IndexName": "donorId-createdAt-index",
        "KeyConditionExpression": "#d = :donorId",
        "ExpressionAttributeNames": {"#d": "donorId", "#s": "status"},
        "ExpressionAttributeValues": {":donorId": donor_id},
        "ProjectionExpression": "#s",
    }
    counts = {
        "total": 0,
        "available": 0,
        "allocated": 0,
        "completed": 0,
        "cancelled": 0,
    }
    while True:
        sresp = tbl.query(**stats_kwargs)
        for row in sresp.get("Items", []):
            counts["total"] += 1
            st = str(row.get("status", "")).upper()
            if st == "AVAILABLE":
                counts["available"] += 1
            elif st == "ALLOCATED":
                counts["allocated"] += 1
            elif st == "COMPLETED":
                counts["completed"] += 1
            elif st == "CANCELLED":
                counts["cancelled"] += 1
        lk = sresp.get("LastEvaluatedKey")
        if not lk:
            break
        stats_kwargs["ExclusiveStartKey"] = lk

    return {
        "donations": items,
        "nextToken": out_token,
        "stats": counts,
    }


def get_donor_donation(
    *,
    donor_id: str,
    donation_id: str,
    donations_table=None,
    users_table=None,
) -> dict:
    """Fetch a single donation owned by the authenticated donor."""
    require_active_donor(donor_id, users_table=users_table)
    tbl = get_donations_table(donations_table)
    item = tbl.get_item(Key={"donationId": donation_id}).get("Item")
    if not item:
        raise DonationNotFoundError("Donation not found.")
    if item.get("donorId") != donor_id:
        raise DonationForbiddenError("You do not have permission to view this donation.")
    item = dict(item)
    item.setdefault("quantityDelivered", 0)
    return item


def update_donor_donation(
    *,
    donor_id: str,
    donation_id: str,
    payload: dict,
    donations_table=None,
    users_table=None,
    s3_client=None,
) -> dict:
    """Update permitted fields on an AVAILABLE donation owned by the donor."""
    existing = get_donor_donation(
        donor_id=donor_id,
        donation_id=donation_id,
        donations_table=donations_table,
        users_table=users_table,
    )
    if existing.get("status") != "AVAILABLE":
        raise DonationConflictError(
            f"Cannot edit donation while status is {existing.get('status')}."
        )

    unknown = set(payload.keys()) - EDITABLE_FIELDS
    if unknown:
        raise DonationValidationError(
            f"Unsupported or protected fields: {', '.join(sorted(unknown))}"
        )

    cleaned = _validate_donation_fields(payload, partial=True)
    for key in cleaned.get("photoKeys", []):
        if not key.startswith(f"donations/{donor_id}/"):
            raise DonationForbiddenError("Photo key does not belong to this donor.")
    if "photoKeys" in cleaned:
        _verify_uploaded_photos(
            photo_keys=cleaned["photoKeys"],
            donor_id=donor_id,
            s3_client=s3_client,
        )

    if "quantity" in cleaned:
        allocated = int(existing.get("quantityAllocated", 0))
        if cleaned["quantity"] < allocated:
            raise DonationValidationError(
                "Quantity cannot be less than already allocated quantity."
            )
        cleaned["quantityAvailable"] = cleaned["quantity"] - allocated

    cleaned["updatedAt"] = _now_iso()

    expr_names = {"#d": "donorId", "#s": "status"}
    expr_values = {":donorId": donor_id, ":avail": "AVAILABLE"}
    set_clauses = []
    for idx, (k, v) in enumerate(cleaned.items()):
        nt = f"#f{idx}"
        vt = f":v{idx}"
        expr_names[nt] = k
        expr_values[vt] = v
        set_clauses.append(f"{nt} = {vt}")

    tbl = get_donations_table(donations_table)
    try:
        resp = tbl.update_item(
            Key={"donationId": donation_id},
            UpdateExpression="SET " + ", ".join(set_clauses),
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_values,
            ConditionExpression="attribute_exists(donationId) AND #d = :donorId AND #s = :avail",
            ReturnValues="ALL_NEW",
        )
        return resp["Attributes"]
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise DonationConflictError("Donation status changed concurrently.") from exc
        raise


def cancel_donor_donation(
    *,
    donor_id: str,
    donation_id: str,
    donations_table=None,
    users_table=None,
) -> dict:
    """Cancel an AVAILABLE donation owned by the authenticated donor."""
    existing = get_donor_donation(
        donor_id=donor_id,
        donation_id=donation_id,
        donations_table=donations_table,
        users_table=users_table,
    )
    if existing.get("status") != "AVAILABLE":
        raise DonationConflictError(
            f"Cannot cancel donation while status is {existing.get('status')}."
        )
    if int(existing.get("quantityAllocated", 0)) > 0:
        raise DonationConflictError(
            "Cannot cancel donation while active NGO allocations are in progress; cancel individual pickups first."
        )

    now = _now_iso()
    tbl = get_donations_table(donations_table)
    try:
        resp = tbl.update_item(
            Key={"donationId": donation_id},
            UpdateExpression="SET #s = :cancelled, #qa = :zero, #ua = :now",
            ExpressionAttributeNames={
                "#d": "donorId",
                "#s": "status",
                "#qa": "quantityAvailable",
                "#ql": "quantityAllocated",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":donorId": donor_id,
                ":avail": "AVAILABLE",
                ":cancelled": "CANCELLED",
                ":zero": 0,
                ":now": now,
            },
            ConditionExpression="attribute_exists(donationId) AND #d = :donorId AND #s = :avail AND #ql = :zero",
            ReturnValues="ALL_NEW",
        )
        return resp["Attributes"]
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise DonationConflictError("Donation cannot be cancelled in its current state.") from exc
        raise
