import logging
import os
import uuid
from datetime import datetime, timezone

from services.users_repo import get_user_by_id, is_conditional_check_failed

logger = logging.getLogger(__name__)

NOTIFICATIONS_TABLE_NAME = os.environ.get(
    "NOTIFICATIONS_TABLE_NAME", "BlanketRun-Notifications"
)


class NotificationNotFoundError(Exception):
    """Raised when a notification does not exist."""


class NotificationForbiddenError(Exception):
    """Raised when a user accesses another user's notification."""


class NotificationValidationError(Exception):
    """Raised on invalid notification query or input."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_notifications_table(table=None):
    if table is not None:
        return table
    import boto3

    dynamodb = boto3.resource("dynamodb")
    return dynamodb.Table(NOTIFICATIONS_TABLE_NAME)


def create_notification(
    *,
    recipient_id: str,
    event_type: str,
    title: str,
    message: str,
    donation_id: str = "",
    allocation_id: str = "",
    notification_id: str | None = None,
    notifications_table=None,
) -> dict:
    """Persist an in-app notification idempotently for an authenticated recipient."""
    now = _now_iso()
    item = {
        "notificationId": notification_id or str(uuid.uuid4()),
        "recipientId": recipient_id,
        "eventType": event_type,
        "title": title,
        "message": message,
        "donationId": donation_id,
        "allocationId": allocation_id,
        "isRead": False,
        "readAt": "",
        "createdAt": now,
    }
    tbl = get_notifications_table(notifications_table)
    try:
        tbl.put_item(
            Item=item,
            ConditionExpression="attribute_not_exists(notificationId)",
        )
    except Exception as exc:
        if notification_id and is_conditional_check_failed(exc):
            existing = tbl.get_item(Key={"notificationId": notification_id}).get("Item")
            return existing or item
        raise
    return item


def list_user_notifications(
    *,
    user_id: str,
    limit: int = 20,
    notifications_table=None,
    users_table=None,
) -> dict:
    """Return newest-first in-app notifications and unread count for caller."""
    caller = get_user_by_id(user_id, table=users_table)
    if not caller:
        raise NotificationForbiddenError("Authenticated user profile is required.")

    safe_limit = max(1, min(50, int(limit)))
    tbl = get_notifications_table(notifications_table)
    resp = tbl.query(
        IndexName="recipientId-createdAt-index",
        KeyConditionExpression="#r = :recipientId",
        ExpressionAttributeNames={"#r": "recipientId"},
        ExpressionAttributeValues={":recipientId": user_id},
        ScanIndexForward=False,
        Limit=safe_limit,
    )
    items = resp.get("Items", [])

    unread_count = 0
    count_kwargs = {
        "IndexName": "recipientId-createdAt-index",
        "KeyConditionExpression": "#r = :recipientId",
        "ExpressionAttributeNames": {"#r": "recipientId", "#ir": "isRead"},
        "ExpressionAttributeValues": {":recipientId": user_id},
        "ProjectionExpression": "#ir",
    }
    while True:
        cresp = tbl.query(**count_kwargs)
        for row in cresp.get("Items", []):
            if not row.get("isRead", False):
                unread_count += 1
        lk = cresp.get("LastEvaluatedKey")
        if not lk:
            break
        count_kwargs["ExclusiveStartKey"] = lk

    return {"notifications": items, "unreadCount": unread_count}


def mark_notification_read(
    *,
    user_id: str,
    notification_id: str,
    notifications_table=None,
) -> dict:
    """Mark a single owned notification as read."""
    tbl = get_notifications_table(notifications_table)
    existing = tbl.get_item(Key={"notificationId": notification_id}).get("Item")
    if not existing:
        raise NotificationNotFoundError("Notification not found.")
    if existing.get("recipientId") != user_id:
        raise NotificationForbiddenError("You cannot update another user's notification.")

    if existing.get("isRead"):
        return existing

    now = _now_iso()
    try:
        resp = tbl.update_item(
            Key={"notificationId": notification_id},
            UpdateExpression="SET #ir = :true, #ra = :now",
            ExpressionAttributeNames={"#ir": "isRead", "#ra": "readAt", "#r": "recipientId"},
            ExpressionAttributeValues={":true": True, ":now": now, ":recipientId": user_id},
            ConditionExpression="attribute_exists(notificationId) AND #r = :recipientId",
            ReturnValues="ALL_NEW",
        )
        return resp["Attributes"]
    except Exception as exc:
        if is_conditional_check_failed(exc):
            raise NotificationForbiddenError("Notification update rejected.") from exc
        raise


def mark_all_notifications_read(
    *,
    user_id: str,
    notifications_table=None,
) -> dict:
    """Mark all unread notifications owned by caller as read."""
    tbl = get_notifications_table(notifications_table)
    now = _now_iso()
    updated = 0
    query_kwargs = {
        "IndexName": "recipientId-createdAt-index",
        "KeyConditionExpression": "#r = :recipientId",
        "ExpressionAttributeNames": {"#r": "recipientId"},
        "ExpressionAttributeValues": {":recipientId": user_id},
    }
    while True:
        resp = tbl.query(**query_kwargs)
        for item in resp.get("Items", []):
            if not item.get("isRead"):
                tbl.update_item(
                    Key={"notificationId": item["notificationId"]},
                    UpdateExpression="SET #ir = :true, #ra = :now",
                    ExpressionAttributeNames={"#ir": "isRead", "#ra": "readAt", "#r": "recipientId"},
                    ExpressionAttributeValues={":true": True, ":now": now, ":recipientId": user_id},
                    ConditionExpression="attribute_exists(notificationId) AND #r = :recipientId",
                    ReturnValues="ALL_NEW",
                )
                updated += 1
        lk = resp.get("LastEvaluatedKey")
        if not lk:
            break
        query_kwargs["ExclusiveStartKey"] = lk
    return {"updated": updated}
