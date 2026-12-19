import json
import logging
import os
from services.donations_repo import (
    DonationConflictError,
    DonationForbiddenError,
    DonationNotFoundError,
    DonationValidationError,
    DonorRequiredError,
    StorageNotConfiguredError,
    cancel_donor_donation,
    create_donation,
    get_donor_donation,
    get_s3_client,
    list_donor_donations,
    update_donor_donation,
)
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)
PHOTOS_BUCKET_NAME = os.environ.get("PHOTOS_BUCKET_NAME", "")


def _attach_photo_urls(item_or_items, s3_client=None):
    bucket = PHOTOS_BUCKET_NAME or os.environ.get("PHOTOS_BUCKET_NAME", "")
    if not bucket:
        return item_or_items

    items = item_or_items if isinstance(item_or_items, list) else [item_or_items]
    has_keys = any(it.get("photoKeys") for it in items)
    if not has_keys:
        return item_or_items

    client = get_s3_client(s3_client)
    for it in items:
        keys = it.get("photoKeys") or []
        urls = []
        for k in keys:
            urls.append(
                client.generate_presigned_url(
                    "get_object",
                    Params={"Bucket": bucket, "Key": k},
                    ExpiresIn=300,
                )
            )
        it["photoUrls"] = urls
    return item_or_items


def lambda_handler(event, context, donations_table=None, users_table=None, s3_client=None):
    """Donor donation endpoints: /donations and /donations/{donationId}."""
    donor_id = get_verified_sub(event)
    if not donor_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    http_ctx = event.get("requestContext", {}).get("http", {})
    method = (http_ctx.get("method") or event.get("httpMethod") or "").upper()
    path = (http_ctx.get("path") or event.get("rawPath") or event.get("path") or "").rstrip("/")
    path_params = event.get("pathParameters") or {}
    query_params = event.get("queryStringParameters") or {}

    try:
        if method == "POST" and path.endswith("/donations"):
            try:
                payload = parse_json_body(event)
            except (json.JSONDecodeError, ValueError) as exc:
                return json_response(400, {"code": "INVALID_JSON", "message": str(exc)})
            item, created = create_donation(
                donor_id=donor_id,
                payload=payload,
                donations_table=donations_table,
                users_table=users_table,
                s3_client=s3_client,
            )
            return json_response(201 if created else 200, item)

        if method == "GET" and path.endswith("/donations"):
            raw_limit = query_params.get("limit", "20")
            try:
                limit = int(raw_limit)
            except ValueError:
                return json_response(
                    400, {"code": "VALIDATION_ERROR", "message": "Invalid limit parameter."}
                )
            data = list_donor_donations(
                donor_id=donor_id,
                limit=limit,
                next_token=query_params.get("nextToken"),
                donations_table=donations_table,
                users_table=users_table,
            )
            _attach_photo_urls(data.get("donations", []), s3_client=s3_client)
            return json_response(200, data)

        donation_id = (path_params.get("donationId") or "").strip()
        if not donation_id:
            return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})

        if method == "GET":
            item = get_donor_donation(
                donor_id=donor_id,
                donation_id=donation_id,
                donations_table=donations_table,
                users_table=users_table,
            )
            _attach_photo_urls(item, s3_client=s3_client)
            return json_response(200, item)

        if method == "PATCH":
            try:
                payload = parse_json_body(event)
            except (json.JSONDecodeError, ValueError) as exc:
                return json_response(400, {"code": "INVALID_JSON", "message": str(exc)})
            updated = update_donor_donation(
                donor_id=donor_id,
                donation_id=donation_id,
                payload=payload,
                donations_table=donations_table,
                users_table=users_table,
                s3_client=s3_client,
            )
            return json_response(200, updated)

        if method == "POST" and path.endswith("/cancel"):
            cancelled = cancel_donor_donation(
                donor_id=donor_id,
                donation_id=donation_id,
                donations_table=donations_table,
                users_table=users_table,
            )
            return json_response(200, cancelled)

        return json_response(404, {"code": "NOT_FOUND", "message": "Route not found."})
    except (DonorRequiredError, DonationForbiddenError) as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except DonationNotFoundError as exc:
        return json_response(404, {"code": "NOT_FOUND", "message": str(exc)})
    except DonationConflictError as exc:
        return json_response(409, {"code": "CONFLICT", "message": str(exc)})
    except DonationValidationError as exc:
        return json_response(400, {"code": "VALIDATION_ERROR", "message": str(exc)})
    except StorageNotConfiguredError as exc:
        return json_response(500, {"code": "STORAGE_NOT_CONFIGURED", "message": str(exc)})
    except Exception:
        logger.exception("Donor donation operation failed.")
        return json_response(
            500, {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        )
