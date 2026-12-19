import json
import logging
from services.requirements_repo import (
    RequirementConflictError,
    RequirementForbiddenError,
    RequirementNotFoundError,
    RequirementValidationError,
    close_ngo_requirement,
    create_ngo_requirement,
    list_ngo_requirements,
    update_ngo_requirement,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)


def lambda_handler(
    event,
    context,
    requirements_table=None,
    users_table=None,
    allocations_table=None,
    notifications_table=None,
):
    """NGO requirements management endpoints: /ngo/requirements and /ngo/requirements/{requirementId}."""
    caller_id = get_verified_sub(event)
    if not caller_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "").upper()
    path = (http_ctx.get("path") or event.get("rawPath") or event.get("path") or "").rstrip("/")
    path_params = event.get("pathParameters") or {}

    try:
        if method == "GET" and path.endswith("/ngo/requirements"):
            items = list_ngo_requirements(
                ngo_id=caller_id,
                requirements_table=requirements_table,
                users_table=users_table,
            )
            return json_response(200, {"requirements": items})

        if method == "POST" and path.endswith("/ngo/requirements"):
            payload = parse_json_body(event)
            item = create_ngo_requirement(
                ngo_id=caller_id,
                payload=payload,
                requirements_table=requirements_table,
                users_table=users_table,
            )
            return json_response(201, {"requirement": item})

        req_id = (path_params.get("requirementId") or "").strip()
        if not req_id:
            return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})

        if method == "PATCH":
            payload = parse_json_body(event)
            updated = update_ngo_requirement(
                ngo_id=caller_id,
                requirement_id=req_id,
                payload=payload,
                requirements_table=requirements_table,
                users_table=users_table,
                allocations_table=allocations_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"requirement": updated})

        if method == "POST" and path.endswith("/close"):
            closed = close_ngo_requirement(
                ngo_id=caller_id,
                requirement_id=req_id,
                requirements_table=requirements_table,
                users_table=users_table,
                allocations_table=allocations_table,
                notifications_table=notifications_table,
            )
            return json_response(200, {"requirement": closed})

        return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})
    except RequirementForbiddenError as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except RequirementNotFoundError as exc:
        return json_response(404, {"code": "NOT_FOUND", "message": str(exc)})
    except RequirementConflictError as exc:
        return json_response(409, {"code": "CONFLICT", "message": str(exc)})
    except (RequirementValidationError, json.JSONDecodeError, ValueError) as exc:
        return json_response(400, {"code": "VALIDATION_ERROR", "message": str(exc)})
    except Exception:
        logger.exception("NGO requirement operation failed.")
        return json_response(
            500, {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        )
