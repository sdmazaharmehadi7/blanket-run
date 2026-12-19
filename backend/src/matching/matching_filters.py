import math
from datetime import datetime, timezone

from matching.matching_models import (
    CATEGORY_COMPATIBILITY,
    CONDITION_RANK,
    HardFilterResult,
)

DEFAULT_SERVICE_RADIUS_KM = 50.0
DEFAULT_MAX_STALE_DAYS = 90


def parse_coordinates(entity: dict) -> tuple[float, float] | None:
    """Return validated (lat, lon) if both exist and are finite non-zero-null coords."""
    lat_raw = entity.get("latitude")
    lon_raw = entity.get("longitude")
    if lat_raw in (None, "") or lon_raw in (None, ""):
        return None
    try:
        lat = float(lat_raw)
        lon = float(lon_raw)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    if lat < -90.0 or lat > 90.0 or lon < -180.0 or lon > 180.0:
        return None
    return (lat, lon)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    r_km = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = (
        math.sin(dp / 2) ** 2
        + math.cos(p1) * math.cos(p2) * (math.sin(dl / 2) ** 2)
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(r_km * c, 2)


def check_hard_eligibility(
    *,
    ngo: dict,
    requirement: dict | None,
    donation: dict,
    excluded_donation_ids: set[str] | None = None,
    now: datetime | None = None,
    max_stale_days: int = DEFAULT_MAX_STALE_DAYS,
) -> HardFilterResult:
    """Enforce mandatory hard filters before scoring; failed rules cannot be overridden."""
    reasons: list[str] = []
    current_dt = now or datetime.now(timezone.utc)

    if str(ngo.get("role", "")).upper() != "NGO" or str(ngo.get("status", "")).upper() != "ACTIVE":
        reasons.append("NGO account must be ACTIVE and verified.")

    don_id = donation.get("donationId", "")
    if excluded_donation_ids and don_id in excluded_donation_ids:
        reasons.append("Donation has already been accepted for this requirement or NGO.")

    don_status = str(donation.get("status", "")).upper()
    if don_status != "AVAILABLE":
        reasons.append(f"Donation status is {don_status}; must be AVAILABLE.")

    avail_qty = int(donation.get("quantityAvailable", 0) or 0)
    if avail_qty <= 0:
        reasons.append("Donation has zero remaining allocatable quantity.")

    expires_at = donation.get("expiresAt")
    if expires_at:
        try:
            exp_dt = datetime.fromisoformat(str(expires_at))
            if exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            if exp_dt < current_dt:
                reasons.append("Donation has expired.")
        except ValueError:
            pass

    created_at = donation.get("createdAt")
    if created_at and max_stale_days > 0:
        try:
            cr_dt = datetime.fromisoformat(str(created_at))
            if cr_dt.tzinfo is None:
                cr_dt = cr_dt.replace(tzinfo=timezone.utc)
            if (current_dt - cr_dt).days > max_stale_days:
                reasons.append(f"Donation is stale (older than {max_stale_days} days).")
        except ValueError:
            pass

    pickup_cap = str(
        (requirement or {}).get("pickupCapability")
        or ngo.get("pickupCapability")
        or ""
    ).upper()
    if pickup_cap == "DROP_OFF_ONLY":
        reasons.append("NGO cannot perform pickup collection (DROP_OFF_ONLY).")

    if requirement is not None:
        if str(requirement.get("status", "")).upper() != "ACTIVE":
            reasons.append("NGO requirement is not ACTIVE.")
        rem_qty = int(requirement.get("remainingQuantity", 0) or 0)
        if rem_qty <= 0:
            reasons.append("NGO requirement has no remaining quantity needed.")

        allow_partial = bool(requirement.get("allowPartial", True))
        if not allow_partial and avail_qty < rem_qty:
            reasons.append(
                f"Requirement requires full fulfillment ({rem_qty}) but only {avail_qty} available."
            )

        req_cat = str(requirement.get("category", "")).strip()
        don_cat = str(donation.get("category", "")).strip()
        compat_map = CATEGORY_COMPATIBILITY.get(req_cat, {req_cat: 1.0})
        if don_cat not in compat_map:
            reasons.append(
                f"Category '{don_cat}' is incompatible with required '{req_cat}'."
            )

        min_cond = str(requirement.get("minCondition", "")).strip()
        don_cond = str(donation.get("condition", "")).strip()
        if min_cond in CONDITION_RANK and don_cond in CONDITION_RANK:
            if CONDITION_RANK[don_cond] < CONDITION_RANK[min_cond]:
                reasons.append(
                    f"Donation condition '{don_cond}' is below minimum '{min_cond}'."
                )

        # Geographic service radius check only when reliable coordinates exist
        ngo_coords = parse_coordinates(requirement) or parse_coordinates(ngo)
        don_coords = parse_coordinates(donation)
        if ngo_coords and don_coords:
            dist = haversine_km(ngo_coords[0], ngo_coords[1], don_coords[0], don_coords[1])
            radius = float(
                requirement.get("serviceRadiusKm")
                or ngo.get("serviceRadiusKm")
                or DEFAULT_SERVICE_RADIUS_KM
            )
            if dist > radius:
                reasons.append(
                    f"Distance ({dist} km) exceeds NGO service radius ({radius} km)."
                )

    return HardFilterResult(eligible=len(reasons) == 0, reasons=reasons)
