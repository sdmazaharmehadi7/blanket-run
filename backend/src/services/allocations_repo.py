import hashlib
import hmac
import logging
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from matching.matching_filters import haversine_km, parse_coordinates
from matching.matching_service import evaluate_candidate, rank_matches_for_ngo
from services.donations_repo import (
    PHOTOS_BUCKET_NAME,
    get_donations_table,
    get_s3_client,
)
from services.notifications_repo import create_notification
from services.requirements_repo import REQUIREMENTS_TABLE_NAME, get_requirements_table
from services.users_repo import get_user_by_id, is_conditional_check_failed

logger = logging.getLogger(__name__)

ALLOCATIONS_TABLE_NAME = os.environ.get(
    "ALLOCATIONS_TABLE_NAME", "BlanketRun-Allocations"
)
DONATIONS_TABLE_NAME = os.environ.get(
    "DONATIONS_TABLE_NAME", "BlanketRun-Donations"
)
USERS_TABLE_NAME = os.environ.get("USERS_TABLE_NAME", "BlanketRun-Users")
MAX_VOLUNTEER_CONCURRENT_TASKS = 3

OTP_TTL_SECONDS = 5 * 60
OTP_MAX_ATTEMPTS = 5

ACTIVE_ASSIGNED_STATUSES = {
    "VOLUNTEER_ASSIGNED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "DELAYED",
    "ARRIVING",
    "VOLUNTEER_ARRIVED",
    "OTP_VERIFIED",
    "COLLECTED",
    "IN_TRANSIT",
    "DELIVERED",
    "COMPLETED",
}
CLAIMABLE_ALLOCATION_STATUSES = {
    "ACCEPTED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "DELAYED",
}
RELEASABLE_ASSIGNMENT_STATUSES = {
    "VOLUNTEER_ASSIGNED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "DELAYED",
    "ARRIVING",
    "VOLUNTEER_ARRIVED",
}
CANCELLABLE_ALLOCATION_STATUSES = {
    "REQUESTED",
    "ACCEPTED",
    "VOLUNTEER_ASSIGNED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "DELAYED",
    "ARRIVING",
    "VOLUNTEER_ARRIVED",
}
SCHEDULABLE_STATUSES = {
    "ACCEPTED",
    "VOLUNTEER_ASSIGNED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "DELAYED",
}
OTP_ELIGIBLE_STATUSES = {
    "VOLUNTEER_ASSIGNED",
    "PICKUP_SCHEDULED",
    "SCHEDULE_CONFIRMED",
    "ARRIVING",
    "VOLUNTEER_ARRIVED",
    "DELAYED",
}


class AllocationForbiddenError(Exception):
    """Raised when caller lacks permission for an allocation operation."""


class AllocationNotFoundError(Exception):
    """Raised when the target donation or allocation cannot be found."""


class AllocationValidationError(Exception):
    """Raised on malformed input, invalid OTP, or unmet validation rules."""


class AllocationConflictError(Exception):
    """Raised on invalid status transition, insufficient quantity, or race conflict."""

    def __init__(self, message: str, code: str = "CONFLICT"):
        super().__init__(message)
        self.code = code


class AllocationServiceUnavailableError(Exception):
    """Raised when a required secondary index is temporarily initializing or backfilling."""

    def __init__(
        self,
        message: str = "Pickup index is temporarily initializing during deployment. Please retry shortly.",
        code: str = "INDEX_NOT_READY",
        retry_after_seconds: int = 5,
    ):
        super().__init__(message)
        self.code = code
        self.retry_after_seconds = retry_after_seconds


def _is_index_not_ready_error(exc: Exception) -> bool:
    """Distinguish DynamoDB GSI CREATING/backfilling errors from auth/internal DB failures."""
    resp = getattr(exc, "response", None)
    if not isinstance(resp, dict):
        return False
    err = resp.get("Error") or {}
    code = str(err.get("Code") or "").strip()
    msg = str(err.get("Message") or "").lower()
    if code in {"ResourceNotFoundException", "ResourceInUseException"}:
        return True
    if code == "ValidationException":
        return any(
            token in msg
            for token in (
                "backfill",
                "does not have the specified index",
                "specified index",
                "index is not active",
                "creating",
            )
        )
    return False


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_dt().isoformat()


def get_allocations_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(ALLOCATIONS_TABLE_NAME)


def get_ddb_client(ddb_client=None):
    if ddb_client is not None:
        return ddb_client
    import boto3

    return boto3.client("dynamodb")


def _is_tx_conflict(exc: Exception) -> bool:
    if is_conditional_check_failed(exc):
        return True
    resp = getattr(exc, "response", None)
    return (
        isinstance(resp, dict)
        and resp.get("Error", {}).get("Code") == "TransactionCanceledException"
    )


def _serialize_ddb_map(mapping: dict) -> dict:
    from boto3.dynamodb.types import TypeSerializer

    ser = TypeSerializer()
    return {k: ser.serialize(v) for k, v in mapping.items()}


def _transact_write(
    items: list[dict],
    *,
    ddb_client=None,
) -> None:
    """Execute DynamoDB TransactWriteItems using low-level client or local mock."""
    client = get_ddb_client(ddb_client)
    # Local/test clients can handle Python-native payloads directly via attribute flag.
    if getattr(client, "uses_python_types", False):
        client.transact_write_items(TransactItems=items)
        return

    wire_items = []
    for entry in items:
        wire_entry = {}
        for op_name, spec in entry.items():
            converted = {
                "TableName": spec["TableName"],
                "Key": _serialize_ddb_map(spec["Key"]),
            } if "Key" in spec else {
                "TableName": spec["TableName"],
                "Item": _serialize_ddb_map(spec["Item"]),
            }
            if "ConditionExpression" in spec:
                converted["ConditionExpression"] = spec["ConditionExpression"]
            if "UpdateExpression" in spec:
                converted["UpdateExpression"] = spec["UpdateExpression"]
            if "ExpressionAttributeNames" in spec:
                converted["ExpressionAttributeNames"] = spec["ExpressionAttributeNames"]
            if "ExpressionAttributeValues" in spec:
                converted["ExpressionAttributeValues"] = _serialize_ddb_map(
                    spec["ExpressionAttributeValues"]
                )
            wire_entry[op_name] = converted
        wire_items.append(wire_entry)

    client.transact_write_items(TransactItems=wire_items)


def _require_role(user_id: str, expected_role: str, users_table=None) -> dict:
    caller = get_user_by_id(user_id, table=users_table)
    if (
        not caller
        or str(caller.get("role", "")).upper() != expected_role.upper()
        or str(caller.get("status", "")).upper() != "ACTIVE"
    ):
        raise AllocationForbiddenError(f"Active {expected_role} account required.")
    return caller


def _timeline_event(
    *,
    step: int,
    event_type: str,
    title: str,
    details: str,
    actor_role: str,
    actor_id: str,
    actor_name: str,
    timestamp: str | None = None,
) -> dict:
    return {
        "step": step,
        "eventType": event_type,
        "title": title,
        "details": details,
        "actorRole": actor_role,
        "actorId": actor_id,
        "actorName": actor_name,
        "timestamp": timestamp or _now_iso(),
    }


def _hash_otp(otp: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", otp.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()


def _otp_seal_key(salt: str) -> bytes:
    """Derive a per-OTP sealing key without persisting plaintext OTPs in DynamoDB."""
    base_secret = os.environ.get("OTP_SEAL_SECRET") or (
        f"{ALLOCATIONS_TABLE_NAME}:{USERS_TABLE_NAME}:blanket-run-otp-seal-v1"
    )
    return hmac.new(base_secret.encode("utf-8"), salt.encode("utf-8"), hashlib.sha256).digest()


def _seal_otp_for_donor(otp: str, allocation_id: str, salt: str) -> str:
    """Encrypt and MAC-authenticate OTP bytes for donor-only dashboard disclosure."""
    key = _otp_seal_key(salt)
    iv = secrets.token_bytes(8)
    mask = hashlib.sha256(key + iv + allocation_id.encode("utf-8")).digest()[: len(otp)]
    ct = bytes(a ^ b for a, b in zip(otp.encode("utf-8"), mask))
    mac = hmac.new(key, b"v1|" + iv + allocation_id.encode("utf-8") + ct, hashlib.sha256).hexdigest()[:32]
    return f"v1:{iv.hex()}:{ct.hex()}:{mac}"


def _unseal_otp_for_donor(sealed: str, allocation_id: str, salt: str) -> str | None:
    """Verify MAC and decrypt donor-only OTP; returns None if missing/tampered."""
    if not sealed or not salt or not isinstance(sealed, str):
        return None
    parts = sealed.split(":")
    if len(parts) != 4 or parts[0] != "v1":
        return None
    try:
        iv = bytes.fromhex(parts[1])
        ct = bytes.fromhex(parts[2])
        mac = parts[3]
    except ValueError:
        return None
    key = _otp_seal_key(salt)
    expected_mac = hmac.new(
        key, b"v1|" + iv + allocation_id.encode("utf-8") + ct, hashlib.sha256
    ).hexdigest()[:32]
    if not hmac.compare_digest(mac, expected_mac):
        return None
    mask = hashlib.sha256(key + iv + allocation_id.encode("utf-8")).digest()[: len(ct)]
    try:
        plain = bytes(a ^ b for a, b in zip(ct, mask)).decode("utf-8")
    except UnicodeDecodeError:
        return None
    return plain if re.fullmatch(r"\d{6}", plain) else None


def _dispatch_otp_external_if_configured(
    *,
    donor: dict,
    otp: str,
    allocation: dict,
    expires_at: str,
) -> None:
    """Optionally notify Donor via SNS/SES if explicitly configured, never logging plaintext OTP."""
    topic_arn = os.environ.get("OTP_SNS_TOPIC_ARN", "").strip()
    ses_from = os.environ.get("OTP_SES_FROM_EMAIL", "").strip()
    donor_email = str(donor.get("email") or "").strip()
    title = str(allocation.get("donationTitle") or "your donation")

    if topic_arn:
        try:
            import boto3

            sns = boto3.client("sns")
            sns.publish(
                TopicArn=topic_arn,
                Subject="Blanket Run Pickup Verification OTP",
                Message=(
                    f"Your single-use pickup OTP for \"{title}\" is {otp}. "
                    f"Valid for 5 minutes (until {expires_at})."
                ),
            )
        except Exception:
            logger.warning("Optional SNS OTP notification dispatch skipped/failed.")

    if ses_from and donor_email:
        try:
            import boto3

            ses = boto3.client("ses")
            ses.send_email(
                Source=ses_from,
                Destination={"ToAddresses": [donor_email]},
                Message={
                    "Subject": {"Data": "Blanket Run Pickup Verification OTP"},
                    "Body": {
                        "Text": {
                            "Data": (
                                f"Your single-use pickup OTP for \"{title}\" is {otp}. "
                                f"Share this code in person only with the arriving volunteer. "
                                f"Valid for 5 minutes."
                            )
                        }
                    },
                },
            )
        except Exception:
            logger.warning("Optional SES OTP notification dispatch skipped/failed.")


def _sanitize_allocation(alloc: dict, *, viewer_id: str) -> dict:
    """Strip OTP secrets and redact private pickupAddress from unauthorized viewers."""
    out = {
        k: v
        for k, v in alloc.items()
        if k not in {"otpHash", "otpSalt", "otpSealed"}
    }
    status = str(out.get("status", ""))
    is_donor = viewer_id == out.get("donorId")
    is_assigned_ngo = viewer_id == out.get("ngoId") and status not in {
        "REQUESTED",
        "REJECTED",
        "CANCELLED",
    }
    is_assigned_volunteer = (
        viewer_id == out.get("volunteerId") and status in ACTIVE_ASSIGNED_STATUSES
    )
    if not (is_donor or is_assigned_ngo or is_assigned_volunteer):
        out["pickupAddress"] = ""
        out["donorPhone"] = ""

    issued = bool(alloc.get("otpHash"))
    used = bool(alloc.get("otpUsed", False))
    expires_at = str(alloc.get("otpExpiresAt", "") or "")
    attempts = int(alloc.get("otpAttempts", 0))
    max_attempts = int(alloc.get("otpMaxAttempts", OTP_MAX_ATTEMPTS))
    verified = status in {"OTP_VERIFIED", "COLLECTED", "IN_TRANSIT", "DELIVERED", "COMPLETED"} or bool(
        alloc.get("otpVerifiedAt")
    )
    expired = False
    if issued and not used and expires_at:
        try:
            expired = _now_dt() > datetime.fromisoformat(expires_at)
        except ValueError:
            expired = True

    otp_state = {
        "requested": bool(alloc.get("otpRequestedAt") or issued),
        "requestedAt": alloc.get("otpRequestedAt", ""),
        "requestedBy": alloc.get("otpRequestedBy", ""),
        "issued": issued,
        "issuedAt": alloc.get("otpIssuedAt", ""),
        "expiresAt": expires_at,
        "expired": expired,
        "attempts": attempts,
        "maxAttempts": max_attempts,
        "used": used,
        "verified": verified,
        "verifiedAt": alloc.get("otpVerifiedAt", ""),
    }
    if (
        is_donor
        and issued
        and not used
        and not expired
        and attempts < max_attempts
        and alloc.get("otpSealed")
    ):
        unsealed = _unseal_otp_for_donor(
            alloc.get("otpSealed", ""),
            str(alloc.get("allocationId", "")),
            str(alloc.get("otpSalt", "")),
        )
        if unsealed:
            otp_state["donorOtp"] = unsealed

    out.setdefault("requestedQty", int(out.get("allocatedQty", 0) or 0))
    out["allocatedQty"] = int(out.get("allocatedQty", 0) or 0)
    out["collectedQty"] = int(
        out.get(
            "collectedQty",
            out["allocatedQty"]
            if status in {"COLLECTED", "IN_TRANSIT", "DELIVERED", "COMPLETED"}
            else 0,
        )
        or 0
    )
    out["deliveredQty"] = int(
        out.get("deliveredQty", out["allocatedQty"] if status == "COMPLETED" else 0)
        or 0
    )
    if out.get("originalDonationQty") is not None:
        out["originalDonationQty"] = int(out["originalDonationQty"])

    out["otpState"] = otp_state
    return out


def _attach_photo_urls_list(donations_list: list[dict], s3_client=None) -> None:
    bucket = PHOTOS_BUCKET_NAME or os.environ.get("PHOTOS_BUCKET_NAME", "")
    if not bucket or not any(d.get("photoKeys") for d in donations_list):
        return
    client = get_s3_client(s3_client)
    for d in donations_list:
        keys = d.get("photoKeys") or []
        d["photoUrls"] = [
            client.generate_presigned_url(
                "get_object",
                Params={"Bucket": bucket, "Key": k},
                ExpiresIn=300,
            )
            for k in keys
        ]


def _get_donation_or_404(donation_id: str, donations_table=None) -> dict:
    tbl = get_donations_table(donations_table)
    item = tbl.get_item(Key={"donationId": donation_id}).get("Item")
    if not item:
        raise AllocationNotFoundError("Donation not found.")
    return item


def _get_allocation_or_404(allocation_id: str, allocations_table=None) -> dict:
    tbl = get_allocations_table(allocations_table)
    item = tbl.get_item(Key={"allocationId": allocation_id}).get("Item")
    if not item:
        raise AllocationNotFoundError("Donation request / allocation not found.")
    return item


def _notify_safe(
    *,
    recipient_id: str,
    event_type: str,
    title: str,
    message: str,
    donation_id: str,
    allocation_id: str,
    notification_id: str | None = None,
    notifications_table=None,
) -> None:
    if not recipient_id:
        return
    try:
        create_notification(
            recipient_id=recipient_id,
            event_type=event_type,
            title=title,
            message=message,
            donation_id=donation_id,
            allocation_id=allocation_id,
            notification_id=notification_id,
            notifications_table=notifications_table,
        )
    except Exception:
        logger.exception("Failed to persist notification for %s", recipient_id)


def _query_available_candidates(
    *,
    donations_table=None,
    ngo_city: str = "",
    limit: int = 80,
) -> list[dict]:
    """Fetch AVAILABLE donation candidates via GSIs without scanning the full table."""
    tbl = get_donations_table(donations_table)
    by_id: dict[str, dict] = {}

    if ngo_city.strip():
        try:
            city_resp = tbl.query(
                IndexName="city-status-index",
                KeyConditionExpression="#c = :city AND #s = :avail",
                ExpressionAttributeNames={"#c": "city", "#s": "status"},
                ExpressionAttributeValues={":city": ngo_city.strip(), ":avail": "AVAILABLE"},
                Limit=limit,
            )
            for row in city_resp.get("Items", []):
                by_id[row["donationId"]] = row
        except Exception:
            pass

    try:
        st_resp = tbl.query(
            IndexName="status-createdAt-index",
            KeyConditionExpression="#s = :avail",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":avail": "AVAILABLE"},
            ScanIndexForward=False,
            Limit=limit,
        )
        for row in st_resp.get("Items", []):
            by_id.setdefault(row["donationId"], row)
    except Exception:
        resp = tbl.scan()
        for row in resp.get("Items", []):
            if str(row.get("status", "")).upper() == "AVAILABLE":
                by_id.setdefault(row["donationId"], row)

    return list(by_id.values())


