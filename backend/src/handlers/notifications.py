import logging
from services.notifications_repo import (
    NotificationForbiddenError,
    NotificationNotFoundError,
    list_user_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
from utils.http import get_verified_sub, json_response

logger = logging.getLogger(__name__)


def lambda_handler(event, context, notifications_table=None, users_table=None):
    """In-app notifications endpoints: /notifications and /notifications/{notificationId}/read."""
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
        if method == "GET" and path.endswith("/notifications"):
            raw_limit = query_params.get("limit", "20")
            try:
                limit = int(raw_limit)
            except ValueError:
                return json_response(
                    400, {"code": "VALIDATION_ERROR", "message": "Invalid limit parameter."}
                )
            data = list_user_notifications(
                user_id=caller_id,
                limit=limit,
                notifications_table=notifications_table,
                users_table=users_table,
            )
            return json_response(200, data)

        if method == "POST" and path.endswith("/notifications/read-all"):
            result = mark_all_notifications_read(
                user_id=caller_id,
                notifications_table=notifications_table,
            )
            return json_response(200, result)

        nid = (path_params.get("notificationId") or "").strip()
        if method == "PATCH" and path.endswith("/read") and nid:
            item = mark_notification_read(
                user_id=caller_id,
                notification_id=nid,
                notifications_table=notifications_table,
            )
            return json_response(200, {"notification": item})

        return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})
    except NotificationForbiddenError as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except NotificationNotFoundError as exc:
        return json_response(404, {"code": "NOT_FOUND", "message": str(exc)})
    except Exception:
        logger.exception("Notification operation failed.")
        return json_response(
            500, {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        )
