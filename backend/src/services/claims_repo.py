import logging
import os
import re

from matching.matching_filters import haversine_km, parse_coordinates
from services.allocations_repo import (
    ACTIVE_ASSIGNED_STATUSES,
    ALLOCATIONS_TABLE_NAME,
    CLAIMABLE_ALLOCATION_STATUSES,
    MAX_VOLUNTEER_CONCURRENT_TASKS,
    AllocationConflictError,
    AllocationForbiddenError,
    AllocationNotFoundError,
    AllocationValidationError,
    _get_allocation_or_404,
    _is_tx_conflict,
    _notify_safe,
    _now_iso,
    _require_role,
    _sanitize_allocation,
    _timeline_event,
    _transact_write,
    get_allocations_table,
)
from services.users_repo import get_user_by_id, is_conditional_check_failed

logger = logging.getLogger(__name__)

CLAIMS_TABLE_NAME = os.environ.get(
    "CLAIMS_TABLE_NAME", "BlanketRun-VolunteerClaims"
)
CLAIM_STATUSES = {"PENDING", "APPROVED", "REJECTED", "NOT_SELECTED", "WITHDRAWN"}


def get_claims_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(CLAIMS_TABLE_NAME)


def _count_volunteer_active_tasks(volunteer_id: str, allocations_table=None) -> tuple[int, list[dict]]:
    atbl = get_allocations_table(allocations_table)
    tasks = atbl.query(
        IndexName="volunteerId-createdAt-index",
        KeyConditionExpression="#v = :uid",
        ExpressionAttributeNames={"#v": "volunteerId"},
        ExpressionAttributeValues={":uid": volunteer_id},
    ).get("Items", [])
    other_active = [
        t
        for t in tasks
        if t.get("status") in (ACTIVE_ASSIGNED_STATUSES - {"COMPLETED"})
    ]
    return len(other_active), other_active


def _mark_remaining_claims_not_selected(
    *,
    allocation_id: str,
    approved_claim_id: str,
    ngo_id: str,
    donation_id: str,
    donation_title: str,
    ngo_name: str,
    expected_ver: int,
    claims_table=None,
    notifications_table=None,
) -> int:
    """Paginate remaining PENDING claims on an allocation and mark them NOT_SELECTED idempotently."""
    ctbl = get_claims_table(claims_table)
    now = _now_iso()
    updated_count = 0
    query_kwargs = {
        "IndexName": "allocationId-createdAt-index",
        "KeyConditionExpression": "#a = :aid",
        "ExpressionAttributeNames": {"#a": "allocationId"},
        "ExpressionAttributeValues": {":aid": allocation_id},
    }
    while True:
        resp = ctbl.query(**query_kwargs)
        for row in resp.get("Items", []):
            cid = row.get("claimId", "")
            if not cid or cid == approved_claim_id or row.get("status") != "PENDING":
                continue
            try:
                ctbl.update_item(
                    Key={"claimId": cid},
                    UpdateExpression="SET #cs = :notSel, #rvBy = :ngoId, #rvAt = :now, #ua = :now",
                    ExpressionAttributeNames={
                        "#cs": "status",
                        "#rvBy": "reviewedBy",
                        "#rvAt": "reviewedAt",
                        "#ua": "updatedAt",
                    },
                    ExpressionAttributeValues={
                        ":pending": "PENDING",
                        ":notSel": "NOT_SELECTED",
                        ":ngoId": ngo_id,
                        ":now": now,
                    },
                    ConditionExpression="attribute_exists(claimId) AND #cs = :pending",
                    ReturnValues="ALL_NEW",
                )
                updated_count += 1
                _notify_safe(
                    recipient_id=row.get("volunteerId", ""),
                    event_type="CLAIM_NOT_SELECTED",
                    title="Pickup assigned to another volunteer",
                    message=(
                        f"{ngo_name} selected another volunteer for \"{donation_title}\". "
                        "Explore other available pickup tasks."
                    ),
                    donation_id=donation_id,
                    allocation_id=allocation_id,
                    notification_id=f"claim-notsel-{cid}-v{expected_ver}",
                    notifications_table=notifications_table,
                )
            except Exception as exc:
                if is_conditional_check_failed(exc):
                    continue
                logger.warning("Failed marking claim %s NOT_SELECTED.", cid, exc_info=True)
        lk = resp.get("LastEvaluatedKey")
        if not lk:
            break
        query_kwargs["ExclusiveStartKey"] = lk
    return updated_count


