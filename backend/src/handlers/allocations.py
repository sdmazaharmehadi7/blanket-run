import json
import logging
from services.allocations_repo import (
    AllocationConflictError,
    AllocationForbiddenError,
    AllocationNotFoundError,
    AllocationServiceUnavailableError,
    AllocationValidationError,
    accept_donation_as_ngo,
    accept_ngo_request,
    assign_volunteer,
    cancel_allocation_or_pickup,
    complete_allocation_receipt,
    confirm_donor_handover,
    confirm_pickup_schedule,
    discover_available_donations,
    get_donation_tracking,
    get_ngo_match_for_donation,
    get_ngo_matches,
    get_volunteer_assignment_detail,
    get_volunteer_dashboard,
    list_available_pickups,
    list_available_volunteers,
    list_collection_points,
    list_donor_allocations,
    list_role_allocations,
    list_volunteer_history,
    mark_delivered_to_ngo,
    mark_in_transit,
    mark_items_collected,
    mark_volunteer_arrived,
    mark_volunteer_arriving,
    reject_ngo_request,
    reject_volunteer_cancellation,
    release_volunteer_assignment,
    report_pickup_delay,
    request_pickup_otp,
    request_volunteer_cancellation,
    resolve_excess_intervention,
    schedule_pickup,
    verify_pickup_otp,
)
from services.claims_repo import (
    approve_volunteer_claim,
    list_ngo_claims,
    list_volunteer_claims,
    reject_volunteer_claim,
    submit_volunteer_claim,
    withdraw_volunteer_claim,
)
from services.requirements_repo import (
    RequirementForbiddenError,
    list_active_shelter_needs,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)


def _parse_body_safe(event: dict) -> dict:
    return parse_json_body(event)


