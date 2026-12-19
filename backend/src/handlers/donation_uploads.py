import json
import logging
import os
import uuid
from services.donations_repo import DonorRequiredError, get_s3_client, require_active_donor
from utils.http import get_verified_sub, json_response, parse_json_body

logger = logging.getLogger(__name__)

PHOTOS_BUCKET_NAME = os.environ.get("PHOTOS_BUCKET_NAME", "")
MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}


def lambda_handler(event, context, s3_client=None, users_table=None):
    """POST /donations/upload-url — generate a presigned S3 PUT URL scoped to the donor."""
    donor_id = get_verified_sub(event)
    if not donor_id:
        return json_response(
            401, {"code": "UNAUTHORIZED", "message": "Missing verified identity."}
        )

    try:
        require_active_donor(donor_id, users_table=users_table)
        payload = parse_json_body(event)
    except DonorRequiredError as exc:
        return json_response(403, {"code": "FORBIDDEN", "message": str(exc)})
    except (json.JSONDecodeError, ValueError) as exc:
        return json_response(400, {"code": "INVALID_JSON", "message": str(exc)})

    content_type = str(payload.get("contentType", "")).strip().lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        return json_response(
            400,
            {
                "code": "VALIDATION_ERROR",
                "message": "Only image/jpeg, image/png, and image/webp are supported.",
            },
        )

    if "fileSize" not in payload:
        return json_response(
            400,
            {
                "code": "VALIDATION_ERROR",
                "message": "Photo fileSize is required and must be between 1 byte and 5 MB.",
            },
        )

    size = payload.get("fileSize")
    if (
        isinstance(size, bool)
        or not isinstance(size, (int, float))
        or int(size) != size
        or size <= 0
        or size > MAX_FILE_SIZE_BYTES
    ):
        return json_response(
            400,
            {
                "code": "VALIDATION_ERROR",
                "message": "Photo size must be an integer between 1 byte and 5 MB.",
            },
        )

    bucket = PHOTOS_BUCKET_NAME or os.environ.get("PHOTOS_BUCKET_NAME", "")
    if not bucket:
        return json_response(
            500,
            {"code": "STORAGE_NOT_CONFIGURED", "message": "Photo storage is not configured."},
        )

    ext = ALLOWED_CONTENT_TYPES[content_type]
    object_key = f"donations/{donor_id}/{uuid.uuid4()}.{ext}"

    try:
        client = get_s3_client(s3_client)
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": bucket,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=300,
        )
        return json_response(
            200,
            {
                "uploadUrl": upload_url,
                "photoKey": object_key,
                "expiresIn": 300,
            },
        )
    except Exception:
        logger.exception("Failed to generate presigned upload URL.")
        return json_response(
            500, {"code": "INTERNAL_ERROR", "message": "Unable to prepare upload."}
        )
