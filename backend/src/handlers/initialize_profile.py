import json
import logging
from services.users_repo import (
    ALLOWED_PROFILE_FIELDS,
    ValidationError,
    create_user_if_absent,
    update_user_profile,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)


def lambda_handler(event, context, table=None):
    """POST /me/initialize — idempotently initialize a missing DynamoDB profile from verified JWT claims."""
    user_id = get_verified_sub(event)
    if not user_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    claims = (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )
    email = claims.get("email", "")
    full_name = claims.get("name", "")
    requested_role = claims.get("custom:requestedRole")

    try:
        payload = parse_json_body(event)
    except (json.JSONDecodeError, ValueError) as exc:
        return json_response(400, {"code": "INVALID_JSON", "message": str(exc)})

    try:
        profile, created = create_user_if_absent(
            user_id=user_id,
            email=email,
            full_name=full_name,
            requested_role=requested_role,
            table=table,
        )

        # Only apply permitted contact fields on initial creation; ignore any role/status in body
        safe_payload = {
            k: v for k, v in payload.items() if k in ALLOWED_PROFILE_FIELDS
        }
        if created and safe_payload:
            try:
                profile = update_user_profile(user_id, safe_payload, table=table)
            except ValidationError:
                pass

        return json_response(201 if created else 200, profile)
    except Exception:
        logger.exception("Failed to initialize user profile.")
        return json_response(
            500,
            {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
        )