def discover_available_donations(
    *,
    ngo_id: str,
    city: str = "",
    category: str = "",
    limit: int = 20,
    donations_table=None,
    users_table=None,
    s3_client=None,
) -> list[dict]:
    """Allow an ACTIVE NGO to discover AVAILABLE donations without exposing private pickupAddress."""
    _require_role(ngo_id, "NGO", users_table=users_table)
    candidates = _query_available_candidates(
        donations_table=donations_table,
        ngo_city=city,
        limit=max(40, min(120, int(limit) * 3)),
    )

    items = []
    for row in candidates:
        if str(row.get("status", "")).upper() != "AVAILABLE":
            continue
        if int(row.get("quantityAvailable", 0)) <= 0:
            continue
        if city and city.strip().lower() not in str(row.get("city", "")).lower():
            continue
        if category and str(row.get("category", "")).lower() != category.strip().lower():
            continue
        sanitized = {
            "donationId": row["donationId"],
            "category": row.get("category", ""),
            "title": row.get("title", ""),
            "description": row.get("description", ""),
            "quantity": int(row.get("quantity", 0)),
            "quantityAvailable": int(row.get("quantityAvailable", 0)),
            "quantityAllocated": int(row.get("quantityAllocated", 0)),
            "quantityDelivered": int(row.get("quantityDelivered", 0) or 0),
            "unit": row.get("unit", "pieces"),
            "condition": row.get("condition", ""),
            "city": row.get("city", ""),
            "pickupAvailability": row.get("pickupAvailability", ""),
            "photoKeys": row.get("photoKeys", []),
            "status": row.get("status", "AVAILABLE"),
            "createdAt": row.get("createdAt", ""),
        }
        items.append(sanitized)

    items.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    items = items[: max(1, min(50, int(limit)))]
    _attach_photo_urls_list(items, s3_client=s3_client)
    return items


def get_ngo_matches(
    *,
    ngo_id: str,
    filters: dict | None = None,
    sort_by: str = "best_match",
    limit: int = 20,
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    s3_client=None,
) -> dict:
    """Return deterministic, explainable donation matches ranked for an ACTIVE NGO."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    rtbl = get_requirements_table(requirements_table)
    reqs = rtbl.query(
        IndexName="ngoId-createdAt-index",
        KeyConditionExpression="#n = :ngoId",
        ExpressionAttributeNames={"#n": "ngoId"},
        ExpressionAttributeValues={":ngoId": ngo_id},
        ScanIndexForward=False,
    ).get("Items", [])

    atbl = get_allocations_table(allocations_table)
    existing_allocs = atbl.query(
        IndexName="ngoId-createdAt-index",
        KeyConditionExpression="#n = :uid",
        ExpressionAttributeNames={"#n": "ngoId"},
        ExpressionAttributeValues={":uid": ngo_id},
    ).get("Items", [])
    excluded_ids = {
        a.get("donationId")
        for a in existing_allocs
        if a.get("status") not in {"REJECTED", "CANCELLED", "COMPLETED"}
    }

    candidates = _query_available_candidates(
        donations_table=donations_table,
        ngo_city=str(ngo.get("city") or ""),
        limit=100,
    )
    _attach_photo_urls_list(candidates, s3_client=s3_client)

    matches = rank_matches_for_ngo(
        ngo=ngo,
        requirements=reqs,
        donations=candidates,
        excluded_donation_ids=excluded_ids,
        filters=filters,
        sort_by=sort_by,
        limit=limit,
    )
    return {
        "matches": matches,
        "activeRequirementsCount": sum(
            1
            for r in reqs
            if r.get("status") == "ACTIVE" and int(r.get("remainingQuantity", 0)) > 0
        ),
    }


def get_ngo_match_for_donation(
    *,
    ngo_id: str,
    donation_id: str,
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    s3_client=None,
) -> dict:
    """Evaluate match explanation for a single donation on behalf of an ACTIVE NGO."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    donation = _get_donation_or_404(donation_id, donations_table=donations_table)
    _attach_photo_urls_list([donation], s3_client=s3_client)

    rtbl = get_requirements_table(requirements_table)
    reqs = [
        r
        for r in rtbl.query(
            IndexName="ngoId-createdAt-index",
            KeyConditionExpression="#n = :ngoId",
            ExpressionAttributeNames={"#n": "ngoId"},
            ExpressionAttributeValues={":ngoId": ngo_id},
        ).get("Items", [])
        if r.get("status") == "ACTIVE" and int(r.get("remainingQuantity", 0)) > 0
    ]

    best = None
    for req in reqs or [None]:
        cand = evaluate_candidate(ngo=ngo, requirement=req, donation=donation)
        if cand and (best is None or cand["matchScore"] > best["matchScore"]):
            best = cand
    if not best:
        raise AllocationConflictError("Donation does not satisfy hard eligibility criteria.")
    return {"match": best}


