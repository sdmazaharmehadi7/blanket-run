import logging
import os
import re
import uuid
from datetime import datetime, timezone

from services.notifications_repo import create_notification
from services.users_repo import get_user_by_id, is_conditional_check_failed

logger = logging.getLogger(__name__)

REQUIREMENTS_TABLE_NAME = os.environ.get(
    "REQUIREMENTS_TABLE_NAME", "BlanketRun-Requirements"
)
ALLOCATIONS_TABLE_NAME = os.environ.get(
    "ALLOCATIONS_TABLE_NAME", "BlanketRun-Allocations"
)

ALLOWED_CATEGORIES = {"Blankets", "Jackets", "Sweaters", "Winter Clothes", "Other"}
ALLOWED_CONDITIONS = {"New", "Like New", "Gently Used", "Used - Good", "Used - Fair"}
ALLOWED_URGENCIES = {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
ALLOWED_CAPABILITIES = {"FULL_PICKUP", "LOCAL_ONLY", "DROP_OFF_ONLY", "FLEXIBLE"}
EDITABLE_REQUIREMENT_STATUSES = {"ACTIVE", "PAUSED"}
URGENCY_SORT_WEIGHT = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1}


class RequirementForbiddenError(Exception):
    """Raised when caller lacks ACTIVE NGO permission or ownership."""


class RequirementNotFoundError(Exception):
    """Raised when the target NGO requirement does not exist."""


class RequirementValidationError(Exception):
    """Raised when requirement input fields are invalid."""