def lambda_handler(
    event,
    context,
    donations_table=None,
    allocations_table=None,
    claims_table=None,
    requirements_table=None,
    users_table=None,
    notifications_table=None,
    s3_client=None,
    ddb_client=None,
):
    """Donation lifecycle, matching engine, and NGO/Volunteer coordination endpoints."""
    caller_id = get_verified_sub(event)
    if not caller_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "").upper()
    path = (http_ctx.get("path") or event.get("rawPath") or event.get("path") or "").rstrip("/")
    path_params = event.get("pathParameters") or {}
    query_params = event.get("queryStringParameters") or {}

    try:
        # 1. NGO intelligent matching recommendations
        if method == "GET" and path.endswith("/ngo/matches"):
            raw_limit = query_params.get("limit", "20")
            try:
                limit = int(raw_limit)
            except ValueError:
                return json_response(
                    400, {"code": "VALIDATION_ERROR", "message": "Invalid limit parameter."}
                )
            filters = {
                "category": query_params.get("category", ""),
                "city": query_params.get("city", ""),
                "matchQuality": query_params.get("matchQuality", ""),
                "urgency": query_params.get("urgency", ""),
                "minQuantity": query_params.get("minQuantity", ""),
                "availability": query_params.get("availability", ""),
            }
            data = get_ngo_matches(
                ngo_id=caller_id,
                filters={k: v for k, v in filters.items() if v},
                sort_by=query_params.get("sort", "best_match"),
                limit=limit,
                donations_table=donations_table,
                allocations_table=allocations_table,
                requirements_table=requirements_table,
                users_table=users_table,
                s3_client=s3_client,
            )
            return json_response(200, data)

        # 2. NGO discovers all available donations (without private pickupAddress)
        if method == "GET" and path.endswith("/donations/discover"):
            raw_limit = query_params.get("limit", "20")
            try:
                limit = int(raw_limit)
            except ValueError:
                return json_response(
                    400, {"code": "VALIDATION_ERROR", "message": "Invalid limit parameter."}
                )
            items = discover_available_donations(
                ngo_id=caller_id,
                city=query_params.get("city", ""),
                category=query_params.get("category", ""),
                limit=limit,
                donations_table=donations_table,
                users_table=users_table,
                s3_client=s3_client,
            )
            return json_response(200, {"donations": items})

        # 3. NGO volunteer discovery (/ngo/volunteers and /volunteers/available)
        if method == "GET" and (
            path.endswith("/ngo/volunteers") or path.endswith("/volunteers/available")
        ):
            items = list_available_volunteers(
                ngo_id=caller_id,
                city=query_params.get("city", ""),
                availability=query_params.get("availability", ""),
                transport=query_params.get("transport", ""),
                skill=query_params.get("skill", ""),
                users_table=users_table,
                allocations_table=allocations_table,
            )
            return json_response(200, {"volunteers": items})

        # 4. Volunteer workspace discovery & dashboard routes
        if method == "GET" and path.endswith("/volunteer/dashboard"):
            data = get_volunteer_dashboard(
                volunteer_id=caller_id,
                donations_table=donations_table,
                allocations_table=allocations_table,
                requirements_table=requirements_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, data)

        if method == "GET" and path.endswith("/volunteer/pickups"):
            data = list_available_pickups(
                volunteer_id=caller_id,
                filters={
                    "city": query_params.get("city", ""),
                    "maxDistanceKm": query_params.get("maxDistanceKm", ""),
                    "category": query_params.get("category", ""),
                    "pickupDate": query_params.get("pickupDate", ""),
                    "transport": query_params.get("transport", ""),
                    "availability": query_params.get("availability", ""),
                },
                allocations_table=allocations_table,
                claims_table=claims_table,
                users_table=users_table,
            )
            return json_response(200, data)

        if method == "GET" and path.endswith("/volunteer/claims"):
            items = list_volunteer_claims(
                volunteer_id=caller_id,
                status_filter=query_params.get("status", ""),
                claims_table=claims_table,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"claims": items})

        if method == "GET" and path.endswith("/ngo/claims"):
            items = list_ngo_claims(
                ngo_id=caller_id,
                allocation_id=query_params.get("allocationId", ""),
                status_filter=query_params.get("status", ""),
                claims_table=claims_table,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"claims": items})

        if method == "GET" and path.endswith("/volunteer/assignments"):
            items = list_role_allocations(
                caller_id=caller_id,
                donations_table=donations_table,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"allocations": items})

        if method == "GET" and path.endswith("/volunteer/collection-points"):
            items = list_collection_points(
                volunteer_id=caller_id,
                city=query_params.get("city", ""),
                category=query_params.get("category", ""),
                donations_table=donations_table,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"collectionPoints": items})

        if method == "GET" and path.endswith("/volunteer/shelter-needs"):
            raw_limit = query_params.get("limit", "50")
            try:
                limit = int(raw_limit)
            except ValueError:
                return json_response(
                    400, {"code": "VALIDATION_ERROR", "message": "Invalid limit parameter."}
                )
            items = list_active_shelter_needs(
                caller_id=caller_id,
                city=query_params.get("city", ""),
                category=query_params.get("category", ""),
                limit=limit,
                requirements_table=requirements_table,
                users_table=users_table,
            )
            return json_response(200, {"shelterNeeds": items})

        if method == "GET" and path.endswith("/volunteer/history"):
            items = list_volunteer_history(
                volunteer_id=caller_id,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"history": items})

        # 5. Role-scoped allocations list
        if method == "GET" and path.endswith("/allocations"):
            items = list_role_allocations(
                caller_id=caller_id,
                donations_table=donations_table,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, {"allocations": items})

        # 5. Donation-scoped routes
        donation_id = (path_params.get("donationId") or "").strip()
        if donation_id:
            if method == "GET" and "/ngo/matches/" in path:
                res = get_ngo_match_for_donation(
                    ngo_id=caller_id,
                    donation_id=donation_id,
                    donations_table=donations_table,
                    allocations_table=allocations_table,
                    requirements_table=requirements_table,
                    users_table=users_table,
                    s3_client=s3_client,
                )
                return json_response(200, res)

            if method == "GET" and path.endswith("/tracking"):
                tracking = get_donation_tracking(
                    caller_id=caller_id,
                    donation_id=donation_id,
                    donations_table=donations_table,
                    allocations_table=allocations_table,
                    users_table=users_table,
                    s3_client=s3_client,
                )
                return json_response(200, tracking)

            if method == "GET" and path.endswith("/requests"):
                items = list_donor_allocations(
                    donor_id=caller_id,
                    donation_id=donation_id,
                    donations_table=donations_table,
                    allocations_table=allocations_table,
                    users_table=users_table,
                )
                return json_response(200, {"requests": items})

            if method == "POST" and (path.endswith("/accept") or path.endswith("/requests")):
                payload = _parse_body_safe(event)
                allocation, created = accept_donation_as_ngo(
                    ngo_id=caller_id,
                    donation_id=donation_id,
                    payload=payload,
                    donations_table=donations_table,
                    allocations_table=allocations_table,
                    requirements_table=requirements_table,
                    users_table=users_table,
                    notifications_table=notifications_table,
                    ddb_client=ddb_client,
                )
                return json_response(201 if created else 200, {"allocation": allocation})

        # 6. Claim action routes (/volunteer/claims/{claimId}/withdraw, /ngo/claims/{claimId}/approve|reject)
        claim_id = (path_params.get("claimId") or "").strip()
        if claim_id and method == "POST":
            if path.endswith("/withdraw"):
                claim = withdraw_volunteer_claim(
                    volunteer_id=caller_id,
                    claim_id=claim_id,
                    claims_table=claims_table,
                    users_table=users_table,
                    notifications_table=notifications_table,
                )
                return json_response(200, {"claim": claim})
            if path.endswith("/approve"):
                res = approve_volunteer_claim(
                    ngo_id=caller_id,
                    claim_id=claim_id,
                    allocations_table=allocations_table,
                    claims_table=claims_table,
                    users_table=users_table,
                    notifications_table=notifications_table,
                    ddb_client=ddb_client,
                )
                return json_response(200, res)
            if path.endswith("/reject"):
                payload = _parse_body_safe(event)
                claim = reject_volunteer_claim(
                    ngo_id=caller_id,
                    claim_id=claim_id,
                    reason=payload.get("reason", ""),
                    claims_table=claims_table,
                    users_table=users_table,
                    notifications_table=notifications_table,
                )
                return json_response(200, {"claim": claim})

        # 7. Allocation / Volunteer assignment lifecycle action routes
        allocation_id = (path_params.get("allocationId") or "").strip()
        if allocation_id and method == "GET" and "/volunteer/assignments/" in path:
            detail = get_volunteer_assignment_detail(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
            )
            return json_response(200, detail)

        if not allocation_id or method != "POST":
            return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})

        if "/volunteer/pickups/" in path and path.endswith("/claim"):
            payload = _parse_body_safe(event)
            claim, created = submit_volunteer_claim(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                payload=payload,
                allocations_table=allocations_table,
                claims_table=claims_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(201 if created else 200, {"claim": claim})

        if "/volunteer/assignments/" in path and (
            path.endswith("/cancel") or path.endswith("/cancel-request")
        ):
            payload = _parse_body_safe(event)
            updated = request_volunteer_cancellation(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                reason=payload.get("reason", ""),
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/release") or path.endswith("/cancel-request/approve"):
            payload = _parse_body_safe(event)
            released = release_volunteer_assignment(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                reason=payload.get("reason", ""),
                allocations_table=allocations_table,
                claims_table=claims_table,
                users_table=users_table,
                notifications_table=notifications_table,
                ddb_client=ddb_client,
            )
            return json_response(200, {"allocation": released})

        if path.endswith("/cancel-request/reject"):
            payload = _parse_body_safe(event)
            updated = reject_volunteer_cancellation(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                reason=payload.get("reason", ""),
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/resolve-excess"):
            payload = _parse_body_safe(event)
            updated = resolve_excess_intervention(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                payload=payload,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/accept"):
            updated = accept_ngo_request(
                donor_id=caller_id,
                allocation_id=allocation_id,
                donations_table=donations_table,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
                ddb_client=ddb_client,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/reject"):
            payload = _parse_body_safe(event)
            updated = reject_ngo_request(
                donor_id=caller_id,
                allocation_id=allocation_id,
                reason=payload.get("reason", ""),
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/assign-volunteer") or path.endswith("/assign"):
            payload = _parse_body_safe(event)
            updated = assign_volunteer(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                volunteer_id=payload.get("volunteerId", ""),
                allocations_table=allocations_table,
                claims_table=claims_table,
                users_table=users_table,
                notifications_table=notifications_table,
                ddb_client=ddb_client,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/schedule/confirm"):
            updated = confirm_pickup_schedule(
                donor_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/schedule"):
            payload = _parse_body_safe(event)
            updated = schedule_pickup(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                payload=payload,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/pickup/delay"):
            payload = _parse_body_safe(event)
            updated = report_pickup_delay(
                actor_id=caller_id,
                allocation_id=allocation_id,
                payload=payload,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/cancel"):
            payload = _parse_body_safe(event)
            updated = cancel_allocation_or_pickup(
                actor_id=caller_id,
                allocation_id=allocation_id,
                reason=payload.get("reason", ""),
                donations_table=donations_table,
                allocations_table=allocations_table,
                requirements_table=requirements_table,
                users_table=users_table,
                notifications_table=notifications_table,
                ddb_client=ddb_client,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/arriving"):
            updated = mark_volunteer_arriving(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/arrive"):
            updated = mark_volunteer_arrived(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/otp/verify"):
            payload = _parse_body_safe(event)
            updated = verify_pickup_otp(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                submitted_otp=payload.get("otp", ""),
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/otp/request") or path.endswith("/otp"):
            updated = request_pickup_otp(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/confirm-handover"):
            updated = confirm_donor_handover(
                donor_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/collect"):
            updated = mark_items_collected(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/in-transit"):
            updated = mark_in_transit(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/deliver"):
            updated = mark_delivered_to_ngo(
                volunteer_id=caller_id,
                allocation_id=allocation_id,
                allocations_table=allocations_table,
                users_table=users_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"allocation": updated})

        if path.endswith("/complete"):
            body = {}
            if event.get("body"):
                body = parse_json_body(event)
            updated = complete_allocation_receipt(
                ngo_id=caller_id,
                allocation_id=allocation_id,
                confirmed_quantity=body.get("confirmedQuantity"),
                donations_table=donations_table,
                allocations_table=allocations_table,
                requirements_table=requirements_table,
                users_table=users_table,
                notifications_table=notifications_table,
                ddb_client=ddb_client,
            )
            return json_response(200, {"allocation": updated})

        return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})
    except (AllocationForbiddenError, RequirementForbiddenError) as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except AllocationNotFoundError as exc:
        return json_response(404, {"code": "NOT_FOUND", "message": str(exc)})
    except AllocationConflictError as exc:
        return json_response(
            409, {"code": getattr(exc, "code", "CONFLICT"), "message": str(exc)}
        )
    except AllocationServiceUnavailableError as exc:
        resp = json_response(
            503,
            {
                "code": exc.code,
                "retryable": True,
                "retryAfterSeconds": exc.retry_after_seconds,
                "message": str(exc),
            },
        )
        resp["headers"]["Retry-After"] = str(exc.retry_after_seconds)
        return resp
    except (AllocationValidationError, json.JSONDecodeError, ValueError) as exc:
        return json_response(400, {"code": "VALIDATION_ERROR", "message": str(exc)})
    except Exception:
        logger.exception("Allocation lifecycle operation failed.")
        return json_response(
            500, {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        )