def submit_volunteer_claim(
    *,
    volunteer_id: str,
    allocation_id: str,
    payload: dict | None = None,
    allocations_table=None,
    claims_table=None,
    users_table=None,
    notifications_table=None,
) -> tuple[dict, bool]:
    """ACTIVE Volunteer submits a PENDING claim (not an assignment or stock reservation)."""
    vol = _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    avail_state = str(vol.get("volunteerAvailabilityStatus") or "AVAILABLE").upper()
    if avail_state == "UNAVAILABLE":
        raise AllocationConflictError(
            "You are currently marked UNAVAILABLE. Update your availability before submitting claims."
        )

    alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
    if alloc.get("volunteerId") or str(alloc.get("assignmentStatus", "UNASSIGNED")).upper() not in {
        "UNASSIGNED",
        "REASSIGNMENT_REQUIRED",
    }:
        raise AllocationConflictError(
            "This pickup task already has an assigned volunteer.",
            code="ALLOCATION_ALREADY_ASSIGNED",
        )
    if alloc.get("status") not in CLAIMABLE_ALLOCATION_STATUSES:
        raise AllocationConflictError(
            f"This allocation is not open for volunteer claims (status: {alloc.get('status')})."
        )

    active_count, other_active = _count_volunteer_active_tasks(
        volunteer_id, allocations_table=allocations_table
    )
    if active_count >= MAX_VOLUNTEER_CONCURRENT_TASKS:
        raise AllocationConflictError(
            "You have reached the maximum active assignments (3). Complete or release a task first."
        )
    if alloc.get("pickupDate") and alloc.get("pickupTimeWindow"):
        for t in other_active:
            if (
                t.get("pickupDate") == alloc.get("pickupDate")
                and t.get("pickupTimeWindow") == alloc.get("pickupTimeWindow")
            ):
                raise AllocationConflictError(
                    "You already have an approved pickup scheduled in that exact time slot."
                )

    clean_payload = payload or {}
    notes = str(clean_payload.get("notes") or clean_payload.get("message") or "").strip()
    if len(notes) > 400:
        raise AllocationValidationError("Claim note cannot exceed 400 characters.")
    raw_cid = str(clean_payload.get("clientRequestId") or "").strip()
    clean_req_id = re.sub(r"[^a-zA-Z0-9_-]", "", raw_cid)[:64] if raw_cid else ""

    expected_ver = int(alloc.get("assignmentVersion", 0))
    claim_id = f"{allocation_id}__v{expected_ver}__{volunteer_id}"
    ctbl = get_claims_table(claims_table)

    existing = ctbl.get_item(Key={"claimId": claim_id}).get("Item")
    if existing:
        if (
            existing.get("status") == "PENDING"
            and clean_req_id
            and existing.get("clientRequestId") == clean_req_id
        ):
            return existing, False
        raise AllocationConflictError(
            "You have already submitted a claim for this pickup task.",
            code="DUPLICATE_CLAIM",
        )

    now = _now_iso()
    vol_name = vol.get("fullName", "Volunteer")
    item = {
        "claimId": claim_id,
        "allocationId": allocation_id,
        "assignmentVersion": expected_ver,
        "donationId": alloc["donationId"],
        "donationTitle": alloc.get("donationTitle", ""),
        "donationCategory": alloc.get("donationCategory", ""),
        "donationUnit": alloc.get("donationUnit", "pieces"),
        "allocatedQty": int(alloc.get("allocatedQty") or alloc.get("requestedQty") or 0),
        "city": alloc.get("city", ""),
        "pickupArea": alloc.get("city") or alloc.get("ngoCity", ""),
        "pickupDate": alloc.get("pickupDate", ""),
        "pickupTimeWindow": alloc.get("pickupTimeWindow", ""),
        "pickupAvailability": alloc.get("pickupAvailability", ""),
        "ngoId": alloc["ngoId"],
        "ngoName": alloc.get("ngoName", "Verified NGO"),
        "ngoCity": alloc.get("ngoCity", ""),
        "volunteerId": volunteer_id,
        "volunteerName": vol_name,
        "volunteerCity": vol.get("city", ""),
        "volunteerTransportType": vol.get("transportType") or vol.get("transportAvailability", ""),
        "volunteerTransportAvailability": vol.get("transportAvailability", ""),
        "volunteerCarryingCapacity": vol.get("carryingCapacity", ""),
        "volunteerAvailability": vol.get("availability", ""),
        "volunteerAvailabilityStatus": avail_state,
        "volunteerSkills": vol.get("skills", ""),
        "notes": notes,
        "clientRequestId": clean_req_id,
        "status": "PENDING",
        "rejectionReason": "",
        "reviewedBy": "",
        "reviewedAt": "",
        "createdAt": now,
        "updatedAt": now,
    }

    try:
        ctbl.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(claimId)",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            cur = ctbl.get_item(Key={"claimId": claim_id}).get("Item") or {}
            if cur.get("status") == "PENDING" and clean_req_id and cur.get("clientRequestId") == clean_req_id:
                return cur, False
            raise AllocationConflictError(
                "You have already submitted a claim for this pickup task.",
                code="DUPLICATE_CLAIM",
            ) from exc
        raise

    _notify_safe(
        recipient_id=alloc["ngoId"],
        event_type="VOLUNTEER_CLAIM_SUBMITTED",
        title="New volunteer claim pending review",
        message=(
            f"{vol_name} submitted a claim to pick up {item['allocatedQty']} "
            f"{item['donationUnit']} of \"{item['donationTitle']}\"."
        ),
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notification_id=f"claim-sub-{claim_id}",
        notifications_table=notifications_table,
    )
    return item, True


