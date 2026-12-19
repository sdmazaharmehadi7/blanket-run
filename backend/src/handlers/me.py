import logging
from services.users_repo import get_user_by_id
from utils.http import get_verified_sub, json_response

logger = logging.getLogger(__name__)


def lambda_handler(event, context, table=None):
    """GET /me — return the authenticated user's trusted DynamoDB profile."""
    user_id = get_verified_sub(event)
    if not user_id:
        return json_response(401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."})

    try:
        profile = get_user_by_id(user_id, table=table)
    except Exception:
        logger.exception("Failed to fetch user profile.")
        return json_response(
            500,
            {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
        )

    if not profile:
        return json_response(
            404,
            {
                "code": "PROFILE_NOT_FOUND",
                "message": "User profile has not been initialized yet.",
            },
        )

    return json_response(200, profile)