class RequirementConflictError(Exception):
    """Raised on invalid status transitions or quantity conflicts."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_requirements_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(REQUIREMENTS_TABLE_NAME)


def _require_active_ngo(user_id: str, users_table=None) -> dict:
    caller = get_user_by_id(user_id, table=users_table)
    if (
        not caller
        or str(caller.get("role", "")).upper() != "NGO"
        or str(caller.get("status", "")).upper() != "ACTIVE"
    ):
        raise RequirementForbiddenError("Active verified NGO account required.")
    return caller


def _validate_requirement_fields(payload: dict, *, partial: bool = False) -> dict:
    if not isinstance(payload, dict) or not payload:
        raise RequirementValidationError("Request body must be a non-empty JSON object.")

    cleaned: dict = {}

    if not partial or "category" in payload:
        cat = str(payload.get("category", "")).strip()
        if cat not in ALLOWED_CATEGORIES:
            raise RequirementValidationError(
                f"Category must be one of: {', '.join(sorted(ALLOWED_CATEGORIES))}."
            )
        cleaned["category"] = cat

    if not partial or "itemName" in payload:
        name = str(payload.get("itemName", "")).strip()
        if len(name) < 2 or len(name) > 120:
            raise RequirementValidationError("Item name must be 2 to 120 characters.")
        cleaned["itemName"] = name

    if not partial or "requiredQuantity" in payload:
        qty_raw = payload.get("requiredQuantity")
        if isinstance(qty_raw, bool) or not isinstance(qty_raw, (int, float)) or int(qty_raw) != qty_raw:
            raise RequirementValidationError("requiredQuantity must be a positive integer.")
        qty = int(qty_raw)
        if qty < 1 or qty > 50000:
            raise RequirementValidationError("requiredQuantity must be between 1 and 50,000.")
        cleaned["requiredQuantity"] = qty

    if not partial or "minCondition" in payload:
        cond = str(payload.get("minCondition", "Used - Good")).strip()
        if cond not in ALLOWED_CONDITIONS:
            raise RequirementValidationError(
                f"minCondition must be one of: {', '.join(sorted(ALLOWED_CONDITIONS))}."
            )
        cleaned["minCondition"] = cond

    if not partial or "urgency" in payload:
        urg = str(payload.get("urgency", "MEDIUM")).strip().upper()
        if urg not in ALLOWED_URGENCIES:
            raise RequirementValidationError(
                f"urgency must be one of: {', '.join(sorted(ALLOWED_URGENCIES))}."
            )
        cleaned["urgency"] = urg

    if "requiredByDate" in payload:
        date_val = str(payload.get("requiredByDate") or "").strip()
        if date_val and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_val):
            raise RequirementValidationError("requiredByDate must be YYYY-MM-DD.")
        cleaned["requiredByDate"] = date_val

    if not partial or "city" in payload:
        city = str(payload.get("city", "")).strip()
        if len(city) < 2 or len(city) > 80:
            raise RequirementValidationError("city must be 2 to 80 characters.")
        cleaned["city"] = city

    if "serviceRadiusKm" in payload:
        rad_raw = payload.get("serviceRadiusKm")
        if isinstance(rad_raw, bool) or not isinstance(rad_raw, (int, float)) or rad_raw < 1 or rad_raw > 500:
            raise RequirementValidationError("serviceRadiusKm must be between 1 and 500.")
        cleaned["serviceRadiusKm"] = int(rad_raw)

    if not partial or "pickupCapability" in payload:
        cap = str(payload.get("pickupCapability", "FULL_PICKUP")).strip().upper()
        if cap not in ALLOWED_CAPABILITIES:
            raise RequirementValidationError(
                f"pickupCapability must be one of: {', '.join(sorted(ALLOWED_CAPABILITIES))}."
            )
        cleaned["pickupCapability"] = cap

    if "allowPartial" in payload:
        ap = payload.get("allowPartial")
        if not isinstance(ap, bool):
            raise RequirementValidationError("allowPartial must be a boolean.")
        cleaned["allowPartial"] = ap
    elif not partial:
        cleaned["allowPartial"] = True

    if "description" in payload:
        desc = str(payload.get("description") or "").strip()
        if len(desc) > 500:
            raise RequirementValidationError("description cannot exceed 500 characters.")
        cleaned["description"] = desc
    elif not partial:
        cleaned["description"] = ""

    for coord_field, lo, hi in (("latitude", -90.0, 90.0), ("longitude", -180.0, 180.0)):
        if coord_field in payload and payload.get(coord_field) not in (None, ""):
            try:
                cval = float(payload[coord_field])
            except (TypeError, ValueError) as exc:
                raise RequirementValidationError(f"{coord_field} must be numeric.") from exc
            if cval < lo or cval > hi:
                raise RequirementValidationError(f"{coord_field} must be between {lo} and {hi}.")
            cleaned[coord_field] = str(cval)

    if partial and "status" in payload:
        st = str(payload.get("status") or "").strip().upper()
        if st not in EDITABLE_REQUIREMENT_STATUSES:
            raise RequirementValidationError("Requirement status can only be set to ACTIVE or PAUSED.")
        cleaned["status"] = st

    if not cleaned:
        raise RequirementValidationError("No valid fields provided for update.")
    return cleaned


def _enrich_requirement(item: dict) -> dict:
    row = dict(item)
    required = max(0, int(row.get("requiredQuantity", 0) or 0))
    fulfilled = max(0, int(row.get("fulfilledQuantity", row.get("receivedQuantity", 0)) or 0))
    remaining = max(0, required - fulfilled) if row.get("status") != "CLOSED" else 0
    committed = max(0, int(row.get("committedQuantity", 0) or 0))
    pct = round(min(100.0, (fulfilled / required) * 100.0), 1) if required > 0 else 0.0
    row["requiredQuantity"] = required
    row["fulfilledQuantity"] = fulfilled
    row["receivedQuantity"] = fulfilled
    row["remainingQuantity"] = remaining
    row["committedQuantity"] = committed
    row["fulfillmentPercentage"] = pct
    return row


def list_ngo_requirements(
    *,
    ngo_id: str,
    requirements_table=None,
    users_table=None,
) -> list[dict]:
    _require_active_ngo(ngo_id, users_table=users_table)
    tbl = get_requirements_table(requirements_table)
    resp = tbl.query(
        IndexName="ngoId-createdAt-index",
        KeyConditionExpression="#n = :ngoId",
        ExpressionAttributeNames={"#n": "ngoId"},
        ExpressionAttributeValues={":ngoId": ngo_id},
        ScanIndexForward=False,
    )
    return [_enrich_requirement(r) for r in resp.get("Items", [])]


def create_ngo_requirement(
    *,
    ngo_id: str,
    payload: dict,
    requirements_table=None,
    users_table=None,
) -> dict:
    ngo = _require_active_ngo(ngo_id, users_table=users_table)
    merged = dict(payload or {})
    if "city" not in merged and ngo.get("city"):
        merged["city"] = ngo["city"]
    if "serviceRadiusKm" not in merged and ngo.get("serviceRadiusKm"):
        merged["serviceRadiusKm"] = int(float(ngo["serviceRadiusKm"]))
    if "pickupCapability" not in merged and ngo.get("pickupCapability"):
        merged["pickupCapability"] = ngo["pickupCapability"]

    cleaned = _validate_requirement_fields(merged, partial=False)
    now = _now_iso()
    item = {
        "requirementId": str(uuid.uuid4()),
        "ngoId": ngo_id,
        "category": cleaned["category"],
        "itemName": cleaned["itemName"],
        "requiredQuantity": cleaned["requiredQuantity"],
        "fulfilledQuantity": 0,
        "receivedQuantity": 0,
        "remainingQuantity": cleaned["requiredQuantity"],
        "committedQuantity": 0,
        "minCondition": cleaned["minCondition"],
        "urgency": cleaned["urgency"],
        "requiredByDate": cleaned.get("requiredByDate", ""),
        "city": cleaned["city"],
        "serviceRadiusKm": cleaned.get("serviceRadiusKm", 50),
        "pickupCapability": cleaned["pickupCapability"],
        "allowPartial": cleaned["allowPartial"],
        "description": cleaned.get("description", ""),
        "status": "ACTIVE",
        "createdAt": now,
        "updatedAt": now,
    }
    for coord in ("latitude", "longitude"):
        if coord in cleaned:
            item[coord] = cleaned[coord]
        elif ngo.get(coord):
            item[coord] = str(ngo[coord])

    tbl = get_requirements_table(requirements_table)
    tbl.put_item(
        Item=item,
        ConditionExpression="attribute_not_exists(requirementId)",
    )
    return _enrich_requirement(item)


def _get_allocations_table_optional(allocations_table=None):
    if allocations_table is not None:
        return allocations_table
    if not os.environ.get("AWS_EXECUTION_ENV"):
        return None
    import boto3

    return boto3.resource("dynamodb").Table(ALLOCATIONS_TABLE_NAME)


def _flag_affected_allocations(
    *,
    ngo: dict,
    existing_req: dict,
    updated_req: dict,
    allocations_table=None,
    notifications_table=None,
):
    """Flag claimed/in-transit linked allocations when an NGO changes or closes a requirement without altering collected stock."""
    atbl = _get_allocations_table_optional(allocations_table)
    if atbl is None:
        return []

    req_id = existing_req["requirementId"]
    ngo_id = existing_req["ngoId"]
    try:
        resp = atbl.query(
            IndexName="ngoId-createdAt-index",
            KeyConditionExpression="#n = :uid",
            ExpressionAttributeNames={"#n": "ngoId"},
            ExpressionAttributeValues={":uid": ngo_id},
        )
        linked = [
            a
            for a in resp.get("Items", [])
            if a.get("requirementId") == req_id
            and a.get("status") not in {"COMPLETED", "CANCELLED", "REJECTED"}
        ]
    except Exception:
        return []

    if not linked:
        return []

    closed_or_paused = updated_req.get("status") in {"CLOSED", "PAUSED"}
    excess_qty = int(updated_req.get("excessQuantity", 0))
    scope_changed = (
        updated_req.get("category") != existing_req.get("category")
        or updated_req.get("city") != existing_req.get("city")
        or updated_req.get("requiredQuantity", 0) < existing_req.get("requiredQuantity", 0)
        or excess_qty > 0
    )
    if not (closed_or_paused or scope_changed):
        return []

    note = (
        f"Requirement \"{updated_req.get('itemName', '')}\" updated to {updated_req.get('requiredQuantity', 0)} "
        f"({updated_req.get('status')}, excess: {excess_qty})."
    )
    now = _now_iso()
    ngo_name = ngo.get("fullName") or "NGO"
    flagged = []
    remaining_excess = excess_qty
    for alloc in linked:
        ev_type = "REQUIREMENT_CHANGED_EXCESS" if remaining_excess > 0 else "REQUIREMENT_UPDATED"
        alloc_excess = min(remaining_excess, int(alloc.get("allocatedQty", 0))) if remaining_excess > 0 else 0
        if remaining_excess > 0:
            remaining_excess -= alloc_excess
        decision_status = "PENDING_INTERVENTION" if alloc_excess > 0 else "INFO_ONLY"
        ev = {
            "step": 4,
            "eventType": ev_type,
            "title": (
                f"Excess inventory flagged ({alloc_excess} units)"
                if alloc_excess > 0
                else "Linked requirement updated"
            ),
            "details": note,
            "actorRole": "NGO",
            "actorId": ngo_id,
            "actorName": ngo_name,
            "timestamp": now,
        }
        new_tl = list(alloc.get("timeline", [])) + [ev]
        try:
            atbl.update_item(
                Key={"allocationId": alloc["allocationId"]},
                UpdateExpression="SET #rf = :true, #rcn = :note, #eq = :exQty, #eds = :eds, #tl = :tl, #ua = :now",
                ExpressionAttributeNames={
                    "#rf": "requirementReviewFlag",
                    "#rcn": "requirementChangeNote",
                    "#eq": "excessQuantity",
                    "#eds": "excessDecisionStatus",
                    "#tl": "timeline",
                    "#ua": "updatedAt",
                    "#s": "status",
                },
                ExpressionAttributeValues={
                    ":true": True,
                    ":note": note,
                    ":exQty": alloc_excess,
                    ":eds": decision_status,
                    ":tl": new_tl,
                    ":now": now,
                    ":curStatus": alloc["status"],
                },
                ConditionExpression="attribute_exists(allocationId) AND #s = :curStatus",
            )
            flagged.append(alloc["allocationId"])
        except Exception:
            continue

        for rid in (ngo_id, alloc.get("volunteerId")):
            if not rid:
                continue
            try:
                create_notification(
                    recipient_id=rid,
                    event_type=ev_type,
                    title=(
                        "Intervention required: excess collected stock"
                        if alloc_excess > 0
                        else "Requirement update affects active task"
                    ),
                    message=note,
                    donation_id=alloc["donationId"],
                    allocation_id=alloc["allocationId"],
                    notifications_table=notifications_table,
                )
            except Exception:
                logger.warning("Failed sending requirement change notification.", exc_info=True)
    return flagged


def update_ngo_requirement(
    *,
    ngo_id: str,
    requirement_id: str,
    payload: dict,
    requirements_table=None,
    users_table=None,
    allocations_table=None,
    notifications_table=None,
) -> dict:
    ngo = _require_active_ngo(ngo_id, users_table=users_table)
    tbl = get_requirements_table(requirements_table)
    existing = tbl.get_item(Key={"requirementId": requirement_id}).get("Item")
    if not existing:
        raise RequirementNotFoundError("NGO requirement not found.")
    if existing.get("ngoId") != ngo_id:
        raise RequirementForbiddenError("You do not own this requirement.")
    if existing.get("status") == "CLOSED":
        raise RequirementConflictError(
            "Cannot modify a CLOSED requirement."
        )

    cleaned = _validate_requirement_fields(payload, partial=True)
    now = _now_iso()
    if "requiredQuantity" in cleaned:
        fulfilled = int(existing.get("fulfilledQuantity", existing.get("receivedQuantity", 0)) or 0)
        committed = int(existing.get("committedQuantity", 0) or 0)
        cleaned["fulfilledQuantity"] = fulfilled
        cleaned["receivedQuantity"] = fulfilled
        cleaned["remainingQuantity"] = max(0, cleaned["requiredQuantity"] - fulfilled)
        cleaned["excessQuantity"] = max(0, (fulfilled + committed) - cleaned["requiredQuantity"])
        if cleaned["remainingQuantity"] == 0 and cleaned.get("status", existing.get("status")) != "PAUSED":
            cleaned["status"] = "FULFILLED"
        elif cleaned["remainingQuantity"] > 0 and existing.get("status") == "FULFILLED":
            cleaned["status"] = "ACTIVE"

    history = list(existing.get("quantityHistory") or [])
    history.append(
        {
            "event": "REQUIREMENT_UPDATED",
            "requiredQuantity": cleaned.get("requiredQuantity", int(existing.get("requiredQuantity", 0))),
            "fulfilledQuantity": int(existing.get("fulfilledQuantity", existing.get("receivedQuantity", 0)) or 0),
            "receivedQuantity": int(existing.get("fulfilledQuantity", existing.get("receivedQuantity", 0)) or 0),
            "remainingQuantity": cleaned.get("remainingQuantity", int(existing.get("remainingQuantity", 0))),
            "excessQuantity": cleaned.get("excessQuantity", int(existing.get("excessQuantity", 0))),
            "actorId": ngo_id,
            "timestamp": now,
        }
    )
    cleaned["quantityHistory"] = history
    cleaned["updatedAt"] = now
    expr_names = {"#n": "ngoId"}
    expr_values = {":ngoId": ngo_id}
    clauses = []
    for idx, (k, v) in enumerate(cleaned.items()):
        nt, vt = f"#f{idx}", f":v{idx}"
        expr_names[nt] = k
        expr_values[vt] = v
        clauses.append(f"{nt} = {vt}")

    try:
        resp = tbl.update_item(
            Key={"requirementId": requirement_id},
            UpdateExpression="SET " + ", ".join(clauses),
            ExpressionAttributeNames=expr_names,
            ExpressionAttributeValues=expr_values,
            ConditionExpression="attribute_exists(requirementId) AND #n = :ngoId",
            ReturnValues="ALL_NEW",
        )
        updated_req = resp["Attributes"]
        _flag_affected_allocations(
            ngo=ngo,
            existing_req=existing,
            updated_req=updated_req,
            allocations_table=allocations_table,
            notifications_table=notifications_table,
        )
        return _enrich_requirement(updated_req)
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise RequirementConflictError("Requirement updated concurrently.") from exc
        raise


def close_ngo_requirement(
    *,
    ngo_id: str,
    requirement_id: str,
    requirements_table=None,
    users_table=None,
    allocations_table=None,
    notifications_table=None,
) -> dict:
    ngo = _require_active_ngo(ngo_id, users_table=users_table)
    tbl = get_requirements_table(requirements_table)
    existing = tbl.get_item(Key={"requirementId": requirement_id}).get("Item")
    if not existing:
        raise RequirementNotFoundError("NGO requirement not found.")
    if existing.get("ngoId") != ngo_id:
        raise RequirementForbiddenError("You do not own this requirement.")
    if existing.get("status") == "CLOSED":
        return existing

    # Allow reducing/reopening fulfilled requirements only if edited, and always flag excess cleanly

    now = _now_iso()
    try:
        resp = tbl.update_item(
            Key={"requirementId": requirement_id},
            UpdateExpression="SET #s = :closed, #rem = :zero, #ua = :now",
            ExpressionAttributeNames={
                "#s": "status",
                "#rem": "remainingQuantity",
                "#ua": "updatedAt",
                "#n": "ngoId",
            },
            ExpressionAttributeValues={
                ":closed": "CLOSED",
                ":zero": 0,
                ":now": now,
                ":ngoId": ngo_id,
            },
            ConditionExpression="attribute_exists(requirementId) AND #n = :ngoId",
            ReturnValues="ALL_NEW",
        )
        closed_req = resp["Attributes"]
        _flag_affected_allocations(
            ngo=ngo,
            existing_req=existing,
            updated_req=closed_req,
            allocations_table=allocations_table,
            notifications_table=notifications_table,
        )
        return _enrich_requirement(closed_req)
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise RequirementConflictError("Requirement updated concurrently.") from exc
        raise


def list_active_shelter_needs(
    *,
    caller_id: str,
    city: str = "",
    category: str = "",
    limit: int = 50,
    requirements_table=None,
    users_table=None,
) -> list[dict]:
    """List active shelter requirements for ACTIVE volunteers without exposing private NGO contacts."""
    caller = get_user_by_id(caller_id, table=users_table)
    if not caller or str(caller.get("status", "")).upper() != "ACTIVE":
        raise RequirementForbiddenError("Active account required.")
    if str(caller.get("role", "")).upper() not in {"VOLUNTEER", "NGO", "DONOR", "ADMIN"}:
        raise RequirementForbiddenError("Unauthorized role.")

    rtbl = get_requirements_table(requirements_table)
    max_limit = max(1, min(100, int(limit or 50)))
    raw_items: list[dict] = []

    if category and category.strip() in ALLOWED_CATEGORIES:
        resp = rtbl.query(
            IndexName="category-status-index",
            KeyConditionExpression="#c = :cat AND #s = :st",
            ExpressionAttributeNames={"#c": "category", "#s": "status"},
            ExpressionAttributeValues={":cat": category.strip(), ":st": "ACTIVE"},
            Limit=max_limit * 2,
        )
        raw_items = resp.get("Items", [])
    else:
        for cat in sorted(ALLOWED_CATEGORIES):
            try:
                resp = rtbl.query(
                    IndexName="category-status-index",
                    KeyConditionExpression="#c = :cat AND #s = :st",
                    ExpressionAttributeNames={"#c": "category", "#s": "status"},
                    ExpressionAttributeValues={":cat": cat, ":st": "ACTIVE"},
                    Limit=max_limit,
                )
                raw_items.extend(resp.get("Items", []))
            except Exception:
                continue

    city_filter = city.strip().lower()
    ngo_cache: dict[str, dict] = {}
    out: list[dict] = []

    for r in raw_items:
        if r.get("status") != "ACTIVE" or int(r.get("remainingQuantity", 0)) <= 0:
            continue
        if city_filter and city_filter not in str(r.get("city", "")).lower():
            continue
        nid = r.get("ngoId", "")
        if nid not in ngo_cache:
            ngo_cache[nid] = get_user_by_id(nid, table=users_table) or {}
        ngo = ngo_cache[nid]
        out.append(
            {
                "requirementId": r["requirementId"],
                "ngoId": nid,
                "ngoName": ngo.get("fullName", "Verified Shelter"),
                "category": r.get("category", ""),
                "itemName": r.get("itemName", ""),
                "requiredQuantity": int(r.get("requiredQuantity", 0)),
                "fulfilledQuantity": int(r.get("fulfilledQuantity", r.get("receivedQuantity", 0)) or 0),
                "receivedQuantity": int(r.get("fulfilledQuantity", r.get("receivedQuantity", 0)) or 0),
                "remainingQuantity": int(r.get("remainingQuantity", 0)),
                "committedQuantity": int(r.get("committedQuantity", 0) or 0),
                "fulfillmentPercentage": round(
                    min(
                        100.0,
                        (
                            int(r.get("fulfilledQuantity", r.get("receivedQuantity", 0)) or 0)
                            / max(1, int(r.get("requiredQuantity", 0) or 0))
                        )
                        * 100.0,
                    ),
                    1,
                )
                if int(r.get("requiredQuantity", 0) or 0) > 0
                else 0.0,
                "minCondition": r.get("minCondition", ""),
                "urgency": r.get("urgency", "MEDIUM"),
                "requiredByDate": r.get("requiredByDate", ""),
                "city": r.get("city", ngo.get("city", "")),
                "pickupCapability": r.get("pickupCapability", ngo.get("pickupCapability", "")),
                "serviceRadiusKm": int(r.get("serviceRadiusKm", 25)),
                "description": r.get("description", ""),
            }
        )

    out.sort(
        key=lambda row: (
            -URGENCY_SORT_WEIGHT.get(str(row.get("urgency", "")).upper(), 0),
            -int(row.get("remainingQuantity", 0)),
            row.get("requiredByDate") or "9999-12-31",
        )
    )
    return out[:max_limit]