def list_volunteer_claims(
    *,
    volunteer_id: str,
    status_filter: str = "",
    claims_table=None,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """List claims submitted by the authenticated ACTIVE Volunteer across all lifecycle statuses."""
    _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    ctbl = get_claims_table(claims_table)
    clean_status = status_filter.strip().upper()

    rows = []
    query_kwargs = {
        "IndexName": "volunteerId-createdAt-index",
        "KeyConditionExpression": "#v = :uid",
        "ExpressionAttributeNames": {"#v": "volunteerId"},
        "ExpressionAttributeValues": {":uid": volunteer_id},
        "ScanIndexForward": False,
    }
    while True:
        resp = ctbl.query(**query_kwargs)
        for row in resp.get("Items", []):
            if clean_status and row.get("status") != clean_status:
                continue
            rows.append(dict(row))
        lk = resp.get("LastEvaluatedKey")
        if not lk:
            break
        query_kwargs["ExclusiveStartKey"] = lk

    return rows


def withdraw_volunteer_claim(
    *,
    volunteer_id: str,
    claim_id: str,
    claims_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Allow Volunteer to withdraw their own PENDING claim."""
    _require_role(volunteer_id, "VOLUNTEER", users_table=users_table)
    ctbl = get_claims_table(claims_table)
    claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item")
    if not claim:
        raise AllocationNotFoundError("Volunteer claim not found.")
    if claim.get("volunteerId") != volunteer_id:
        raise AllocationForbiddenError("You can only withdraw your own claims.")
    if claim.get("status") != "PENDING":
        raise AllocationConflictError(
            f"Only PENDING claims can be withdrawn (current status: {claim.get('status')})."
        )

    now = _now_iso()
    try:
        resp = ctbl.update_item(
            Key={"claimId": claim_id},
            UpdateExpression="SET #cs = :withdrawn, #ua = :now",
            ExpressionAttributeNames={"#cs": "status", "#vid": "volunteerId", "#ua": "updatedAt"},
            ExpressionAttributeValues={
                ":vid": volunteer_id,
                ":pending": "PENDING",
                ":withdrawn": "WITHDRAWN",
                ":now": now,
            },
            ConditionExpression="attribute_exists(claimId) AND #vid = :vid AND #cs = :pending",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Claim status changed concurrently.") from exc
        raise

    _notify_safe(
        recipient_id=claim.get("ngoId", ""),
        event_type="VOLUNTEER_CLAIM_WITHDRAWN",
        title="Volunteer withdrew claim",
        message=f"{claim.get('volunteerName', 'Volunteer')} withdrew their claim for \"{claim.get('donationTitle', '')}\".",
        donation_id=claim.get("donationId", ""),
        allocation_id=claim.get("allocationId", ""),
        notification_id=f"claim-withdrawn-{claim_id}",
        notifications_table=notifications_table,
    )
    return resp["Attributes"]


def list_ngo_claims(
    *,
    ngo_id: str,
    allocation_id: str = "",
    status_filter: str = "",
    claims_table=None,
    allocations_table=None,
    users_table=None,
) -> list[dict]:
    """Allow an ACTIVE NGO to review pending & historical volunteer claims for its own allocations."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    ctbl = get_claims_table(claims_table)
    clean_status = status_filter.strip().upper()
    ngo_coords = parse_coordinates(ngo)

    if allocation_id:
        alloc = _get_allocation_or_404(allocation_id, allocations_table=allocations_table)
        if alloc.get("ngoId") != ngo_id:
            raise AllocationForbiddenError("You do not own this allocation.")
        query_kwargs = {
            "IndexName": "allocationId-createdAt-index",
            "KeyConditionExpression": "#a = :aid",
            "ExpressionAttributeNames": {"#a": "allocationId"},
            "ExpressionAttributeValues": {":aid": allocation_id},
            "ScanIndexForward": False,
        }
    else:
        query_kwargs = {
            "IndexName": "ngoId-createdAt-index",
            "KeyConditionExpression": "#n = :ngoId",
            "ExpressionAttributeNames": {"#n": "ngoId"},
            "ExpressionAttributeValues": {":ngoId": ngo_id},
            "ScanIndexForward": False,
        }

    raw_claims = []
    while True:
        resp = ctbl.query(**query_kwargs)
        for row in resp.get("Items", []):
            if row.get("ngoId") != ngo_id:
                continue
            if clean_status and row.get("status") != clean_status:
                continue
            raw_claims.append(dict(row))
        lk = resp.get("LastEvaluatedKey")
        if not lk:
            break
        query_kwargs["ExclusiveStartKey"] = lk

    vol_cache: dict[str, tuple[dict, int]] = {}
    enriched = []
    for c in raw_claims:
        vid = c.get("volunteerId", "")
        if vid and vid not in vol_cache:
            vuser = get_user_by_id(vid, table=users_table) or {}
            cnt, _ = _count_volunteer_active_tasks(vid, allocations_table=allocations_table)
            vol_cache[vid] = (vuser, cnt)
        vuser, active_cnt = vol_cache.get(vid, ({}, 0))
        vcoords = parse_coordinates(vuser)
        dist_km = (
            haversine_km(ngo_coords[0], ngo_coords[1], vcoords[0], vcoords[1])
            if (ngo_coords and vcoords)
            else None
        )
        out = dict(c)
        out["activeAssignments"] = active_cnt
        out["maxAssignments"] = MAX_VOLUNTEER_CONCURRENT_TASKS
        out["distanceKm"] = dist_km
        out["currentAvailabilityStatus"] = str(
            vuser.get("volunteerAvailabilityStatus") or out.get("volunteerAvailabilityStatus") or "AVAILABLE"
        ).upper()
        enriched.append(out)

    return enriched


def approve_volunteer_claim(
    *,
    ngo_id: str,
    claim_id: str,
    allocations_table=None,
    claims_table=None,
    users_table=None,
    notifications_table=None,
    ddb_client=None,
) -> dict:
    """Atomically approve exactly one PENDING volunteer claim and mark all other pending claims NOT_SELECTED."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    ctbl = get_claims_table(claims_table)
    atbl = get_allocations_table(allocations_table)

    claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item")
    if not claim:
        raise AllocationNotFoundError("Volunteer claim not found.")
    if claim.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("You cannot approve claims belonging to another NGO.")

    allocation_id = claim["allocationId"]
    alloc = _get_allocation_or_404(allocation_id, allocations_table=atbl)
    if alloc.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("You do not own this allocation.")

    vol_id = claim["volunteerId"]

    # Idempotent replay if this exact claim already won assignment
    if (
        alloc.get("approvedClaimId") == claim_id
        and alloc.get("volunteerId") == vol_id
        and claim.get("status") == "APPROVED"
    ):
        not_sel = _mark_remaining_claims_not_selected(
            allocation_id=allocation_id,
            approved_claim_id=claim_id,
            ngo_id=ngo_id,
            donation_id=alloc["donationId"],
            donation_title=alloc.get("donationTitle", ""),
            ngo_name=ngo.get("fullName") or "NGO",
            expected_ver=int(alloc.get("assignmentVersion", 1)),
            claims_table=ctbl,
            notifications_table=notifications_table,
        )
        return {
            "allocation": _sanitize_allocation(alloc, viewer_id=ngo_id),
            "claim": claim,
            "notSelectedCount": not_sel,
        }

    if alloc.get("volunteerId") or str(alloc.get("assignmentStatus", "UNASSIGNED")).upper() not in {
        "UNASSIGNED",
        "REASSIGNMENT_REQUIRED",
    }:
        raise AllocationConflictError(
            "This allocation already has an approved volunteer.",
            code="ALLOCATION_ALREADY_ASSIGNED",
        )
    if claim.get("status") != "PENDING":
        raise AllocationConflictError(
            f"Only PENDING claims can be approved (status: {claim.get('status')})."
        )
    if alloc.get("status") not in CLAIMABLE_ALLOCATION_STATUSES:
        raise AllocationConflictError(
            f"Allocation is not eligible for assignment (status: {alloc.get('status')})."
        )

    volunteer = _require_role(vol_id, "VOLUNTEER", users_table=users_table)
    vol_avail_state = str(volunteer.get("volunteerAvailabilityStatus") or "AVAILABLE").upper()
    if vol_avail_state == "UNAVAILABLE":
        raise AllocationConflictError(
            "Selected volunteer is currently unavailable for assignment."
        )

    active_count, other_active = _count_volunteer_active_tasks(vol_id, allocations_table=atbl)
    if active_count >= MAX_VOLUNTEER_CONCURRENT_TASKS:
        raise AllocationConflictError(
            "Selected volunteer has reached the maximum active assignments (3)."
        )
    if alloc.get("pickupDate") and alloc.get("pickupTimeWindow"):
        for t in other_active:
            if (
                t.get("pickupDate") == alloc.get("pickupDate")
                and t.get("pickupTimeWindow") == alloc.get("pickupTimeWindow")
            ):
                raise AllocationConflictError(
                    "Selected volunteer has a conflicting pickup scheduled in that time slot."
                )

    ngo_name = ngo.get("fullName") or ngo.get("organizationName") or "NGO"
    vol_name = volunteer.get("fullName", "Volunteer")
    vol_phone = volunteer.get("phone", "")
    vol_vehicle = volunteer.get("transportType") or volunteer.get("transportAvailability", "")
    expected_ver = int(alloc.get("assignmentVersion", 0))
    next_ver = expected_ver + 1
    next_status = "VOLUNTEER_ASSIGNED" if alloc.get("status") == "ACCEPTED" else alloc["status"]
    now = _now_iso()

    event = _timeline_event(
        step=4,
        event_type="VOLUNTEER_ASSIGNED",
        title="Volunteer claim approved",
        details=f"{ngo_name} approved volunteer {vol_name} ({vol_vehicle or 'Volunteer'}) for pickup.",
        actor_role="NGO",
        actor_id=ngo_id,
        actor_name=ngo_name,
        timestamp=now,
    )
    new_timeline = list(alloc.get("timeline", [])) + [event]

    alloc_cond_parts = [
        "attribute_exists(allocationId)",
        "#ngo = :ngoId",
        "attribute_not_exists(#vid)",
        "(#as = :unassigned OR #as = :reassignReq)",
        "#s = :curStatus",
    ]
    alloc_vals = {
        ":ngoId": ngo_id,
        ":vid": vol_id,
        ":vn": vol_name,
        ":vp": vol_phone,
        ":vv": vol_vehicle,
        ":assigned": "ASSIGNED",
        ":unassigned": "UNASSIGNED",
        ":reassignReq": "REASSIGNMENT_REQUIRED",
        ":source": "NGO_CLAIM_APPROVED",
        ":claimId": claim_id,
        ":nextVer": next_ver,
        ":curStatus": alloc["status"],
        ":nextStatus": next_status,
        ":emptyCancel": "",
        ":tl": new_timeline,
        ":now": now,
    }
    if "assignmentVersion" in alloc:
        alloc_cond_parts.append("#av = :expectedVer")
        alloc_vals[":expectedVer"] = expected_ver
    else:
        alloc_cond_parts.append("attribute_not_exists(#av)")

    tx_items = [
        {
            "Update": {
                "TableName": ALLOCATIONS_TABLE_NAME,
                "Key": {"allocationId": allocation_id},
                "UpdateExpression": (
                    "SET #vid = :vid, #vn = :vn, #vp = :vp, #vv = :vv, "
                    "#as = :assigned, #asrc = :source, #ac = :claimId, #av = :nextVer, "
                    "#s = :nextStatus, #crs = :emptyCancel, #crr = :emptyCancel, #tl = :tl, #ua = :now"
                ),
                "ExpressionAttributeNames": {
                    "#vid": "volunteerId",
                    "#vn": "volunteerName",
                    "#vp": "volunteerPhone",
                    "#vv": "volunteerVehicle",
                    "#as": "assignmentStatus",
                    "#asrc": "assignmentSource",
                    "#ac": "approvedClaimId",
                    "#av": "assignmentVersion",
                    "#s": "status",
                    "#ngo": "ngoId",
                    "#crs": "cancellationRequestStatus",
                    "#crr": "cancellationReason",
                    "#tl": "timeline",
                    "#ua": "updatedAt",
                },
                "ExpressionAttributeValues": alloc_vals,
                "ConditionExpression": " AND ".join(alloc_cond_parts),
            }
        },
        {
            "Update": {
                "TableName": CLAIMS_TABLE_NAME,
                "Key": {"claimId": claim_id},
                "UpdateExpression": "SET #cs = :approved, #rvBy = :ngoId, #rvAt = :now, #ua = :now",
                "ExpressionAttributeNames": {
                    "#cs": "status",
                    "#aid": "allocationId",
                    "#ngo": "ngoId",
                    "#vid": "volunteerId",
                    "#rvBy": "reviewedBy",
                    "#rvAt": "reviewedAt",
                    "#ua": "updatedAt",
                },
                "ExpressionAttributeValues": {
                    ":allocationId": allocation_id,
                    ":ngoId": ngo_id,
                    ":volId": vol_id,
                    ":pending": "PENDING",
                    ":approved": "APPROVED",
                    ":now": now,
                },
                "ConditionExpression": (
                    "attribute_exists(claimId) AND #aid = :allocationId AND #ngo = :ngoId "
                    "AND #vid = :volId AND #cs = :pending"
                ),
            }
        },
    ]

    try:
        _transact_write(tx_items, ddb_client=ddb_client)
    except Exception as exc:
        if _is_tx_conflict(exc):
            latest_alloc = atbl.get_item(Key={"allocationId": allocation_id}).get("Item") or {}
            latest_claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item") or {}
            if (
                latest_alloc.get("approvedClaimId") == claim_id
                and latest_alloc.get("volunteerId") == vol_id
                and latest_claim.get("status") == "APPROVED"
            ):
                not_sel = _mark_remaining_claims_not_selected(
                    allocation_id=allocation_id,
                    approved_claim_id=claim_id,
                    ngo_id=ngo_id,
                    donation_id=alloc["donationId"],
                    donation_title=alloc.get("donationTitle", ""),
                    ngo_name=ngo_name,
                    expected_ver=next_ver,
                    claims_table=ctbl,
                    notifications_table=notifications_table,
                )
                return {
                    "allocation": _sanitize_allocation(latest_alloc, viewer_id=ngo_id),
                    "claim": latest_claim,
                    "notSelectedCount": not_sel,
                }
            raise AllocationConflictError(
                "This allocation already has an approved volunteer or claim status changed.",
                code="ALLOCATION_ALREADY_ASSIGNED",
            ) from exc
        raise

    updated_alloc = atbl.get_item(Key={"allocationId": allocation_id}).get("Item") or alloc
    updated_claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item") or claim

    not_sel_count = _mark_remaining_claims_not_selected(
        allocation_id=allocation_id,
        approved_claim_id=claim_id,
        ngo_id=ngo_id,
        donation_id=alloc["donationId"],
        donation_title=alloc.get("donationTitle", ""),
        ngo_name=ngo_name,
        expected_ver=next_ver,
        claims_table=ctbl,
        notifications_table=notifications_table,
    )

    _notify_safe(
        recipient_id=vol_id,
        event_type="CLAIM_APPROVED",
        title="Volunteer claim approved!",
        message=f"{ngo_name} approved your claim for \"{alloc.get('donationTitle', '')}\". Pickup details are now unlocked.",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notification_id=f"claim-approved-{claim_id}",
        notifications_table=notifications_table,
    )
    _notify_safe(
        recipient_id=alloc["donorId"],
        event_type="VOLUNTEER_ASSIGNED",
        title="Volunteer approved for pickup",
        message=f"{ngo_name} approved {vol_name} to collect \"{alloc.get('donationTitle', '')}\".",
        donation_id=alloc["donationId"],
        allocation_id=allocation_id,
        notification_id=f"donor-vol-approved-{allocation_id}-v{next_ver}",
        notifications_table=notifications_table,
    )

    return {
        "allocation": _sanitize_allocation(updated_alloc, viewer_id=ngo_id),
        "claim": updated_claim,
        "notSelectedCount": not_sel_count,
    }


def reject_volunteer_claim(
    *,
    ngo_id: str,
    claim_id: str,
    reason: str = "",
    claims_table=None,
    users_table=None,
    notifications_table=None,
) -> dict:
    """Authorized NGO declines a PENDING volunteer claim with an optional reason."""
    ngo = _require_role(ngo_id, "NGO", users_table=users_table)
    ctbl = get_claims_table(claims_table)
    claim = ctbl.get_item(Key={"claimId": claim_id}).get("Item")
    if not claim:
        raise AllocationNotFoundError("Volunteer claim not found.")
    if claim.get("ngoId") != ngo_id:
        raise AllocationForbiddenError("You cannot reject claims belonging to another NGO.")
    if claim.get("status") != "PENDING":
        raise AllocationConflictError(
            f"Only PENDING claims can be rejected (status: {claim.get('status')})."
        )

    clean_reason = str(reason or "").strip()[:300] or "Claim declined by NGO."
    now = _now_iso()
    try:
        resp = ctbl.update_item(
            Key={"claimId": claim_id},
            UpdateExpression="SET #cs = :rejected, #rr = :reason, #rvBy = :ngoId, #rvAt = :now, #ua = :now",
            ExpressionAttributeNames={
                "#cs": "status",
                "#rr": "rejectionReason",
                "#ngo": "ngoId",
                "#rvBy": "reviewedBy",
                "#rvAt": "reviewedAt",
                "#ua": "updatedAt",
            },
            ExpressionAttributeValues={
                ":ngoId": ngo_id,
                ":pending": "PENDING",
                ":rejected": "REJECTED",
                ":reason": clean_reason,
                ":now": now,
            },
            ConditionExpression="attribute_exists(claimId) AND #ngo = :ngoId AND #cs = :pending",
            ReturnValues="ALL_NEW",
        )
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise AllocationConflictError("Claim status changed concurrently.") from exc
        raise

    ngo_name = ngo.get("fullName") or "NGO"
    _notify_safe(
        recipient_id=claim.get("volunteerId", ""),
        event_type="CLAIM_REJECTED",
        title="Volunteer claim not accepted",
        message=f"{ngo_name} declined your claim for \"{claim.get('donationTitle', '')}\": {clean_reason}",
        donation_id=claim.get("donationId", ""),
        allocation_id=claim.get("allocationId", ""),
        notification_id=f"claim-rejected-{claim_id}",
        notifications_table=notifications_table,
    )
    return resp["Attributes"]
