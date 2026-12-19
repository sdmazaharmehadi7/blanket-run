import logging
from services.users_repo import create_user_if_absent

logger = logging.getLogger(__name__)


def lambda_handler(event, context, table=None):
    """Cognito Post Confirmation trigger — idempotently create DynamoDB user profile."""
    trigger_source = event.get("triggerSource")
    if trigger_source != "PostConfirmation_ConfirmSignUp":
        return event

    attrs = event.get("request", {}).get("userAttributes", {})
    user_id = attrs.get("sub")
    if not isinstance(user_id, str) or not user_id.strip():
        logger.error("PostConfirmation event missing verified Cognito sub; skipping profile creation.")
        return event

    email = attrs.get("email", "")
    full_name = attrs.get("name", "")
    requested_role = attrs.get("custom:requestedRole")

    create_user_if_absent(
        user_id=user_id.strip(),
        email=email,
        full_name=full_name,
        requested_role=requested_role,
        table=table,
    )

    return event