def accept_donation_as_ngo(
    *,
    ngo_id: str,
    donation_id: str,
    payload: dict,
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> tuple[dict, bool]:
    """ACTIVE NGO directly accepts full or partial donation quantity atomically (no donor approval)."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    donation = _get_donation_or_404(donation_id, donations_table=donations_table)

    qty_raw = payload.get("requestedQuantity")
    if isinstance(qty_raw, bool) or not isinstance(qty_raw, (int, float)) or int(qty_raw) != qty_raw:
        raise AllocationValidationError("requestedQuantity must be a positive integer.")
    requested_qty = int(qty_raw)
    if requested_qty < 1:
        raise AllocationValidationError("requestedQuantity must be at least 1.")

    message = str(payload.get("message") or "Accepted for shelter relief distribution.").strip()
    if len(message) < 3 or len(message) > 500:
        raise AllocationValidationError("Acceptance note must be between 3 and 500 characters.")

    requirement_id = str(payload.get("requirementId") or "").strip()
    client_req_id = payload.get("clientRequestId")
    if client_req_id is not None:
        if not isinstance(client_req_id, str) or not client_req_id.strip():
            raise AllocationValidationError("Invalid clientRequestId.")
        safe_cid = re.sub(r"[^a-zA-Z0-9_-]", "", client_req_id.strip())[:48]
        allocation_id = f"alloc-{ngo_id[:12]}-{safe_cid}"
        existing_idemp = get_allocations_table(allocations_table).get_item(
            Key={"allocationId": allocation_id}
        ).get("Item")
        if existing_idemp:
            if existing_idemp.get("ngoId") != ngo_id:
                raise AllocationConflictError("Duplicate allocation key.")
            return _sanitize_allocation(existing_idemp, viewer_id=ngo_id), False
    else:
        allocation_id = str(uuid.uuid4())

    avail_qty = int(donation.get("quantityAvailable", 0))
    if donation.get("status") != "AVAILABLE" or avail_qty <= 0:
        raise AllocationConflictError("This donation is no longer available.")
    if requested_qty > avail_qty:
        raise AllocationConflictError(
            f"Requested quantity ({requested_qty}) exceeds available quantity ({avail_qty})."
        )

    req_item = None
    if requirement_id:
        rtbl = get_requirements_table(requirements_table)
        req_item = rtbl.get_item(Key={"requirementId": requirement_id}).get("Item")
        if not req_item:
            raise AllocationNotFoundError("Linked NGO requirement not found.")
        if req_item.get("ngoId") != ngo_id:
            raise AllocationForbiddenError("You do not own the linked requirement.")
        rem_need = int(req_item.get("remainingQuantity", 0) or 0)
        committed_qty = int(req_item.get("committedQuantity", 0) or 0)
        open_need = max(0, rem_need - committed_qty)
        if req_item.get("status") != "ACTIVE" or rem_need < requested_qty or open_need < requested_qty:
            raise AllocationConflictError(
                "Linked requirement is not active or has fewer open remaining units needed."
            )

    donor = get_user_by_id(donation["donorId"], table=users_table) or {}
    now = _now_iso()
    ngo_name = ngo.get("fullName") or ngo.get("organizationName") or "Verified NGO"
    event = _timeline_event(
        step=2,
        event_type="NGO_ACCEPTED",
        title="NGO accepted donation",
        details=f"{ngo_name} accepted {requested_qty} {donation.get('unit', 'pieces')}: \"{message}\"",
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )

    item = {
        "allocationId": allocation_id,
        "donationId": donation_id,
        "requirementId": requirement_id,
        "donationTitle": donation.get("title", ""),
        "donationCategory": donation.get("category", ""),
        "donationUnit": donation.get("unit", "pieces"),
        "donorId": donation["donorId"],
        "donorName": donor.get("fullName", "Donor"),
        "donorPhone": donor.get("phone", ""),
        "pickupAddress": donation.get("pickupAddress", ""),
        "city": donation.get("city", ""),
        "pickupAvailability": donation.get("pickupAvailability", ""),
        "ngoId": ngo_id,
        "ngoName": ngo_name,
        "ngoContactPerson": ngo.get("contactPerson", ""),
        "ngoOrgRegId": ngo.get("orgRegId", ""),
        "ngoCity": ngo.get("city", ""),
        "ngoAddress": ngo.get("address", ""),
        "ngoPhone": ngo.get("phone", ""),
        "originalDonationQty": int(donation.get("quantity", avail_qty) or avail_qty),
        "requestedQty": requested_qty,
        "allocatedQty": requested_qty,
        "collectedQty": 0,
        "deliveredQty": 0,
        "requirementFulfilledRecorded": False,
        "message": message,
        "rejectionReason": "",
        "status": "ACCEPTED",
        "volunteerName": "",
        "volunteerPhone": "",
        "volunteerVehicle": "",
        "assignmentStatus": "UNASSIGNED",
        "assignmentVersion": 0,
        "pickupDate": "",
        "pickupTimeWindow": "",
        "pickupInstructions": "",
        "scheduleStatus": "NOT_SCHEDULED",
        "scheduleConfirmedByDonor": False,
        "delayReason": "",
        "cancelReason": "",
        "otpHash": "",
        "otpSalt": "",
        "otpIssuedAt": "",
        "otpExpiresAt": "",
        "otpAttempts": 0,
        "otpMaxAttempts": OTP_MAX_ATTEMPTS,
        "otpUsed": False,
        "arrivedAt": "",
        "otpVerifiedAt": "",
        "donorHandoverConfirmedAt": "",
        "collectedAt": "",
        "deliveredAt": "",
        "completedAt": "",
        "timeline": [event],
        "createdAt": now,
        "updatedAt": now,
    }

    new_avail = avail_qty - requested_qty
    new_alloc = int(donation.get("quantityAllocated", 0)) + requested_qty
    new_donation_status = "ALLOCATED" if new_avail == 0 else "AVAILABLE"

    tx_items = [
        {
            "Update": {
                "TableName": DONATIONS_TABLE_NAME,
                "Key": {"donationId": donation_id},
                "UpdateExpression": (
                    "SET #qa = :newAvail, #ql = :newAlloc, #s = :newDonStatus, #ua = :now"
                ),
                "ExpressionAttributeNames": {
                    "#qa": "quantityAvailable",
                    "#ql": "quantityAllocated",
                    "#s": "status",
                    "#ua": "updatedAt",
                },
                "ExpressionAttributeValues": {
                    ":availStatus": "AVAILABLE",
                    ":reqQty": requested_qty,
                    ":newAvail": new_avail,
                    ":newAlloc": new_alloc,
                    ":newDonStatus": new_donation_status,
                    ":now": now,
                },
                "ConditionExpression": (
                    "attribute_exists(donationId) AND #s = :availStatus AND #qa >= :reqQty"
                ),
            }
        },
        {
            "Put": {
                "TableName": ALLOCATIONS_TABLE_NAME,
                "Item": item,
                "ConditionExpression": "attribute_not_exists(allocationId)",
            }
        },
    ]

    if req_item:
        cur_committed = int(req_item.get("committedQuantity", 0) or 0)
        new_committed = cur_committed + requested_qty
        tx_items.append(
            {
                "Update": {
                    "TableName": REQUIREMENTS_TABLE_NAME,
                    "Key": {"requirementId": requirement_id},
                    "UpdateExpression": "SET #cm = :newCommitted, #ua = :now",
                    "ExpressionAttributeNames": {
                        "#n": "ngoId",
                        "#s": "status",
                        "#rem": "remainingQuantity",
                        "#cm": "committedQuantity",
                        "#ua": "updatedAt",
                    },
                    "ExpressionAttributeValues": {
                        ":ngoId": ngo_id,
                        ":active": "ACTIVE",
                        ":reqQty": requested_qty,
                        ":curCommitted": cur_committed,
                        ":newCommitted": new_committed,
                        ":now": now,
                    },
                    "ConditionExpression": (
                        "attribute_exists(requirementId) AND #n = :ngoId "
                        "AND #s = :active AND #rem >= :reqQty "
                        "AND (attribute_not_exists(#cm) OR #cm = :curCommitted)"
                    ),
                }
            }
        )

    try:
        _transact_write(tx_items, ddb_client=ddb_client)
    except Exception as exc:
        if _is_tx_conflict(exc):
            if client_req_id:
                existing = get_allocations_table(allocations_table).get_item(
                    Key={"allocationId": allocation_id}
                ).get("Item")
                if existing and existing.get("ngoId") == ngo_id:
                    return _sanitize_allocation(existing, viewer_id=ngo_id), False
            raise AllocationConflictError(
                "Allocation failed due to concurrent acceptance or insufficient remaining quantity."
            ) from exc
        raise

    _notify_safe(
        recipient_id=donation["donorId"],
        event_type="NGO_ACCEPTED",
        title="NGO accepted your donation",
        message=f"{ngo_name} accepted {requested_qty} {donation.get('unit', 'pieces')} from \"{donation.get('title', '')}\".",
        donation_id=donation_id,
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    _notify_safe(
        recipient_id=ngo_id,
        event_type="REQUEST_ACCEPTED",
        title="Donation reserved successfully",
        message=f"Reserved {requested_qty} {donation.get('unit', 'pieces')} from \"{donation.get('title', '')}\". Assign a volunteer and schedule pickup.",
        donation_id=donation_id,
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    return _sanitize_allocation(item, viewer_id=ngo_id), True


def accept_ngo_request(
    *,
    donor_id: str,
    allocation_id: str,
    donations_table=None,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Deprecated donor-approval action — strictly forbidden by Blanket Run business workflow."""
    raise AllocationForbiddenError(
        "Donors cannot approve or reject NGO requests; verified NGOs directly accept available donations."
    )


def reject_ngo_request(
    *,
    donor_id: str,
    allocation_id: str,
    reason: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Deprecated donor-rejection action — strictly forbidden by Blanket Run business workflow."""
    raise AllocationForbiddenError(
        "Donors cannot approve or reject NGO requests; verified NGOs directly accept available donations."
    )


def list_available_volunteers(
    *,
    ngo_id: str,
    city: str = "",
    availability: str = "",
    transport: str = "",
    skill: str = "",
    users_table=None,
    allocations_table=None,
) -> list[dict]:
    """Allow an ACTIVE NGO to discover eligible volunteers with workload & proximity without private PII."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    from services.users_repo import get_users_table

    utbl = get_users_table(users_table)
    atbl = get_allocations_table(allocations_table)
    ngo_coords = parse_coordinates(ngo)

    volunteers = []
    scan_kwargs = {}
    while True:
        resp = utbl.scan(**scan_kwargs)
        for u in resp.get("Items", []):
            if str(u.get("role", "")).upper() != "VOLUNTEER":
                continue
            if str(u.get("status", "")).upper() != "ACTIVE":
                continue
            if city and city.strip().lower() not in str(u.get("city", "")).lower():
                continue
            if availability and availability.strip().lower() not in str(u.get("availability", "")).lower():
                continue
            if transport and transport.strip().lower() not in str(u.get("transportAvailability", "")).lower():
                continue
            if skill and skill.strip().lower() not in str(u.get("skills", "")).lower():
                continue

            active_tasks = 0
            try:
                v_allocs = atbl.query(
                    IndexName="volunteerId-createdAt-index",
                    KeyConditionExpression="#v = :uid",
                    ExpressionAttributeNames={"#v": "volunteerId"},
                    ExpressionAttributeValues={":uid": u["userId"]},
                ).get("Items", [])
                active_tasks = sum(
                    1
                    for a in v_allocs
                    if a.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED"})
                )
            except Exception:
                active_tasks = 0

            v_coords = parse_coordinates(u)
            dist_km = (
                haversine_km(ngo_coords[0], ngo_coords[1], v_coords[0], v_coords[1])
                if (ngo_coords and v_coords)
                else None
            )
            avail_state = str(u.get("volunteerAvailabilityStatus") or "AVAILABLE").upper()

            volunteers.append(
                {
                    "userId": u["userId"],
                    "fullName": u.get("fullName", "Volunteer"),
                    "city": u.get("city", ""),
                    "transportAvailability": u.get("transportAvailability", ""),
                    "transportType": u.get("transportType", u.get("transportAvailability", "")),
                    "carryingCapacity": u.get("carryingCapacity", ""),
                    "availability": u.get("availability", ""),
                    "volunteerAvailabilityStatus": avail_state,
                    "skills": u.get("skills", ""),
                    "activeAssignments": active_tasks,
                    "isAvailable": (
                        active_tasks < MAX_VOLUNTEER_CONCURRENT_TASKS
                        and avail_state != "UNAVAILABLE"
                    ),
                    "distanceKm": dist_km,
                }
            )
        lk = resp.get("LastEvaluatedKey")
        if not lk:
            break
        scan_kwargs["ExclusiveStartKey"] = lk

    volunteers.sort(
        key=lambda v: (
            0 if v["isAvailable"] else 1,
            v["distanceKm"] if v["distanceKm"] is not None else 999999.0,
            v["activeAssignments"],
            v.get("fullName", ""),
        )
    )
    return volunteers


def _claim_or_assign_allocation(
    *,
    allocation_id: str,
    target_volunteer_id: str,
    actor_role: str,
    actor_id: str,
    client_request_id: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> tuple[dict, bool]:
    """Authoritative conditional assignment core shared by NGO assignment and Volunteer self-claiming."""
    clean_vol_id = str(target_volunteer_id or "").strip()
    if not clean_vol_id:
        raise AllocationValidationError("volunteerId is required.")

    volunteer = _require_role(clean_vol_id, "VOLUNTEER", users_table=users_table)
    vol_avail_state = str(volunteer.get("volunteerAvailabilityStatus") or "AVAILABLE").upper()
    if vol_avail_state == "UNAVAILABLE":
        raise AllocationConflictError(
            "Volunteer is currently unavailable for new pickup assignments."
        )

    actor_user = (
        volunteer
        if actor_role == "VOLUNTEER" and actor_id == clean_vol_id
        else _require_role(actor_id, actor_role, users_table=users_table)
    )

    atbl = get_allocations_table(allocations_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=atbl)

    if actor_role == "NGO" and alloc.get("ngoId") != actor_id:
        raise AllocationForbiddenError("Only the associated NGO can assign a volunteer.")

    clean_req_id = str(client_request_id or "").strip()
    if clean_req_id:
        clean_req_id = re.sub(r"[^a-zA-Z0-9_-]", "", clean_req_id)[:64]

    # Idempotent retry when the same volunteer already holds the assignment
    if alloc.get("volunteerId") == clean_vol_id and alloc.get("assignmentStatus") == "ASSIGNED":
        if not clean_req_id or alloc.get("claimRequestId") == clean_req_id:
            return _sanitize_allocation(alloc, viewer_id=actor_id), False

    # Reject if another volunteer has already claimed / been assigned (check BEFORE status transition)
    if alloc.get("volunteerId"):
        raise AllocationConflictError(
            "Another volunteer has already claimed this pickup.",
            code="TASK_ALREADY_CLAIMED",
        )

    if str(alloc.get("assignmentStatus", "UNASSIGNED")).upper() not in {
        "UNASSIGNED",
        "REASSIGNMENT_REQUIRED",
    }:
        raise AllocationConflictError(
            "Another volunteer has already claimed this pickup.",
            code="TASK_ALREADY_CLAIMED",
        )

    if alloc.get("status") not in CLAIMABLE_ALLOCATION_STATUSES and not (
        actor_role == "NGO" and alloc.get("status") in {"VOLUNTEER_ASSIGNED", "REASSIGNMENT_REQUIRED"}
    ):
        raise AllocationConflictError(
            f"Cannot assign or claim pickup while allocation status is {alloc.get('status')}."
        )

    existing_tasks = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": clean_vol_id},
    ).get("Items", [])
    other_active = [
        t
        for t in existing_tasks
        if t.get("allocationId") != allocation_id
        and t.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED"})
    ]
    if len(other_active) >= MAX_VOLUNTEER_CONCURRENT_TASKS:
        raise AllocationConflictError(
            "Volunteer has reached the maximum active pickup assignments (3)."
        )
    if alloc.get("pickupDate") and alloc.get("pickupTimeWindow"):
        for t in other_active:
            if (
                t.get("pickupDate") == alloc.get("pickupDate")
                and t.get("pickupTimeWindow") == alloc.get("pickupTimeWindow")
            ):
                raise AllocationConflictError(
                    "Volunteer already has a conflicting pickup scheduled in that time slot."
                )

    vol_name = volunteer.get("fullName", "Volunteer")
    vol_phone = volunteer.get("phone", "")
    vol_vehicle = volunteer.get("transportType") or volunteer.get("transportAvailability", "")
    actor_name = actor_user.get("fullName") or actor_user.get("organizationName") or actor_role
    next_status = "VOLUNTEER_ASSIGNED" if alloc.get("status") == "ACCEPTED" else alloc["status"]
    expected_ver = int(alloc.get("assignmentVersion", 0))
    next_ver = expected_ver + 1
    now = _now_iso()
    source = "VOLUNTEER_CLAIM" if actor_role == "VOLUNTEER" else "NGO_ASSIGNED"

    event = _timeline_event(
        step=4,
        event_type="VOLUNTEER_CLAIMED" if actor_role == "VOLUNTEER" else "VOLUNTEER_ASSIGNED",
        title="Volunteer claimed pickup" if actor_role == "VOLUNTEER" else "Volunteer assigned",
        details=(
            f"{vol_name} ({vol_vehicle or 'Volunteer'}) "
            f"{'claimed pickup task.' if actor_role == 'VOLUNTEER' else 'assigned by NGO for pickup.'}"
        ),
        actor_role=actor_role,
        actor_id=actor_id,
        actor_name=actor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    expr_names = {
        "#vid": "volunteerId",
        "#vn": "volunteerName",
        "#vp": "volunteerPhone",
        "#vv": "volunteerVehicle",
        "#as": "assignmentStatus",
        "#asrc": "assignmentSource",
        "#av": "assignmentVersion",
        "#s": "status",
        "#tl": "timeline",
        "#ua": "updatedAt",
    }
    expr_vals = {
        ":vid": clean_vol_id,
        ":vn": vol_name,
        ":vp": vol_phone,
        ":vv": vol_vehicle,
        ":assigned": "ASSIGNED",
        ":unassigned": "UNASSIGNED",
        ":reassignReq": "REASSIGNMENT_REQUIRED",
        ":source": source,
        ":nextVer": next_ver,
        ":curStatus": alloc["status"],
        ":nextStatus": next_status,
        ":tl": new_timeline,
        ":now": now,
    }
    update_clauses = [
        "#vid = :vid",
        "#vn = :vn",
        "#vp = :vp",
        "#vv = :vv",
        "#as = :assigned",
        "#asrc = :source",
        "#av = :nextVer",
        "#s = :nextStatus",
        "#tl = :tl",
        "#ua = :now",
    ]
    if clean_req_id:
        expr_names["#crid"] = "claimRequestId"
        expr_vals[":crid"] = clean_req_id
        update_clauses.append("#crid = :crid")

    cond_parts = [
        "attribute_exists(allocationId)",
        "attribute_not_exists(#vid)",
        "(#as = :unassigned OR #as = :reassignReq)",
        "#s = :curStatus",
    ]
    if actor_role == "NGO":
        expr_names["#ngo"] = "ngoId"
        expr_vals[":ngoId"] = actor_id
        cond_parts.append("#ngo = :ngoId")
    if "assignmentVersion" in alloc:
        expr_vals[":expectedVer"] = expected_ver
        cond_parts.append("#av = :expectedVer")
    else:
        cond_parts.append("attribute_not_exists(#av)")

    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="SET " + ", ".join(update_clauses),
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_vals,
            ConditionExpression=" AND ".join(cond_parts),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            latest = atbl.get_item(Key={"allocationId": allocation_id}).get("Item") or {}
            if (
                latest.get("volunteerId") == clean_vol_id
                and latest.get("assignmentStatus") == "ASSIGNED"
                and (not clean_req_id or latest.get("claimRequestId") == clean_req_id)
            ):
                return _sanitize_allocation(latest, viewer_id=actor_id), False
            raise AllocationConflictError(
                "Another volunteer has already claimed this pickup.",
                code="TASK_ALREADY_CLAIMED",
            ) from exc
        raise

    # Send targeted notifications once on new authoritative claim/assignment
    _notify_safe(
        recipient_id=alloc["donorId"],
        event_type="VOLUNTEER_ASSIGNED",
        title="Volunteer assigned",
        message=f"{vol_name} is assigned to collect \"{alloc.get('donationTitle', '')}\".",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    if actor_role == "VOLUNTEER":
        _notify_safe(
            recipient_id=alloc["ngoId"],
            event_type="VOLUNTEER_CLAIMED",
            title="Volunteer claimed pickup",
            message=f"{vol_name} claimed pickup for \"{alloc.get('donationTitle', '')}\".",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    else:
        _notify_safe(
            recipient_id=clean_vol_id,
            event_type="VOLUNTEER_TASK_ASSIGNED",
            title="New pickup assignment",
            message=f"You have been assigned to collect \"{alloc.get('donationTitle', '')}\" for {alloc.get('ngoName', 'NGO')}.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=actor_id), True


def assign_volunteer(
    *,
    ngo_id: str,
    allocation_id: str,
    volunteer_id: str,
    allocations_table=None,
    claims_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Authorized NGO approves a volunteer who has submitted a PENDING claim for this allocation."""
    from services.claims_repo import approve_volunteer_claim, get_claims_table

    _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the associated NGO can approve a volunteer assignment.")

    clean_vol_id = str(volunteer_id or "").strip()
    if not clean_vol_id:
        raise AllocationValidationError("volunteerId is required.")

    if alloc.get("volunteerId"):
        raise AllocationConflictError(
            "This allocation already has an approved volunteer.",
            code="ALLOCATION_ALREADY_ASSIGNED",
        )

    expected_ver = int(alloc.get("assignmentVersion", 0))
    claim_id = f"{allocation_id}__v{expected_ver}__{clean_vol_id}"
    ctbl = get_claims_table(claims_table)
    claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item")
    if not claim or claim.get("status") != "PENDING":
        raise AllocationConflictError(
            "Volunteer must submit a pending claim before the NGO can approve assignment.",
            code="CLAIM_REQUIRED",
        )

    res = approve_volunteer_claim(
        ngo_id=ngo_id,
        claim_id=claim_id,
        allocations_table=allocations_table,
        claims_table=ctbl,
        users_table=users_table,
        notifications_table=notifications_table,
        ddb_client=ddb_client,
    )
    return res["allocation"]


def claim_pickup_task(
    *,
    volunteer_id: str,
    allocation_id: str,
    client_request_id: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> tuple[dict, bool]:
    """Authorized ACTIVE Volunteer atomically claims an available pickup task."""
    return _claim_or_assign_allocation(
        allocation_id=allocation_id,
        target_volunteer_id=volunteer_id,
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        client_request_id=client_request_id,
        allocations_table=allocations_table,
        users_table=users_table,
        notifications_table=notifications_table,
    )


def _release_assignment_internal(
    *,
    alloc: dict,
    actor_role: str,
    actor_id: str,
    actor_name: str,
    reason: str,
    allocations_table=None,
    claims_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Atomically remove volunteer assignment pre-collection, mark old claim WITHDRAWN, and reopen for claims."""
    if alloc.get("status") not in RELEASABLE_ASSIGNMENT_STATUSES or alloc.get("collectedAt"):
        raise AllocationConflictError(
            "Cannot release or reopen after physical collection; NGO intervention is required."
        )
    old_vol_id = alloc.get("volunteerId", "")
    if not old_vol_id:
        raise AllocationConflictError("No volunteer is currently assigned to this pickup.")

    clean_reason = str(reason or "").strip()[:300] or (
        "NGO approved volunteer cancellation and reopened allocation for new claims."
    )
    next_status = (
        "ACCEPTED"
        if alloc.get("status") in {"VOLUNTEER_ASSIGNED", "ARRIVING", "VOLUNTEER_ARRIVED"}
        else alloc["status"]
    )
    expected_ver = int(alloc.get("assignmentVersion", 0))
    now = _now_iso()
    event = _timeline_event(
        step=4,
        event_type="ALLOCATION_REOPENED",
        title="Assignment released & reopened",
        details=clean_reason,
        actor_role=actor_role,
        actor_id=actor_id,
        actor_name=actor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    expr_names = {
        "#vid": "volunteerId",
        "#vn": "volunteerName",
        "#vp": "volunteerPhone",
        "#vv": "volunteerVehicle",
        "#as": "assignmentStatus",
        "#asrc": "assignmentSource",
        "#av": "assignmentVersion",
        "#s": "status",
        "#ca": "collectedAt",
        "#crid": "claimRequestId",
        "#ac": "approvedClaimId",
        "#crs": "cancellationRequestStatus",
        "#crr": "cancellationReason",
        "#oh": "otpHash",
        "#os": "otpSalt",
        "#osld": "otpSealed",
        "#oi": "otpIssuedAt",
        "#oe": "otpExpiresAt",
        "#orq": "otpRequestedAt",
        "#orb": "otpRequestedBy",
        "#oa": "otpAttempts",
        "#ou": "otpUsed",
        "#ov": "otpVerifiedAt",
        "#tl": "timeline",
        "#ua": "updatedAt",
    }
    expr_vals = {
        ":oldVid": old_vol_id,
        ":curStatus": alloc["status"],
        ":nextStatus": next_status,
        ":reassignReq": "REASSIGNMENT_REQUIRED",
        ":nextVer": expected_ver + 1,
        ":approvedCan": "APPROVED",
        ":empty": "",
        ":true": True,
        ":zero": 0,
        ":tl": new_timeline,
        ":now": now,
    }
    cond_parts = [
        "attribute_exists(allocationId)",
        "#vid = :oldVid",
        "#s = :curStatus",
        "(#ca = :empty OR attribute_not_exists(#ca))",
    ]
    if actor_role == "NGO":
        expr_names["#ngo"] = "ngoId"
        expr_vals[":ngoId"] = actor_id
        cond_parts.append("#ngo = :ngoId")
    if "assignmentVersion" in alloc:
        expr_vals[":expectedVer"] = expected_ver
        cond_parts.append("#av = :expectedVer")

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": alloc["allocationId"]},
            UpdateExpression=(
                "REMOVE #vid, #crid, #ac, #oh, #os, #osld, #oi, #oe, #orq, #orb "
                "SET #vn = :empty, #vp = :empty, #vv = :empty, "
                "#as = :reassignReq, #asrc = :empty, #crs = :approvedCan, #crr = :empty, "
                "#ou = :true, #oa = :zero, #ov = :empty, "
                "#av = :nextVer, #s = :nextStatus, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_vals,
            ConditionExpression=" AND ".join(cond_parts),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Assignment changed concurrently.") from exc
        raise

    approved_claim_id = alloc.get("approvedClaimId", "")
    if approved_claim_id:
        from services.claims_repo import get_claims_table

        try:
            ctbl = get_claims_table(claims_table)
            ctbl.update_item(
                Key={"claimId": approved_claim_id},
                UpdateExpression="SET #cs = :withdrawn, #rr = :reason, #ua = :now",
                ExpressionAttributeNames={"#cs": "status", "#rr": "rejectionReason", "#ua": "updatedAt"},
                ExpressionAttributeValues={
                    ":approved": "APPROVED",
                    ":withdrawn": "WITHDRAWN",
                    ":reason": clean_reason,
                    ":now": now,
                },
                ConditionExpression="attribute_exists(claimId) AND #cs = :approved",
                ReturnValues="ALL_NEW",
            )
        except Exception:
            logger.warning("Approved claim %s state transition skipped during release.", approved_claim_id)

    recipients = {alloc.get("donorId"), alloc.get("ngoId"), old_vol_id} - {""}
    for rid in recipients:
        _notify_safe(
            recipient_id=rid,
            event_type="REASSIGNMENT_REQUIRED",
            title="Volunteer assignment reopened",
            message=f"Pickup for \"{alloc.get('donationTitle', '')}\" is open for new volunteer claims: {clean_reason}",
            donation_id=alloc["donationId"],
            allocation_id=alloc["allocationId"],
            notification_id=f"reopen-{alloc['allocationId']}-v{expected_ver + 1}-{rid[:12]}",
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=actor_id)


def release_volunteer_assignment(
    *,
    ngo_id: str,
    allocation_id: str,
    reason: str = "",
    allocations_table=None,
    claims_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Authorized NGO approves volunteer cancellation / releases uncollected assignment to reopen claims."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the associated NGO can release a volunteer assignment.")
    return _release_assignment_internal(
        alloc=alloc,
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo.get("fullName") or ngo.get("organizationName") or "NGO",
        reason=reason,
        allocations_table=allocations_table,
        claims_table=claims_table,
        notifications_table=notifications_table,
        ddb_client=ddb_client,
    )


def request_volunteer_cancellation(
    *,
    volunteer_id: str,
    allocation_id: str,
    reason: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned volunteer requests cancellation pre-collection; NGO reviews & approves before reopening."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can request cancellation.")
    if alloc.get("status") not in RELEASABLE_ASSIGNMENT_STATUSES or alloc.get("collectedAt"):
        raise AllocationConflictError(
            "Items have already been collected or are in transit; contact the NGO coordinator for intervention."
        )
    if alloc.get("cancellationRequestStatus") == "PENDING":
        return _sanitize_allocation(alloc, viewer_id=volunteer_id)

    clean_reason = str(reason or "").strip()[:300]
    if len(clean_reason) < 3:
        raise AllocationValidationError("Cancellation reason must be at least 3 characters.")

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=4,
        event_type="VOLUNTEER_CANCELLATION_REQUESTED",
        title="Volunteer requested cancellation",
        details=f"{vol_name} requested release before collection: {clean_reason}",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression=(
                "SET #crs = :pending, #crr = :reason, #crq = :now, #crb = :vid, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames={
                "#crs": "cancellationRequestStatus",
                "#crr": "cancellationReason",
                "#crq": "cancellationRequestedAt",
                "#crb": "cancellationRequestedBy",
                "#vid": "volunteerId",
                "#s": "status",
                "#ca": "collectedAt",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":vid": volunteer_id,
                ":curStatus": alloc["status"],
                ":pending": "PENDING",
                ":reason": clean_reason,
                ":now": now,
                ":empty": "",
                ":tl": new_timeline,
            },
            ConditionExpression=(
                "attribute_exists(allocationId) AND #vid = :vid AND #s = :curStatus "
                "AND (#ca = :empty OR attribute_not_exists(#ca))"
            ),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Allocation status changed concurrently.") from exc
        raise

    _notify_safe(
        recipient_id=alloc.get("ngoId", ""),
        event_type="VOLUNTEER_CANCELLATION_REQUESTED",
        title="Volunteer cancellation request pending review",
        message=f"{vol_name} requested cancellation for \"{alloc.get('donationTitle', '')}\": {clean_reason}",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notification_id=f"vol-cancel-req-{allocation_id}-v{alloc.get('assignmentVersion', 0)}",
        notifications_table=notifications_table,
    )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def reject_volunteer_cancellation(
    *,
    ngo_id: str,
    allocation_id: str,
    reason: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Authorized NGO declines a volunteer's cancellation request and keeps current assignment."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the associated NGO can review cancellation requests.")
    if alloc.get("cancellationRequestStatus") != "PENDING":
        raise AllocationConflictError("No pending volunteer cancellation request found.")

    clean_reason = str(reason or "").strip()[:300] or "NGO declined cancellation request."
    now = _now_iso()
    ngo_name = ngo.get("fullName") or "NGO"
    event = _timeline_event(
        step=4,
        event_type="VOLUNTEER_CANCELLATION_REJECTED",
        title="Cancellation request declined",
        details=clean_reason,
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    resp = atbl.update_item(
        Key={"allocationId": allocation_id},
        UpdateExpression="SET #crs = :rej, #crr = :reason, #tl = :tl, #ua = :now",
        ExpressionAttributeNames={
            "#crs": "cancellationRequestStatus",
            "#crr": "cancellationReason",
            "#ngo": "ngoId",
            "#tl": "timeline",
            "#ua": "updatedAt",
        },
        ExpressionAttributeValues={
            ":ngoId": ngo_id,
            ":pending": "PENDING",
            ":rej": "REJECTED",
            ":reason": clean_reason,
            ":tl": new_timeline,
            ":now": now,
        },
        ConditionExpression="attribute_exists(allocationId) AND #ngo = :ngoId AND #crs = :pending",
        ReturnValues="ALL_NEW",
    )
    _notify_safe(
        recipient_id=alloc.get("volunteerId", ""),
        event_type="VOLUNTEER_CANCELLATION_REJECTED",
        title="Cancellation request declined",
        message=f"{ngo_name} declined release for \"{alloc.get('donationTitle', '')}\": {clean_reason}",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    return _sanitize_allocation(resp["Attributes"], viewer_id=ngo_id)


def cancel_volunteer_assignment(
    *,
    volunteer_id: str,
    allocation_id: str,
    reason: str = "",
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Route pre-collection volunteer cancellation cleanly through NGO-approved cancellation requests."""
    return request_volunteer_cancellation(
        volunteer_id=volunteer_id,
        allocation_id=allocation_id,
        reason=reason,
        allocations_table=allocations_table,
        users_table=users_table,
        notifications_table=notifications_table,
    )


def resolve_excess_intervention(
    *,
    ngo_id: str,
    allocation_id: str,
    payload: dict,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Authorized NGO records an auditable decision on excess collected/in-transit quantity after requirement change."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the associated NGO can resolve excess inventory.")
    if alloc.get("excessDecisionStatus") != "PENDING_INTERVENTION":
        raise AllocationConflictError("No excess inventory intervention is pending for this allocation.")

    allowed_decisions = {"REDIRECT_TO_SHELTER", "RETURN_TO_DONOR_POOL", "RETAIN_AT_SHELTER"}
    decision = str(payload.get("decision") or "").strip().upper()
    if decision not in allowed_decisions:
        raise AllocationValidationError(
            "decision must be REDIRECT_TO_SHELTER, RETURN_TO_DONOR_POOL, or RETAIN_AT_SHELTER."
        )
    notes = str(payload.get("notes") or "").strip()
    if len(notes) < 3 or len(notes) > 500:
        raise AllocationValidationError("Resolution notes must be 3 to 500 characters.")

    now = _now_iso()
    ngo_name = ngo.get("fullName") or "NGO"
    event = _timeline_event(
        step=9,
        event_type="EXCESS_INVENTORY_RESOLVED",
        title=f"Excess inventory resolved ({decision})",
        details=f"{ngo_name} recorded decision for {alloc.get('excessQuantity', 0)} excess units: {notes}",
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression=(
                "SET #eds = :resolved, #ed = :decision, #ern = :notes, "
                "#era = :now, #erb = :ngoId, #rf = :false, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames={
                "#eds": "excessDecisionStatus",
                "#ed": "excessDecision",
                "#ern": "excessResolutionNotes",
                "#era": "excessResolvedAt",
                "#erb": "excessResolvedBy",
                "#rf": "requirementReviewFlag",
                "#ngo": "ngoId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":ngoId": ngo_id,
                ":pending": "PENDING_INTERVENTION",
                ":resolved": "RESOLVED",
                ":decision": decision,
                ":notes": notes,
                ":false": False,
                ":now": now,
                ":tl": new_timeline,
            },
            ConditionExpression="attribute_exists(allocationId) AND #ngo = :ngoId AND #eds = :pending",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Excess intervention was already resolved.") from exc
        raise

    for rid in {alloc.get("volunteerId"), alloc.get("donorId")} - {""}:
        _notify_safe(
            recipient_id=rid,
            event_type="EXCESS_INVENTORY_RESOLVED",
            title="Excess inventory handling updated",
            message=f"{ngo_name} handled excess items ({decision}): {notes}",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=ngo_id)


def schedule_pickup(
    *,
    ngo_id: str,
    allocation_id: str,
    payload: dict,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """NGO proposes or reschedules pickup date, time window, and instructions."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the associated NGO can schedule pickup.")
    if alloc.get("status") not in SCHEDULABLE_STATUSES:
        raise AllocationConflictError(
            f"Assign a volunteer before scheduling pickup (current status: {alloc.get('status')})."
        )

    pickup_date = str(payload.get("pickupDate", "")).strip()
    pickup_time = str(payload.get("pickupTimeWindow", "")).strip()
    instructions = str(payload.get("pickupInstructions", "")).strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", pickup_date):
        raise AllocationValidationError("pickupDate must be YYYY-MM-DD.")
    if len(pickup_time) < 3 or len(pickup_time) > 80:
        raise AllocationValidationError("pickupTimeWindow must be 3 to 80 characters.")
    if len(instructions) > 400:
        raise AllocationValidationError("pickupInstructions cannot exceed 400 characters.")

    was_scheduled = bool(alloc.get("pickupDate"))
    ngo_name = ngo.get("fullName") or ngo.get("organizationName") or "NGO"
    now = _now_iso()
    ev_type = "PICKUP_RESCHEDULED" if was_scheduled else "PICKUP_SCHEDULED"
    ev_title = "Pickup rescheduled" if was_scheduled else "Pickup scheduled"

    event = _timeline_event(
        step=5,
        event_type=ev_type,
        title=ev_title,
        details=f"Proposed pickup on {pickup_date} ({pickup_time}).",
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression=(
                "SET #pd = :pd, #pt = :pt, #pi = :pi, #ss = :proposed, "
                "#sc = :false, #dr = :empty, #s = :scheduled, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames={
                "#pd": "pickupDate",
                "#pt": "pickupTimeWindow",
                "#pi": "pickupInstructions",
                "#ss": "scheduleStatus",
                "#sc": "scheduleConfirmedByDonor",
                "#dr": "delayReason",
                "#s": "status",
                "#ngo": "ngoId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":ngoId": ngo_id,
                ":curStatus": alloc["status"],
                ":pd": pickup_date,
                ":pt": pickup_time,
                ":pi": instructions,
                ":proposed": "PROPOSED",
                ":false": False,
                ":empty": "",
                ":scheduled": "PICKUP_SCHEDULED",
                ":tl": new_timeline,
                ":now": now,
            },
            ConditionExpression="attribute_exists(allocationId) AND #ngo = :ngoId AND #s = :curStatus",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Allocation changed concurrently.") from exc
        raise

    msg = f"Pickup proposed for {pickup_date} ({pickup_time}) for \"{alloc.get('donationTitle', '')}\". Please review and confirm."
    _notify_safe(
        recipient_id=alloc["donorId"],
        event_type=ev_type,
        title=ev_title,
        message=msg,
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    if alloc.get("volunteerId"):
        _notify_safe(
            recipient_id=alloc["volunteerId"],
            event_type=ev_type,
            title=ev_title,
            message=f"{ev_title}: {pickup_date} ({pickup_time}).",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=ngo_id)


def confirm_pickup_schedule(
    *,
    donor_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Donor confirms the proposed pickup date and time."""
    donor = _require_role(donor_id, "DONOR", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("donorId") != donor_id:
        raise AllocationForbiddenError("You do not own this donation.")
    if alloc.get("status") != "PICKUP_SCHEDULED":
        raise AllocationConflictError(
            f"Cannot confirm schedule while status is {alloc.get('status')}."
        )

    now = _now_iso()
    donor_name = donor.get("fullName", "Donor")
    event = _timeline_event(
        step=5,
        event_type="SCHEDULE_CONFIRMED",
        title="Pickup schedule confirmed",
        details=f"Donor confirmed pickup on {alloc.get('pickupDate')} ({alloc.get('pickupTimeWindow')}).",
        actor_role="DONOR",
        actor_id=donor_id,
        actor_name=donor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="SET #ss = :conf, #sc = :true, #s = :confStatus, #tl = :tl, #ua = :now",
            ExpressionAttributeNames={
                "#ss": "scheduleStatus",
                "#sc": "scheduleConfirmedByDonor",
                "#s": "status",
                "#d": "donorId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":donorId": donor_id,
                ":scheduled": "PICKUP_SCHEDULED",
                ":conf": "CONFIRMED",
                ":true": True,
                ":confStatus": "SCHEDULE_CONFIRMED",
                ":tl": new_timeline,
                ":now": now,
            },
            ConditionExpression="attribute_exists(allocationId) AND #d = :donorId AND #s = :scheduled",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Schedule status changed concurrently.") from exc
        raise

    for rid in (alloc.get("ngoId"), alloc.get("volunteerId")):
        _notify_safe(
            recipient_id=rid,
            event_type="SCHEDULE_CONFIRMED",
            title="Pickup confirmed by donor",
            message=f"Donor confirmed pickup on {alloc.get('pickupDate')} ({alloc.get('pickupTimeWindow')}).",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=donor_id)


def report_pickup_delay(
    *,
    actor_id: str,
    allocation_id: str,
    payload: dict,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Authorized NGO or assigned Volunteer reports a pickup delay with reason."""
    caller = get_user_by_id(actor_id, table=users_table)
    if not caller or str(caller.get("status", "")).upper() != "ACTIVE":
        raise AllocationForbiddenError("Active account required.")
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)

    role = str(caller.get("role", "")).upper()
    if role == "NGO" and alloc.get("ngoId") == actor_id:
        pass
    elif role == "VOLUNTEER" and alloc.get("volunteerId") == actor_id:
        pass
    else:
        raise AllocationForbiddenError("Only the associated NGO or assigned volunteer can report a delay.")

    if alloc.get("status") not in {"PICKUP_SCHEDULED", "SCHEDULE_CONFIRMED", "VOLUNTEER_ARRIVED", "DELAYED"}:
        raise AllocationConflictError(f"Cannot delay pickup while status is {alloc.get('status')}.")

    reason = str(payload.get("reason", "")).strip()
    if len(reason) < 3 or len(reason) > 300:
        raise AllocationValidationError("Delay reason must be between 3 and 300 characters.")

    actor_name = caller.get("fullName", role)
    now = _now_iso()
    event = _timeline_event(
        step=5,
        event_type="PICKUP_DELAYED",
        title="Pickup delayed",
        details=reason,
        actor_role=role,
        actor_id=actor_id,
        actor_name=actor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    resp = atbl.update_item(
        Key={"allocationId": allocation_id},
        UpdateExpression="SET #ss = :delayed, #dr = :reason, #s = :delayed, #tl = :tl, #ua = :now",
        ExpressionAttributeNames={
            "#ss": "scheduleStatus",
            "#dr": "delayReason",
            "#s": "status",
            "#tl": "timeline",
            "#ua": "updatedAt",
        },
        ExpressionAttributeValues={
            ":curStatus": alloc["status"],
            ":delayed": "DELAYED",
            ":reason": reason,
            ":tl": new_timeline,
            ":now": now,
        },
        ConditionExpression="attribute_exists(allocationId) AND #s = :curStatus",
        ReturnValues="ALL_NEW",
    )
    _notify_safe(
        recipient_id=alloc["donorId"],
        event_type="PICKUP_DELAYED",
        title="Pickup delayed",
        message=f"Pickup for \"{alloc.get('donationTitle', '')}\" is delayed: {reason}",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    return _sanitize_allocation(resp["Attributes"], viewer_id=actor_id)


def cancel_allocation_or_pickup(
    *,
    actor_id: str,
    allocation_id: str,
    reason: str = "",
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Authorized Donor or NGO cancels a pre-collection allocation/pickup and restores quantityAvailable."""
    caller = get_user_by_id(actor_id, table=users_table)
    if not caller or str(caller.get("status", "")).upper() != "ACTIVE":
        raise AllocationForbiddenError("Active account required.")
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)

    role = str(caller.get("role", "")).upper()
    if role == "DONOR" and alloc.get("donorId") == actor_id:
        pass
    elif role == "NGO" and alloc.get("ngoId") == actor_id:
        pass
    else:
        raise AllocationForbiddenError("Only the owning donor or associated NGO can cancel this pickup.")

    if alloc.get("status") not in CANCELLABLE_ALLOCATION_STATUSES:
        raise AllocationConflictError(
            f"Cannot cancel after items are collected (status: {alloc.get('status')})."
        )

    clean_reason = str(reason or "").strip()[:300] or "Pickup cancelled."
    actor_name = caller.get("fullName", role)
    now = _now_iso()
    event = _timeline_event(
        step=5,
        event_type="ALLOCATION_CANCELLED",
        title="Pickup / allocation cancelled",
        details=clean_reason,
        actor_role=role,
        actor_id=actor_id,
        actor_name=actor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    allocated_qty = int(alloc.get("allocatedQty", 0))
    if alloc["status"] == "REQUESTED" or allocated_qty == 0:
        atbl = get_allocations_table(allocations_table)
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression=(
                "REMOVE #oh, #os, #osld, #oi, #oe, #orq, #orb "
                "SET #s = :cancelled, #ss = :cancelled, #cr = :reason, #ou = :true, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames={
                "#oh": "otpHash",
                "#os": "otpSalt",
                "#osld": "otpSealed",
                "#oi": "otpIssuedAt",
                "#oe": "otpExpiresAt",
                "#orq": "otpRequestedAt",
                "#orb": "otpRequestedBy",
                "#s": "status",
                "#ss": "scheduleStatus",
                "#cr": "cancelReason",
                "#ou": "otpUsed",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":curStatus": alloc["status"],
                ":cancelled": "CANCELLED",
                ":reason": clean_reason,
                ":true": True,
                ":tl": new_timeline,
                ":now": now,
            },
            ConditionExpression="attribute_exists(allocationId) AND #s = :curStatus",
            ReturnValues="ALL_NEW",
        )
        updated = resp["Attributes"]
    else:
        donation = _get_donation_or_404(alloc["donationId"], donations_table=donations_table)
        new_avail = int(donation.get("quantityAvailable", 0)) + allocated_qty
        new_alloc = max(0, int(donation.get("quantityAllocated", 0)) - allocated_qty)
        tx_items = [
            {
                "Update": {
                    "TableName": DONATIONS_TABLE_NAME,
                    "Key": {"donationId": donation["donationId"]},
                    "UpdateExpression": (
                        "SET #qa = :newAvail, #ql = :newAlloc, #s = :avail, #ua = :now"
                    ),
                    "ExpressionAttributeNames": {
                        "#qa": "quantityAvailable",
                        "#ql": "quantityAllocated",
                        "#s": "status",
                        "#ua": "updatedAt",
                    },
                    "ExpressionAttributeValues": {
                        ":curDonStatus": donation["status"],
                        ":newAvail": new_avail,
                        ":newAlloc": new_alloc,
                        ":avail": "AVAILABLE",
                        ":allocatedQty": allocated_qty,
                        ":now": now,
                    },
                    "ConditionExpression": (
                        "attribute_exists(donationId) AND #s = :curDonStatus AND #ql >= :allocatedQty"
                    ),
                }
            },
            {
                "Update": {
                    "TableName": ALLOCATIONS_TABLE_NAME,
                    "Key": {"allocationId": allocation_id},
                    "UpdateExpression": (
                        "REMOVE #oh, #os, #osld, #oi, #oe, #orq, #orb "
                        "SET #s = :cancelled, #ss = :cancelled, #cr = :reason, "
                        "#aq = :zero, #ou = :true, #tl = :tl, #ua = :now"
                    ),
                    "ExpressionAttributeNames": {
                        "#oh": "otpHash",
                        "#os": "otpSalt",
                        "#osld": "otpSealed",
                        "#oi": "otpIssuedAt",
                        "#oe": "otpExpiresAt",
                        "#orq": "otpRequestedAt",
                        "#orb": "otpRequestedBy",
                        "#s": "status",
                        "#ss": "scheduleStatus",
                        "#cr": "cancelReason",
                        "#aq": "allocatedQty",
                        "#ou": "otpUsed",
                        "#tl": "timeline",
                        "#ua": "updatedAt",
                    },
                    "ExpressionAttributeValues": {
                        ":curStatus": alloc["status"],
                        ":cancelled": "CANCELLED",
                        ":reason": clean_reason,
                        ":zero": 0,
                        ":true": True,
                        ":tl": new_timeline,
                        ":now": now,
                    },
                    "ConditionExpression": "attribute_exists(allocationId) AND #s = :curStatus",
                }
            },
        ]
        req_id = str(alloc.get("requirementId") or "").strip()
        if req_id:
            rtbl = get_requirements_table(requirements_table)
            req_row = rtbl.get_item(Key={"requirementId": req_id}).get("Item")
            if req_row and req_row.get("status") != "CLOSED":
                cur_committed = int(req_row.get("committedQuantity", 0) or 0)
                new_committed = max(0, cur_committed - allocated_qty)
                tx_items.append(
                    {
                        "Update": {
                            "TableName": REQUIREMENTS_TABLE_NAME,
                            "Key": {"requirementId": req_id},
                            "UpdateExpression": "SET #cm = :newCommitted, #ua = :now",
                            "ExpressionAttributeNames": {
                                "#cm": "committedQuantity",
                                "#ua": "updatedAt",
                            },
                            "ExpressionAttributeValues": {
                                ":curCommitted": cur_committed,
                                ":newCommitted": new_committed,
                                ":now": now,
                            },
                            "ConditionExpression": (
                                "attribute_exists(requirementId) "
                                "AND (attribute_not_exists(#cm) OR #cm = :curCommitted)"
                            ),
                        }
                    }
                )
        _transact_write(tx_items, ddb_client=ddb_client)
        updated = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)

    for rid in {alloc.get("donorId"), alloc.get("ngoId"), alloc.get("volunteerId")} - {actor_id, ""}:
        _notify_safe(
            recipient_id=rid,
            event_type="PICKUP_CANCELLED",
            title="Pickup cancelled",
            message=f"Pickup for \"{alloc.get('donationTitle', '')}\" was cancelled: {clean_reason}",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(updated, viewer_id=actor_id)


def mark_volunteer_arriving(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer marks they are en route to pickup location (ARRIVING)."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can update arrival status.")
    if alloc.get("status") not in {"PICKUP_SCHEDULED", "SCHEDULE_CONFIRMED", "DELAYED"}:
        raise AllocationConflictError(f"Cannot mark arriving from status {alloc.get('status')}.")

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=5,
        event_type="VOLUNTEER_ARRIVING",
        title="Volunteer on the way",
        details=f"{vol_name} is en route to collect this donation.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    resp = atbl.update_item(
        Key={"allocationId": allocation_id},
        UpdateExpression="SET #s = :arriving, #tl = :tl, #ua = :now",
        ExpressionAttributeNames={
            "#s": "status",
            "#vid": "volunteerId",
            "#tl": "timeline",
            "#ua": "updatedAt",
        },
        ExpressionAttributeValues={
            ":vid": volunteer_id,
            ":curStatus": alloc["status"],
            ":arriving": "ARRIVING",
            ":tl": new_timeline,
            ":now": now,
        },
        ConditionExpression="attribute_exists(allocationId) AND #vid = :vid AND #s = :curStatus",
        ReturnValues="ALL_NEW",
    )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def mark_volunteer_arrived(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer notifies Donor and NGO that they have arrived for pickup."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can mark arrival.")
    if alloc.get("status") not in {"PICKUP_SCHEDULED", "SCHEDULE_CONFIRMED", "DELAYED", "ARRIVING"}:
        raise AllocationConflictError(f"Cannot mark arrived from status {alloc.get('status')}.")

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=6,
        event_type="VOLUNTEER_ARRIVED",
        title="Volunteer arrived",
        details=f"{vol_name} arrived at pickup location.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    resp = atbl.update_item(
        Key={"allocationId": allocation_id},
        UpdateExpression="SET #s = :arrived, #aa = :now, #tl = :tl, #ua = :now",
        ExpressionAttributeNames={
            "#s": "status",
            "#aa": "arrivedAt",
            "#vid": "volunteerId",
            "#tl": "timeline",
            "#ua": "updatedAt",
        },
        ExpressionAttributeValues={
            ":vid": volunteer_id,
            ":curStatus": alloc["status"],
            ":arrived": "VOLUNTEER_ARRIVED",
            ":tl": new_timeline,
            ":now": now,
        },
        ConditionExpression="attribute_exists(allocationId) AND #vid = :vid AND #s = :curStatus",
        ReturnValues="ALL_NEW",
    )

    for rid in (alloc.get("donorId"), alloc.get("ngoId")):
        _notify_safe(
            recipient_id=rid,
            event_type="VOLUNTEER_ARRIVED",
            title="Volunteer arrived",
            message=f"{vol_name} has arrived to collect \"{alloc.get('donationTitle', '')}\".",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def request_pickup_otp(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Approved Volunteer requests a 6-digit pickup OTP (hash-only verification + donor-only disclosure)."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the currently approved volunteer can request a pickup OTP.")
    if alloc.get("status") not in OTP_ELIGIBLE_STATUSES:
        raise AllocationConflictError(
            f"Pickup OTP cannot be requested while status is {alloc.get('status')}."
        )

    otp = f"{secrets.randbelow(1_000_000):06d}"
    salt = secrets.token_hex(16)
    otp_hash = _hash_otp(otp, salt)
    otp_sealed = _seal_otp_for_donor(otp, allocation_id, salt)
    now_dt = _now_dt()
    now = now_dt.isoformat()
    expires_at = (now_dt + timedelta(seconds=OTP_TTL_SECONDS)).isoformat()

    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=6,
        event_type="OTP_REQUESTED",
        title="Pickup OTP requested",
        details=(
            f"Volunteer {vol_name} requested pickup verification. "
            "Single-use OTP generated for the donor (valid for 5 minutes)."
        ),
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression=(
                "SET #oh = :oh, #os = :os, #osld = :osld, #oi = :now, #oe = :exp, "
                "#orq = :now, #orb = :volId, #oa = :zero, #om = :maxAtt, "
                "#ou = :false, #ov = :empty, #tl = :tl, #ua = :now"
            ),
            ExpressionAttributeNames={
                "#oh": "otpHash",
                "#os": "otpSalt",
                "#osld": "otpSealed",
                "#oi": "otpIssuedAt",
                "#oe": "otpExpiresAt",
                "#orq": "otpRequestedAt",
                "#orb": "otpRequestedBy",
                "#oa": "otpAttempts",
                "#om": "otpMaxAttempts",
                "#ou": "otpUsed",
                "#ov": "otpVerifiedAt",
                "#vid": "volunteerId",
                "#s": "status",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":volId": volunteer_id,
                ":curStatus": alloc["status"],
                ":oh": otp_hash,
                ":os": salt,
                ":osld": otp_sealed,
                ":now": now,
                ":exp": expires_at,
                ":zero": 0,
                ":maxAtt": OTP_MAX_ATTEMPTS,
                ":false": False,
                ":empty": "",
                ":tl": new_timeline,
            },
            ConditionExpression="attribute_exists(allocationId) AND #vid = :volId AND #s = :curStatus",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Assignment or status changed concurrently.") from exc
        raise

    donor = get_user_by_id(alloc.get("donorId", ""), table=users_table) or {}
    _notify_safe(
        recipient_id=alloc.get("donorId", ""),
        event_type="OTP_REQUESTED",
        title="Volunteer requested Pickup OTP",
        message=(
            f"{vol_name} is ready for pickup of \"{alloc.get('donationTitle', '')}\" "
            "and requested verification. Open Pickup Verification in your Donor Dashboard to view the 6-digit OTP."
        ),
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notifications_table=notifications_table,
    )
    _dispatch_otp_external_if_configured(
        donor=donor,
        otp=otp,
        allocation=alloc,
        expires_at=expires_at,
    )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def verify_pickup_otp(
    *,
    volunteer_id: str,
    allocation_id: str,
    submitted_otp: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer verifies the single-use OTP against the stored PBKDF2 hash."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can verify the pickup OTP.")
    if alloc.get("status") not in OTP_ELIGIBLE_STATUSES:
        raise AllocationConflictError(
            f"OTP verification is not active in status {alloc.get('status')}."
        )

    otp_clean = str(submitted_otp or "").strip()
    if not re.fullmatch(r"\d{6}", otp_clean):
        raise AllocationValidationError("Enter a valid 6-digit pickup OTP.")

    stored_hash = alloc.get("otpHash", "")
    stored_salt = alloc.get("otpSalt", "")
    if not stored_hash or not stored_salt:
        raise AllocationValidationError(
            "No pickup OTP has been requested yet. Click Request Pickup OTP first."
        )

    if alloc.get("otpUsed"):
        raise AllocationConflictError("This OTP has already been used or invalidated.")

    attempts = int(alloc.get("otpAttempts", 0))
    max_attempts = int(alloc.get("otpMaxAttempts", OTP_MAX_ATTEMPTS))
    if attempts >= max_attempts:
        raise AllocationConflictError(
            "Maximum OTP attempts exceeded. Click Request Pickup OTP to issue a new OTP."
        )

    expires_at = alloc.get("otpExpiresAt", "")
    now_dt = _now_dt()
    now = now_dt.isoformat()
    atbl = get_allocations_table(allocations_table)
    if not expires_at or now_dt > datetime.fromisoformat(expires_at):
        try:
            atbl.update_item(
                Key={"allocationId": allocation_id},
                UpdateExpression="REMOVE #osld SET #ou = :true, #ua = :now",
                ExpressionAttributeNames={
                    "#osld": "otpSealed",
                    "#ou": "otpUsed",
                    "#oh": "otpHash",
                    "#ua": "updatedAt",
                },
                ExpressionAttributeValues={
                    ":true": True,
                    ":storedHash": stored_hash,
                    ":now": now,
                },
                ConditionExpression="attribute_exists(allocationId) AND #oh = :storedHash",
            )
        except Exception:
            pass
        raise AllocationValidationError(
            "Pickup OTP has expired (5-minute limit). Request a new Pickup OTP."
        )

    candidate_hash = _hash_otp(otp_clean, stored_salt)

    if not hmac.compare_digest(candidate_hash, stored_hash):
        new_attempts = attempts + 1
        try:
            atbl.update_item(
                Key={"allocationId": allocation_id},
                UpdateExpression="SET #oa = :nextAtt, #ua = :now",
                ExpressionAttributeNames={
                    "#oa": "otpAttempts",
                    "#ou": "otpUsed",
                    "#oh": "otpHash",
                    "#vid": "volunteerId",
                    "#ua": "updatedAt",
                },
                ExpressionAttributeValues={
                    ":vid": volunteer_id,
                    ":false": False,
                    ":curAtt": attempts,
                    ":nextAtt": new_attempts,
                    ":storedHash": stored_hash,
                    ":now": now,
                },
                ConditionExpression=(
                    "attribute_exists(allocationId) AND #vid = :vid AND #ou = :false "
                    "AND #oa = :curAtt AND #oh = :storedHash"
                ),
                ReturnValues="ALL_NEW",
            )
        except Exception as exc:
            if is_conditional_check_failed(exc):
                raise AllocationConflictError("OTP verification state changed concurrently.") from exc
            raise
        remaining = max(0, max_attempts - new_attempts)
        if remaining == 0:
            raise AllocationValidationError(
                "Invalid OTP. Maximum attempts reached; request a new Pickup OTP."
            )
        raise AllocationValidationError(
            f"Invalid OTP. {remaining} attempt(s) remaining."
        )

    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=7,
        event_type="OTP_VERIFIED",
        title="OTP verified",
        details=f"Volunteer {vol_name} verified donor's single-use pickup OTP.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="REMOVE #osld SET #ou = :true, #ov = :now, #s = :verified, #tl = :tl, #ua = :now",
            ExpressionAttributeNames={
                "#osld": "otpSealed",
                "#ou": "otpUsed",
                "#ov": "otpVerifiedAt",
                "#oa": "otpAttempts",
                "#om": "otpMaxAttempts",
                "#oh": "otpHash",
                "#s": "status",
                "#vid": "volunteerId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":vid": volunteer_id,
                ":false": False,
                ":true": True,
                ":curStatus": alloc["status"],
                ":verified": "OTP_VERIFIED",
                ":storedHash": stored_hash,
                ":now": now,
                ":tl": new_timeline,
            },
            ConditionExpression=(
                "attribute_exists(allocationId) AND #vid = :vid AND #s = :curStatus "
                "AND #ou = :false AND #oa < #om AND #oh = :storedHash"
            ),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("OTP was already consumed or locked.") from exc
        raise

    for rid in (alloc.get("donorId"), alloc.get("ngoId")):
        _notify_safe(
            recipient_id=rid,
            event_type="OTP_VERIFIED",
            title="Pickup OTP verified",
            message=f"Pickup OTP verified by {vol_name} for \"{alloc.get('donationTitle', '')}\". Collection confirmation unlocked.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def confirm_donor_handover(
    *,
    donor_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Donor explicitly confirms physical handover after OTP verification."""
    donor = _require_role(donor_id, "DONOR", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("donorId") != donor_id:
        raise AllocationForbiddenError("You do not own this donation.")
    if alloc.get("status") != "OTP_VERIFIED" or not alloc.get("otpUsed"):
        raise AllocationConflictError(
            "Donor handover can only be confirmed after the pickup OTP is verified."
        )
    if alloc.get("donorHandoverConfirmedAt"):
        return _sanitize_allocation(alloc, viewer_id=donor_id)

    now = _now_iso()
    donor_name = donor.get("fullName", "Donor")
    event = _timeline_event(
        step=8,
        event_type="DONOR_HANDOVER_CONFIRMED",
        title="Donor handover confirmed",
        details=f"Donor {donor_name} confirmed handing over {alloc.get('allocatedQty')} {alloc.get('donationUnit', 'pieces')}.",
        actor_role="DONOR",
        actor_id=donor_id,
        actor_name=donor_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="SET #dh = :now, #tl = :tl, #ua = :now",
            ExpressionAttributeNames={
                "#dh": "donorHandoverConfirmedAt",
                "#s": "status",
                "#d": "donorId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":donorId": donor_id,
                ":verified": "OTP_VERIFIED",
                ":now": now,
                ":tl": new_timeline,
            },
            ConditionExpression=(
                "attribute_exists(allocationId) AND #d = :donorId AND #s = :verified"
            ),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Allocation status changed concurrently.") from exc
        raise

    for rid in (alloc.get("ngoId"), alloc.get("volunteerId")):
        _notify_safe(
            recipient_id=rid,
            event_type="HANDOVER_CONFIRMED",
            title="Donor confirmed handover",
            message=f"Donor confirmed handover for \"{alloc.get('donationTitle', '')}\". Ready to mark items collected.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=donor_id)


def mark_items_collected(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer marks items collected strictly after successful OTP verification."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can mark items collected.")
    if alloc.get("status") != "OTP_VERIFIED" or not alloc.get("otpUsed"):
        raise AllocationConflictError("OTP verification is required before collection.")

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=9,
        event_type="ITEMS_COLLECTED",
        title="Items collected",
        details=f"{vol_name} collected {alloc.get('allocatedQty')} {alloc.get('donationUnit', 'pieces')} and is in transit to {alloc.get('ngoName')}.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    collected_qty = int(alloc.get("allocatedQty", 0) or 0)
    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="SET #s = :collected, #cq = :cq, #ca = :now, #tl = :tl, #ua = :now",
            ExpressionAttributeNames={
                "#s": "status",
                "#cq": "collectedQty",
                "#ca": "collectedAt",
                "#vid": "volunteerId",
                "#ou": "otpUsed",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":vid": volunteer_id,
                ":verified": "OTP_VERIFIED",
                ":collected": "COLLECTED",
                ":cq": collected_qty,
                ":true": True,
                ":now": now,
                ":tl": new_timeline,
            },
            ConditionExpression=(
                "attribute_exists(allocationId) AND #vid = :vid AND #s = :verified AND #ou = :true"
            ),
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Collection requirements not met or already updated.") from exc
        raise

    for rid in (alloc.get("donorId"), alloc.get("ngoId")):
        _notify_safe(
            recipient_id=rid,
            event_type="ITEMS_COLLECTED",
            title="Donation items collected",
            message=f"{vol_name} collected \"{alloc.get('donationTitle', '')}\" and is delivering to {alloc.get('ngoName')}.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def mark_in_transit(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer updates collected pickup as IN_TRANSIT toward the NGO."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can update transit progress.")
    if alloc.get("status") != "COLLECTED":
        raise AllocationConflictError(
            f"Items must be collected before marking in transit (status: {alloc.get('status')})."
        )

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=9,
        event_type="IN_TRANSIT",
        title="In transit to shelter",
        details=f"{vol_name} is en route to deliver items to {alloc.get('ngoName')}.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    try:
        resp = atbl.update_item(
            Key={"allocationId": allocation_id},
            UpdateExpression="SET #s = :transit, #tl = :tl, #ua = :now",
            ExpressionAttributeNames={
                "#s": "status",
                "#vid": "volunteerId",
                "#tl": "timeline",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":vid": volunteer_id,
                ":collected": "COLLECTED",
                ":transit": "IN_TRANSIT",
                ":now": now,
                ":tl": new_timeline,
            },
            ConditionExpression="attribute_exists(allocationId) AND #vid = :vid AND #s = :collected",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Allocation status changed concurrently.") from exc
        raise

    for rid in (alloc.get("donorId"), alloc.get("ngoId")):
        _notify_safe(
            recipient_id=rid,
            event_type="IN_TRANSIT",
            title="Delivery in transit",
            message=f"{vol_name} is delivering \"{alloc.get('donationTitle', '')}\" to {alloc.get('ngoName')}.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def mark_delivered_to_ngo(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Assigned Volunteer marks delivery dropped off at the NGO."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("Only the assigned volunteer can mark delivery.")
    if alloc.get("status") not in {"COLLECTED", "IN_TRANSIT"}:
        raise AllocationConflictError(
            f"Items must be collected before marking delivered (status: {alloc.get('status')})."
        )

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    event = _timeline_event(
        step=10,
        event_type="DELIVERED_TO_NGO",
        title="Delivered to NGO",
        details=f"{vol_name} dropped off items at {alloc.get('ngoName')}. Awaiting NGO receipt confirmation.",
        actor_role="VOLUNTEER",
        actor_id=volunteer_id,
        actor_name=vol_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    resp = atbl.update_item(
        Key={"allocationId": allocation_id},
        UpdateExpression="SET #s = :delivered, #da = :now, #tl = :tl, #ua = :now",
        ExpressionAttributeNames={
            "#s": "status",
            "#da": "deliveredAt",
            "#vid": "volunteerId",
            "#tl": "timeline",
            "#ua": "updatedAt",
        },
        ExpressionAttributeValues={
            ":vid": volunteer_id,
            ":curStatus": alloc["status"],
            ":delivered": "DELIVERED",
            ":now": now,
            ":tl": new_timeline,
        },
        ConditionExpression="attribute_exists(allocationId) AND #vid = :vid AND #s = :curStatus",
        ReturnValues="ALL_NEW",
    )

    for rid in (alloc.get("donorId"), alloc.get("ngoId")):
        _notify_safe(
            recipient_id=rid,
            event_type="DELIVERED_TO_NGO",
            title="Delivered to NGO",
            message=f"\"{alloc.get('donationTitle', '')}\" reached {alloc.get('ngoName')}.",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(resp["Attributes"], viewer_id=volunteer_id)


def complete_allocation_receipt(
    *,
    ngo_id: str,
    allocation_id: str,
    confirmed_quantity=None,
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Associated NGO confirms receipt, atomically updating allocation, donation delivered count, and linked requirement fulfillment."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("Only the receiving NGO can confirm receipt.")
    if alloc.get("status") != "DELIVERED" or alloc.get("requirementFulfilledRecorded") is True:
        raise AllocationConflictError(
            f"Cannot complete receipt while status is {alloc.get('status')}."
        )

    allocated_qty = int(alloc.get("allocatedQty", 0) or 0)
    if confirmed_quantity is None:
        confirmed_qty = allocated_qty
    else:
        if isinstance(confirmed_quantity, bool):
            raise AllocationValidationError("confirmedQuantity must be a positive integer.")
        try:
            confirmed_qty = int(confirmed_quantity)
        except (TypeError, ValueError) as exc:
            raise AllocationValidationError("confirmedQuantity must be a positive integer.") from exc
        if confirmed_qty <= 0 or confirmed_qty > allocated_qty:
            raise AllocationValidationError(
                f"confirmedQuantity must be between 1 and allocated quantity ({allocated_qty})."
            )

    shortfall_qty = max(0, allocated_qty - confirmed_qty)
    collected_qty = int(alloc.get("collectedQty", allocated_qty) or allocated_qty)
    now = _now_iso()
    ngo_name = ngo.get("fullName") or ngo.get("organizationName") or "NGO"
    qty_detail = (
        f"{confirmed_qty} of {allocated_qty} {alloc.get('donationUnit', 'pieces')} (partial delivery confirmed)"
        if shortfall_qty > 0
        else f"{confirmed_qty} {alloc.get('donationUnit', 'pieces')}"
    )
    event = _timeline_event(
        step=11,
        event_type="DONATION_COMPLETED",
        title="Donation completed",
        details=f"{ngo_name} confirmed receipt of {qty_detail}.",
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    atbl = get_allocations_table(allocations_table)
    dtbl = get_donations_table(donations_table)
    donation = _get_donation_or_404(alloc["donationId"], donations_table=dtbl)
    all_for_don = atbl.query(
        IndexName="donationId-createdAt-index",
        KeyConditionExpression="#d = :did",
        ExpressionAttributeNames={"#d": "donationId"},
        ExpressionAttributeValues={":did": alloc["donationId"]},
    ).get("Items", [])
    terminal_statuses = {"COMPLETED", "REJECTED", "CANCELLED"}
    other_all_done = all(
        row.get("status") in terminal_statuses
        for row in all_for_don
        if row.get("allocationId") != allocation_id
    )
    cur_don_delivered = int(donation.get("quantityDelivered", 0) or 0)
    new_don_delivered = cur_don_delivered + confirmed_qty
    cur_don_status = str(donation.get("status", "ALLOCATED"))
    new_don_status = (
        "COMPLETED"
        if (int(donation.get("quantityAvailable", 0) or 0) == 0 and other_all_done)
        else cur_don_status
    )

    tx_items = [
        {
            "Update": {
                "TableName": ALLOCATIONS_TABLE_NAME,
                "Key": {"allocationId": allocation_id},
                "UpdateExpression": (
                    "SET #s = :completed, #dq = :dq, #sf = :sf, #cq = :cq, "
                    "#rfr = :true, #cma = :now, #tl = :tl, #ua = :now"
                ),
                "ExpressionAttributeNames": {
                    "#s": "status",
                    "#dq": "deliveredQty",
                    "#sf": "shortfallQty",
                    "#cq": "collectedQty",
                    "#rfr": "requirementFulfilledRecorded",
                    "#cma": "completedAt",
                    "#ngo": "ngoId",
                    "#tl": "timeline",
                    "#ua": "updatedAt",
                },
                "ExpressionAttributeValues": {
                    ":ngoId": ngo_id,
                    ":delivered": "DELIVERED",
                    ":completed": "COMPLETED",
                    ":dq": confirmed_qty,
                    ":sf": shortfall_qty,
                    ":cq": collected_qty,
                    ":true": True,
                    ":false": False,
                    ":now": now,
                    ":tl": new_timeline,
                },
                "ConditionExpression": (
                    "attribute_exists(allocationId) AND #ngo = :ngoId "
                    "AND #s = :delivered AND (attribute_not_exists(#rfr) OR #rfr = :false)"
                ),
            }
        },
        {
            "Update": {
                "TableName": DONATIONS_TABLE_NAME,
                "Key": {"donationId": donation["donationId"]},
                "UpdateExpression": "SET #qd = :newDelivered, #s = :newDonStatus, #ua = :now",
                "ExpressionAttributeNames": {
                    "#qd": "quantityDelivered",
                    "#s": "status",
                    "#ua": "updatedAt",
                },
                "ExpressionAttributeValues": {
                    ":curDelivered": cur_don_delivered,
                    ":newDelivered": new_don_delivered,
                    ":curDonStatus": cur_don_status,
                    ":newDonStatus": new_don_status,
                    ":now": now,
                },
                "ConditionExpression": (
                    "attribute_exists(donationId) AND #s = :curDonStatus "
                    "AND (attribute_not_exists(#qd) OR #qd = :curDelivered)"
                ),
            }
        },
    ]

    req_id = str(alloc.get("requirementId") or "").strip()
    if req_id and (requirements_table is not None or ddb_client is None or os.environ.get("AWS_EXECUTION_ENV")):
        rtbl = get_requirements_table(requirements_table)
        req_row = rtbl.get_item(Key={"requirementId": req_id}).get("Item")
        if req_row and req_row.get("ngoId") == ngo_id and req_row.get("status") != "CLOSED":
            req_target = max(0, int(req_row.get("requiredQuantity", 0) or 0))
            cur_fulfilled = int(req_row.get("fulfilledQuantity", req_row.get("receivedQuantity", 0)) or 0)
            new_fulfilled = cur_fulfilled + confirmed_qty
            new_rem = max(0, req_target - new_fulfilled)
            new_excess = max(0, new_fulfilled - req_target)
            cur_committed = int(req_row.get("committedQuantity", 0) or 0)
            new_committed = max(0, cur_committed - allocated_qty)
            new_req_status = (
                "FULFILLED"
                if new_rem == 0
                else ("PAUSED" if req_row.get("status") == "PAUSED" else "ACTIVE")
            )
            req_history = list(req_row.get("quantityHistory") or [])
            req_history.append(
                {
                    "event": "DELIVERY_CONFIRMED",
                    "allocationId": allocation_id,
                    "confirmedQuantity": confirmed_qty,
                    "fulfilledQuantity": new_fulfilled,
                    "receivedQuantity": new_fulfilled,
                    "remainingQuantity": new_rem,
                    "excessQuantity": new_excess,
                    "actorId": ngo_id,
                    "timestamp": now,
                }
            )
            tx_items.append(
                {
                    "Update": {
                        "TableName": REQUIREMENTS_TABLE_NAME,
                        "Key": {"requirementId": req_id},
                        "UpdateExpression": (
                            "SET #fq = :newFulfilled, #rec = :newFulfilled, #rem = :newRem, "
                            "#eq = :newExcess, #cm = :newCommitted, #s = :newReqStatus, #qh = :qh, #ua = :now"
                        ),
                        "ExpressionAttributeNames": {
                            "#n": "ngoId",
                            "#fq": "fulfilledQuantity",
                            "#rec": "receivedQuantity",
                            "#rem": "remainingQuantity",
                            "#eq": "excessQuantity",
                            "#cm": "committedQuantity",
                            "#s": "status",
                            "#qh": "quantityHistory",
                            "#ua": "updatedAt",
                        },
                        "ExpressionAttributeValues": {
                            ":ngoId": ngo_id,
                            ":closedStatus": "CLOSED",
                            ":curFulfilled": cur_fulfilled,
                            ":newFulfilled": new_fulfilled,
                            ":newRem": new_rem,
                            ":newExcess": new_excess,
                            ":newCommitted": new_committed,
                            ":newReqStatus": new_req_status,
                            ":qh": req_history,
                            ":now": now,
                        },
                        "ConditionExpression": (
                            "attribute_exists(requirementId) AND #n = :ngoId "
                            "AND #s <> :closedStatus "
                            "AND (attribute_not_exists(#rec) OR #rec = :curFulfilled)"
                        ),
                    }
                }
            )

    try:
        _transact_write(tx_items, ddb_client=ddb_client)
    except Exception as exc:
        if _is_tx_conflict(exc):
            raise AllocationConflictError("Allocation or linked fulfillment state changed concurrently.") from exc
        raise

    updated_alloc = _get_allocation_or_404(allocation_id, allocations_table=atbl)

    for rid in (alloc.get("donorId"), alloc.get("volunteerId")):
        _notify_safe(
            recipient_id=rid,
            event_type="DONATION_COMPLETED",
            title="Donation delivery completed",
            message=f"{ngo_name} confirmed receipt of {qty_detail} for \"{alloc.get('donationTitle', '')}\". Thank you for delivering warmth!",
            donation_id=alloc["donationId"],
            allocation_id=allocation_id,
            notifications_table=notifications_table,
        )
    return _sanitize_allocation(updated_alloc, viewer_id=ngo_id)


def list_role_allocations(
    *,
    caller_id: str,
    donations_table=None,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """List allocations scoped strictly to the authenticated caller's role and ownership."""
    caller = get_user_by_id(caller_id, table=users_table)
    if not caller or str(caller.get("status", "")).upper() != "ACTIVE":
        raise AllocationForbiddenError("Active account required.")
    role = str(caller.get("role", "")).upper()
    atbl = get_allocations_table(allocations_table)

    if role == "NGO":
        resp = atbl.query(
            IndexName="ngoId-createdAt-index",
            KeyConditionExpression="#n = :uid",
            ExpressionAttributeNames={"#n": "ngoId"},
            ExpressionAttributeValues={":uid": caller_id},
            ScanIndexForward=False,
        )
        return [_sanitize_allocation(r, viewer_id=caller_id) for r in resp.get("Items", [])]

    if role == "VOLUNTEER":
        resp = atbl.query(
            IndexName="volunteerId-createdAt-index",
            KeyConditionExpression="#v = :uid",
            ExpressionAttributeNames={"#v": "volunteerId"},
            ExpressionAttributeValues={":uid": caller_id},
            ScanIndexForward=False,
        )
        return [_sanitize_allocation(r, viewer_id=caller_id) for r in resp.get("Items", [])]

    if role == "DONOR":
        return list_donor_allocations(
            donor_id=caller_id,
            donations_table=donations_table,
            allocations_table=allocations_table,
            users_table=users_table,
        )

    raise AllocationForbiddenError("Unauthorized role.")


def list_donor_allocations(
    *,
    donor_id: str,
    donation_id: str = "",
    donations_table=None,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """List requests and allocations for donations owned by the authenticated donor."""
    _require_role(donor_id, "DONOR", users_table=users_table)
    atbl = get_allocations_table(allocations_table)

    if donation_id:
        donation = _get_donation_or_404(donation_id, donations_table=donations_table)
        if donation.get("donorId") != donor_id:
            raise AllocationForbiddenError("You do not own this donation.")
        resp = atbl.query(
            IndexName="donationId-createdAt-index",
            KeyConditionExpression="#d = :did",
            ExpressionAttributeNames={"#d": "donationId"},
            ExpressionAttributeValues={":did": donation_id},
            ScanIndexForward=False,
        )
        return [_sanitize_allocation(r, viewer_id=donor_id) for r in resp.get("Items", [])]

    dtbl = get_donations_table(donations_table)
    don_resp = dtbl.query(
        IndexName="donorId-createdAt-index",
        KeyConditionExpression="#d = :donorId",
        ExpressionAttributeNames={"#d": "donorId"},
        ExpressionAttributeValues={":donorId": donor_id},
        ScanIndexForward=False,
    )
    items = []
    for d in don_resp.get("Items", []):
        aresp = atbl.query(
            IndexName="donationId-createdAt-index",
            KeyConditionExpression="#d = :did",
            ExpressionAttributeNames={"#d": "donationId"},
            ExpressionAttributeValues={":did": d["donationId"]},
            ScanIndexForward=False,
        )
        for row in aresp.get("Items", []):
            items.append(_sanitize_allocation(row, viewer_id=donor_id))
    items.sort(key=lambda r: r.get("updatedAt", r.get("createdAt", "")), reverse=True)
    return items


def get_donation_tracking(
    *,
    caller_id: str,
    donation_id: str,
    donations_table=None,
    allocations_table=None,
    users_table=None,
    s3_client=None,
) -> dict:
    """Return authorized donation overview, sanitized allocations, and chronological timeline."""
    caller = get_user_by_id(caller_id, table=users_table)
    if not caller or str(caller.get("status", "")).upper() != "ACTIVE":
        raise AllocationForbiddenError("Active account required.")

    donation = _get_donation_or_404(donation_id, donations_table=donations_table)
    atbl = get_allocations_table(allocations_table)
    raw_allocs = atbl.query(
        IndexName="donationId-createdAt-index",
        KeyConditionExpression="#d = :did",
        ExpressionAttributeNames={"#d": "donationId"},
        ExpressionAttributeValues={":did": donation_id},
        ScanIndexForward=True,
    ).get("Items", [])

    is_donor = donation.get("donorId") == caller_id
    role = str(caller.get("role", "")).upper()
    if is_donor:
        visible_allocs = raw_allocs
    elif role == "NGO":
        visible_allocs = [a for a in raw_allocs if a.get("ngoId") == caller_id]
        if not visible_allocs:
            raise AllocationForbiddenError("You are not authorized to track this donation.")
    elif role == "VOLUNTEER":
        visible_allocs = [
            a
            for a in raw_allocs
            if a.get("volunteerId") == caller_id and a.get("status") in ACTIVE_ASSIGNED_STATUSES
        ]
        if not visible_allocs:
            raise AllocationForbiddenError("You are not assigned to this donation.")
    else:
        raise AllocationForbiddenError("Unauthorized access.")

    donor_user = get_user_by_id(donation["donorId"], table=users_table) or {}
    events = [
        _timeline_event(
            step=1,
            event_type="DONATION_SUBMITTED",
            title="Donation submitted",
            details=f"{donation.get('title')} ({donation.get('quantity')} {donation.get('unit')}) listed in {donation.get('city')}.",
            actor_role="DONOR",
            actor_id=donation["donorId"],
            actor_name=donor_user.get("fullName", "Donor"),
            timestamp=donation.get("createdAt", ""),
        )
    ]
    for alloc in visible_allocs:
        for ev in alloc.get("timeline", []):
            ev_copy = dict(ev)
            ev_copy["allocationId"] = alloc["allocationId"]
            ev_copy["ngoName"] = alloc.get("ngoName", "")
            events.append(ev_copy)
    if donation.get("status") == "CANCELLED":
        events.append(
            _timeline_event(
                step=1,
                event_type="DONATION_CANCELLED",
                title="Donation cancelled",
                details="Donor cancelled remaining donation availability.",
                actor_role="DONOR",
                actor_id=donation["donorId"],
                actor_name=donor_user.get("fullName", "Donor"),
                timestamp=donation.get("updatedAt", ""),
            )
        )
    events.sort(key=lambda e: e.get("timestamp", ""))

    don_out = dict(donation)
    don_out["quantity"] = int(don_out.get("quantity", 0) or 0)
    don_out["quantityAvailable"] = int(don_out.get("quantityAvailable", 0) or 0)
    don_out["quantityAllocated"] = int(don_out.get("quantityAllocated", 0) or 0)
    don_out["quantityDelivered"] = int(don_out.get("quantityDelivered", 0) or 0)
    if not is_donor and not any(
        (a.get("ngoId") == caller_id and a.get("status") not in {"REQUESTED", "REJECTED", "CANCELLED"})
        or (a.get("volunteerId") == caller_id and a.get("status") in ACTIVE_ASSIGNED_STATUSES)
        for a in visible_allocs
    ):
        don_out["pickupAddress"] = ""
    _attach_photo_urls_list([don_out], s3_client=s3_client)

    return {
        "donation": don_out,
        "allocations": [_sanitize_allocation(a, viewer_id=caller_id) for a in visible_allocs],
        "timeline": events,
    }


def _query_claimable_allocations(allocations_table=None, limit: int = 80) -> list[dict]:
    """Fetch UNASSIGNED and REASSIGNMENT_REQUIRED allocations via GSI without unbounded table scans."""
    atbl = get_allocations_table(allocations_table)
    by_id: dict[str, dict] = {}
    for st in ("UNASSIGNED", "REASSIGNMENT_REQUIRED"):
        try:
            resp = atbl.query(
                IndexName="assignmentStatus-createdAt-index",
                KeyConditionExpression="#as = :st",
                ExpressionAttributeNames={"#as": "assignmentStatus"},
                ExpressionAttributeValues={":st": st},
                ScanIndexForward=False,
                Limit=limit,
            )
            for row in resp.get("Items", []):
                by_id[row["allocationId"]] = row
        except Exception as exc:
            if _is_index_not_ready_error(exc):
                logger.warning(
                    "GSI assignmentStatus-createdAt-index is temporarily unavailable/backfilling."
                )
                raise AllocationServiceUnavailableError() from exc
            raise
    return list(by_id.values())


def _estimate_workload_and_transport(qty: int, category: str) -> tuple[str, str]:
    if qty >= 20:
        return "Heavy batch (20+ units)", "Van or Truck recommended"
    if qty >= 6 or str(category).lower() == "blankets":
        return "Medium load (6-19 units)", "Car / Hatchback or Van"
    return "Light load (1-5 units)", "Bike, Scooter, or Car"


def list_available_pickups(
    *,
    volunteer_id: str,
    filters: dict | None = None,
    allocations_table=None,
    claims_table=None,
    users_table=None,
) -> dict:
    """Allow an ACTIVE Volunteer to discover claimable pickup tasks without leaking private donor address."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    atbl = get_allocations_table(allocations_table)
    clean_filters = filters or {}

    vol_tasks = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": volunteer_id},
    ).get("Items", [])
    active_count = sum(
        1 for t in vol_tasks if t.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED"})
    )
    vol_avail_status = str(vol.get("volunteerAvailabilityStatus") or "AVAILABLE").upper()
    can_claim = (
        active_count < MAX_VOLUNTEER_CONCURRENT_TASKS and vol_avail_status != "UNAVAILABLE"
    )

    my_claims_by_alloc_ver: dict[tuple[str, int], dict] = {}
    if claims_table is not None or os.environ.get("CLAIMS_TABLE_NAME"):
        from services.claims_repo import get_claims_table

        try:
            ctbl = get_claims_table(claims_table)
            cresp = ctbl.query(
                IndexName="volunteerId-createdAt-index",
                KeyConditionExpression="#v = :uid",
                ExpressionAttributeNames={"#v": "volunteerId"},
                ExpressionAttributeValues={":uid": volunteer_id},
            )
            for crow in cresp.get("Items", []):
                key = (crow.get("allocationId", ""), int(crow.get("assignmentVersion", 0)))
                my_claims_by_alloc_ver[key] = crow
        except Exception:
            pass

    candidates = _query_claimable_allocations(allocations_table=atbl, limit=100)
    vol_coords = parse_coordinates(vol)
    ngo_cache: dict[str, dict] = {}

    city_f = str(clean_filters.get("city", "")).strip().lower()
    cat_f = str(clean_filters.get("category", "")).strip().lower()
    date_f = str(clean_filters.get("pickupDate", "")).strip()
    trans_f = str(clean_filters.get("transport", "")).strip().lower()
    avail_f = str(clean_filters.get("availability", "")).strip().lower()
    max_dist = None
    if clean_filters.get("maxDistanceKm"):
        try:
            max_dist = float(clean_filters["maxDistanceKm"])
        except (TypeError, ValueError):
            max_dist = None

    pickups = []
    for row in candidates:
        if row.get("volunteerId"):
            continue
        if row.get("status") not in CLAIMABLE_ALLOCATION_STATUSES:
            continue
        if str(row.get("assignmentStatus", "")).upper() not in {
            "UNASSIGNED",
            "REASSIGNMENT_REQUIRED",
        }:
            continue

        row_city = str(row.get("city") or row.get("ngoCity") or "").strip()
        row_cat = str(row.get("donationCategory", "")).strip()
        row_date = str(row.get("pickupDate", "")).strip()
        row_avail = str(row.get("pickupAvailability", "")).strip()
        qty = int(row.get("allocatedQty") or row.get("requestedQty") or 0)
        workload_label, transport_req = _estimate_workload_and_transport(qty, row_cat)

        if city_f and city_f not in row_city.lower():
            continue
        if cat_f and cat_f != row_cat.lower():
            continue
        if date_f and row_date != date_f:
            continue
        if trans_f and trans_f not in transport_req.lower():
            continue
        if avail_f and avail_f not in row_avail.lower():
            continue

        nid = row.get("ngoId", "")
        if nid not in ngo_cache:
            ngo_cache[nid] = get_user_by_id(nid, table=users_table) or {}
        ngo_user = ngo_cache[nid]
        ngo_coords = parse_coordinates(ngo_user)
        dist_km = (
            haversine_km(vol_coords[0], vol_coords[1], ngo_coords[0], ngo_coords[1])
            if (vol_coords and ngo_coords)
            else None
        )
        if max_dist is not None and dist_km is not None and dist_km > max_dist:
            continue

        sanitized = _sanitize_allocation(row, viewer_id=volunteer_id)
        sanitized.pop("donorPhone", None)
        sanitized.pop("ngoPhone", None)
        sanitized["pickupAddress"] = ""  # Double-enforced: redacted until NGO approves claim
        sanitized["pickupArea"] = row_city
        sanitized["distanceKm"] = dist_km
        sanitized["estimatedWorkload"] = workload_label
        sanitized["transportRequirement"] = transport_req
        existing_claim = my_claims_by_alloc_ver.get(
            (row["allocationId"], int(row.get("assignmentVersion", 0)))
        )
        sanitized["myClaimId"] = existing_claim.get("claimId", "") if existing_claim else ""
        sanitized["myClaimStatus"] = existing_claim.get("status", "") if existing_claim else ""
        sanitized["eligibleToClaim"] = can_claim and not existing_claim
        pickups.append(sanitized)

    pickups.sort(
        key=lambda p: (
            0 if p.get("assignmentStatus") == "REASSIGNMENT_REQUIRED" else 1,
            p["distanceKm"] if p["distanceKm"] is not None else 999999.0,
            p.get("pickupDate") or "9999-12-31",
            p.get("createdAt", ""),
        )
    )
    return {
        "pickups": pickups,
        "volunteerSummary": {
            "activeAssignments": active_count,
            "maxAssignments": MAX_VOLUNTEER_CONCURRENT_TASKS,
            "availabilityStatus": vol_avail_status,
            "canClaimMore": can_claim,
        },
    }


def get_volunteer_assignment_detail(
    *,
    volunteer_id: str,
    allocation_id: str,
    allocations_table=None,
    users_table=None,
) -> dict:
    """Return a single assignment strictly owned by the authenticated Volunteer."""
    _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("You do not have access to another volunteer's task.")
    return {"allocation": _sanitize_allocation(alloc, viewer_id=volunteer_id)}


def list_volunteer_history(
    *,
    volunteer_id: str,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """Return past completed / delivered / cancelled tasks for the Volunteer."""
    _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    atbl = get_allocations_table(allocations_table)
    resp = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": volunteer_id},
        ScanIndexForward=False,
    )
    history_statuses = {"DELIVERED", "COMPLETED", "CANCELLED"}
    return [
        _sanitize_allocation(row, viewer_id=volunteer_id)
        for row in resp.get("Items", [])
        if row.get("status") in history_statuses
    ]


def list_collection_points(
    *,
    volunteer_id: str,
    city: str = "",
    category: str = "",
    donations_table=None,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """Aggregate collection point inventory by city/area without leaking private donor addresses."""
    _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    dtbl = get_donations_table(donations_table)
    atbl = get_allocations_table(allocations_table)

    all_donations: list[dict] = []
    seen_did: set[str] = set()
    for st in ("AVAILABLE", "ALLOCATED"):
        try:
            resp = dtbl.query(
                IndexName="status-createdAt-index",
                KeyConditionExpression="#s = :st",
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues={":st": st},
                ScanIndexForward=False,
                Limit=80,
            )
            for row in resp.get("Items", []):
                if row["donationId"] not in seen_did:
                    seen_did.add(row["donationId"])
                    all_donations.append(row)
        except Exception:
            if hasattr(dtbl, "scan"):
                resp = dtbl.scan()
                for row in resp.get("Items", []):
                    if row.get("status") in {"AVAILABLE", "ALLOCATED"} and row["donationId"] not in seen_did:
                        seen_did.add(row["donationId"])
                        all_donations.append(row)
                break

    claimable = _query_claimable_allocations(allocations_table=atbl, limit=100)
    my_tasks = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": volunteer_id},
    ).get("Items", [])

    city_f = city.strip().lower()
    cat_f = category.strip().lower()
    by_area: dict[str, dict] = {}

    for d in all_donations:
        d_city = str(d.get("city", "Unspecified")).strip() or "Unspecified"
        d_cat = str(d.get("category", "Other")).strip()
        if city_f and city_f not in d_city.lower():
            continue
        if cat_f and cat_f != d_cat.lower():
            continue
        key = d_city.lower()
        bucket = by_area.setdefault(
            key,
            {
                "collectionPointId": f"area-{key.replace(' ', '-')}",
                "areaName": f"{d_city} Community Hub",
                "city": d_city,
                "categories": set(),
                "availableQuantity": 0,
                "reservedQuantity": 0,
                "collectedQuantity": 0,
                "pickupAvailabilities": set(),
                "openPickupTasksCount": 0,
                "myAssignedTasksCount": 0,
            },
        )
        bucket["categories"].add(d_cat)
        bucket["availableQuantity"] += int(d.get("quantityAvailable", 0))
        bucket["reservedQuantity"] += int(d.get("quantityAllocated", 0))
        if d.get("pickupAvailability"):
            bucket["pickupAvailabilities"].add(str(d["pickupAvailability"]))

    for a in claimable:
        if a.get("volunteerId") or a.get("status") not in CLAIMABLE_ALLOCATION_STATUSES:
            continue
        a_city = str(a.get("city") or "Unspecified").strip() or "Unspecified"
        a_cat = str(a.get("donationCategory", "Other")).strip()
        if city_f and city_f not in a_city.lower():
            continue
        if cat_f and cat_f != a_cat.lower():
            continue
        bucket = by_area.get(a_city.lower())
        if bucket:
            bucket["openPickupTasksCount"] += 1

    for a in my_tasks:
        a_city = str(a.get("city") or "Unspecified").strip() or "Unspecified"
        bucket = by_area.get(a_city.lower())
        if bucket:
            if a.get("status") in {"COLLECTED", "IN_TRANSIT", "DELIVERED", "COMPLETED"}:
                bucket["collectedQuantity"] += int(a.get("allocatedQty", 0))
            elif a.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED"}):
                bucket["myAssignedTasksCount"] += 1

    results = []
    for bucket in by_area.values():
        results.append(
            {
                "collectionPointId": bucket["collectionPointId"],
                "areaName": bucket["areaName"],
                "city": bucket["city"],
                "categories": sorted(bucket["categories"]),
                "availableQuantity": bucket["availableQuantity"],
                "reservedQuantity": bucket["reservedQuantity"],
                "collectedQuantity": bucket["collectedQuantity"],
                "pickupAvailabilities": sorted(bucket["pickupAvailabilities"]),
                "openPickupTasksCount": bucket["openPickupTasksCount"],
                "myAssignedTasksCount": bucket["myAssignedTasksCount"],
            }
        )
    results.sort(key=lambda r: (-r["openPickupTasksCount"], -r["reservedQuantity"], r["city"]))
    return results


def get_volunteer_dashboard(
    *,
    volunteer_id: str,
    donations_table=None,
    allocations_table=None,
    requirements_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Aggregate real dashboard summary metrics for an ACTIVE Volunteer."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    atbl = get_allocations_table(allocations_table)

    pickup_res = list_available_pickups(
        volunteer_id=volunteer_id,
        allocations_table=atbl,
        users_table=users_table,
    )
    my_allocs = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": volunteer_id},
        ScanIndexForward=False,
    ).get("Items", [])

    active_assignments = [
        _sanitize_allocation(a, viewer_id=volunteer_id)
        for a in my_allocs
        if a.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED", "DELIVERED"})
    ]
    pending_collections = [
        a
        for a in active_assignments
        if a.get("status") in {"VOLUNTEER_ASSIGNED", "PICKUP_SCHEDULED", "SCHEDULE_CONFIRMED", "ARRIVING", "VOLUNTEER_ARRIVED", "OTP_VERIFIED", "DELAYED"}
    ]
    deliveries_completed = sum(
        1 for a in my_allocs if a.get("status") in {"DELIVERED", "COMPLETED"}
    )

    vol_city = str(vol.get("city", "")).strip().lower()
    nearby_pickups = [
        p
        for p in pickup_res["pickups"]
        if not vol_city or vol_city in str(p.get("city", "")).lower() or (p.get("distanceKm") is not None and p["distanceKm"] <= 50)
    ]

    recent_notifications: list[dict] = []
    if notifications_table is not None or os.environ.get("AWS_EXECUTION_ENV"):
        from services.notifications_repo import list_user_notifications

        try:
            recent_notifications = list_user_notifications(
                user_id=volunteer_id,
                limit=5,
                notifications_table=notifications_table,
                users_table=users_table,
            ).get("notifications", [])
        except Exception:
            recent_notifications = []

    return {
        "metrics": {
            "availableNearbyCount": len(nearby_pickups),
            "totalAvailablePickupsCount": len(pickup_res["pickups"]),
            "activeAssignmentsCount": len(active_assignments),
            "pendingCollectionsCount": len(pending_collections),
            "deliveriesCompletedCount": deliveries_completed,
            "availabilityStatus": str(vol.get("volunteerAvailabilityStatus") or "AVAILABLE").upper(),
            "maxAssignments": MAX_VOLUNTEER_CONCURRENT_TASKS,
        },
        "nearbyPickups": (nearby_pickups or pickup_res["pickups"])[:5],
        "activeAssignments": active_assignments[:5],
        "recentNotifications": recent_notifications,
    }
