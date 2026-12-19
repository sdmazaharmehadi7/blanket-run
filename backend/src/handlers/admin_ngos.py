import json
import logging
from services.users_repo import (
    AdminRequiredError,
    ConflictError,
    NotFoundError,
    ValidationError,
    list_ngos,
    review_ngo_application,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)


def lambda_handler(event, context, table=None):
    """Admin NGO endpoints: GET /admin/ngos, POST /admin/ngos/{ngoUserId}/approve|reject."""
    admin_user_id = get_verified_sub(event)
    if not admin_user_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "").upper()
    path = http_ctx.get("path") or event.get("rawPath") or event.get("path") or ""
    path_params = event.get("pathParameters") or {}
    query_params = event.get("queryStringParameters") or {}

    try:
        if method == "GET" and path.rstrip("/").endswith("/admin/ngos"):
            status_filter = query_params.get("status")
            items = list_ngos(
                admin_user_id, status_filter=status_filter, table=table
            )
            return json_response(200, {"ngos": items})

        if method == "POST":
            ngo_user_id = (path_params.get("ngoUserId") or "").strip()
            if not ngo_user_id:
                return json_response(
                    400,
                    {"code": "VALIDATION_ERROR", "message": "Missing ngoUserId."},
                )

            if path.rstrip("/").endswith("/approve"):
                updated = review_ngo_application(
                    admin_user_id=admin_user_id,
                    ngo_user_id=ngo_user_id,
                    decision="ACTIVE",
                    table=table,
                )
                return json_response(200, updated)

            if path.rstrip("/").endswith("/reject"):
                try:
                    payload = parse_json_body(event)
                except (json.JSONDecodeError, ValueError) as exc:
                    return json_response(
                        400, {"code": "INVALID_JSON", "message": str(exc)}
                    )
                updated = review_ngo_application(
                    admin_user_id=admin_user_id,
                    ngo_user_id=ngo_user_id,
                    decision="REJECTED",
                    reason=payload.get("reason", ""),
                    table=table,
                )
                return json_response(200, updated)

        return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})
    except AdminRequiredError as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except NotFoundError as exc:
        return json_response(404, {"code": "NOT_FOUND", "message": str(exc)})
    except ConflictError as exc:
        return json_response(409, {"code": "CONFLICT", "message": str(exc)})
    except ValidationError as exc:
        return json_response(400, {"code": "VALIDATION_ERROR", "message": str(exc)})
    except Exception:
        logger.exception("Admin NGO operation failed.")
        return json_response(
            500,
            {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
        )
