import json
import logging
from services.users_repo import (
    AdminRequiredError,
    ForbiddenFieldError,
    ValidationError,
    is_conditional_check_failed,
    update_user_profile,
    update_volunteer_availability,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)


def lambda_handler(event, context, table=None):
    """PATCH /me/profile & PATCH /volunteer/availability — update permitted profile fields."""
    user_id = get_verified_sub(event)
    if not user_id:
        return json_response(401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."})

    try:
        payload = parse_json_body(event)
    except (json.JSONDecodeError, ValueError) as exc:
        return json_response(400, {"code": "INVALID_JSON", "message": str(exc)})

    http_ctx = event.get("requestContext", {}).get("http", {})
    path = (http_ctx.get("path") or event.get("rawPath") or event.get("path") or "").rstrip("/")

    try:
        if path.endswith("/volunteer/availability"):
            updated = update_volunteer_availability(user_id, payload, table=table)
            return json_response(200, updated)
        updated = update_user_profile(user_id, payload, table=table)
        return json_response(200, updated)
    except (ForbiddenFieldError, AdminRequiredError) as exc:
        return json_response(403, {"code": "FORBIDDEN_FIELD", "message": str(exc)})
    except ValidationError as exc:
        return json_response(400, {"code": "VALIDATION_ERROR", "message": str(exc)})
    except Exception as exc:
        if is_conditional_check_failed(exc):
            return json_response(
                404,
                {"code": "PROFILE_NOT_FOUND", "message": "User profile not found."},
            )
        logger.exception("Failed to update user profile.")
        return json_response(
            500,
            {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
        )
