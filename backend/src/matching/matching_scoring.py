import re
from datetime import datetime, timezone

from matching.matching_filters import (
    DEFAULT_SERVICE_RADIUS_KM,
    haversine_km,
    parse_coordinates,
)
from matching.matching_models import (
    CATEGORY_COMPATIBILITY,
    URGENCY_SCORES,
    FactorBreakdown,
    MatchWeights,
)


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in re.findall(r"[a-z0-9]+", str(text or "").lower())
        if len(tok) >= 3
    }


def score_geographic(
    *,
    ngo: dict,
    requirement: dict | None,
    donation: dict,
    weight: float,
) -> FactorBreakdown:
    ngo_coords = parse_coordinates(requirement or {}) or parse_coordinates(ngo)
    don_coords = parse_coordinates(donation)
    ngo_city = str((requirement or {}).get("city") or ngo.get("city") or "").strip()
    don_city = str(donation.get("city") or "").strip()

    if ngo_coords and don_coords:
        dist = haversine_km(ngo_coords[0], ngo_coords[1], don_coords[0], don_coords[1])
        radius = float(
            (requirement or {}).get("serviceRadiusKm")
            or ngo.get("serviceRadiusKm")
            or DEFAULT_SERVICE_RADIUS_KM
        )
        if dist <= 5.0:
            ratio = 1.0
        else:
            ratio = max(0.65, 1.0 - 0.35 * ((dist - 5.0) / max(1.0, radius - 5.0)))
        pts = round(ratio * weight, 2)
        return FactorBreakdown(
            name="geographic",
            score=pts,
            max_score=weight,
            explanation=f"{dist} km away within {radius:.0f} km service area.",
            distance_km=dist,
            approximate=False,
        )

    if ngo_city and don_city and ngo_city.lower() == don_city.lower():
        # Lower confidence than verified in-radius coordinates (0.60 max)
        pts = round(0.60 * weight, 2)
        return FactorBreakdown(
            name="geographic",
            score=pts,
            max_score=weight,
            explanation=f"Same city ({don_city}); coordinates unavailable (approximate match).",
            limitations=["Coordinates unavailable; exact distance not computed."],
            approximate=True,
        )

    if ngo_city and don_city:
        pts = round(0.20 * weight, 2)
        return FactorBreakdown(
            name="geographic",
            score=pts,
            max_score=weight,
            explanation=f"Different city ({don_city} vs {ngo_city}); cross-city collection needed.",
            limitations=["Different city and no coordinates; transport feasibility lowered."],
            approximate=True,
        )

    pts = round(0.15 * weight, 2)
    return FactorBreakdown(
        name="geographic",
        score=pts,
        max_score=weight,
        explanation="City or coordinates missing; location match confidence is low.",
        limitations=["Missing location coordinates or city."],
        approximate=True,
    )


def score_item(
    *,
    requirement: dict | None,
    donation: dict,
    weight: float,
) -> FactorBreakdown:
    don_cat = str(donation.get("category") or "").strip()
    if requirement is None:
        return FactorBreakdown(
            name="item",
            score=round(0.60 * weight, 2),
            max_score=weight,
            explanation=f"Available category: {don_cat} (no active requirement filter).",
            limitations=["No matching NGO requirement linked; generic category score applied."],
        )

    req_cat = str(requirement.get("category") or "").strip()
    compat_ratio = CATEGORY_COMPATIBILITY.get(req_cat, {req_cat: 1.0}).get(don_cat, 0.0)
    base_ratio = 0.85 if compat_ratio == 1.0 else round(0.55 * compat_ratio, 4)

    req_tokens = _tokenize(
        f"{requirement.get('itemName', '')} {requirement.get('description', '')}"
    )
    don_tokens = _tokenize(
        f"{donation.get('title', '')} {donation.get('description', '')}"
    )
    kw_bonus = 0.0
    if req_tokens and don_tokens:
        overlap = len(req_tokens & don_tokens) / max(1, len(req_tokens))
        kw_bonus = min(0.15, round(0.15 * overlap, 4))

    total_ratio = min(1.0, base_ratio + kw_bonus)
    pts = round(total_ratio * weight, 2)

    if compat_ratio == 1.0:
        reason = f"Exact category match ({don_cat})"
        if kw_bonus > 0:
            reason += " with matching item keywords."
        else:
            reason += "."
    else:
        reason = f"Compatible winter-essential category ({don_cat} for {req_cat})."

    return FactorBreakdown(
        name="item",
        score=pts,
        max_score=weight,
        explanation=reason,
    )


def score_quantity(
    *,
    requirement: dict | None,
    donation: dict,
    weight: float,
) -> FactorBreakdown:
    avail = int(donation.get("quantityAvailable", 0) or 0)
    unit = str(donation.get("unit") or "pieces")

    if requirement is None:
        ratio = min(1.0, avail / 20.0)
        return FactorBreakdown(
            name="quantity",
            score=round(max(0.3, ratio) * weight, 2),
            max_score=weight,
            explanation=f"{avail} {unit} available.",
            limitations=["No specific NGO requirement quantity specified."],
        )

    remaining = max(1, int(requirement.get("remainingQuantity", 1) or 1))
    if avail >= remaining:
        # Full fulfillment always scores >= 0.95 of quantity weight; tight fits score 1.0
        surplus_penalty = min(0.05, max(0.0, (avail - remaining) / max(remaining * 10.0, 10.0)))
        pts = round((1.0 - surplus_penalty) * weight, 2)
        return FactorBreakdown(
            name="quantity",
            score=pts,
            max_score=weight,
            explanation=f"Donation has {avail} {unit} available, fully fulfilling remaining {remaining} needed.",
        )

    fill_ratio = avail / remaining
    # Partial fulfillment capped below full fulfillment (max 0.85 * weight)
    pts = round(max(0.15, fill_ratio * 0.85) * weight, 2)
    pct = round(fill_ratio * 100)
    return FactorBreakdown(
        name="quantity",
        score=pts,
        max_score=weight,
        explanation=f"Partial fulfillment: {avail} {unit} covers {pct}% of remaining {remaining} needed.",
    )


def score_urgency(
    *,
    requirement: dict | None,
    donation: dict,
    weight: float,
    now: datetime | None = None,
) -> FactorBreakdown:
    if requirement is None:
        return FactorBreakdown(
            name="urgency",
            score=round(0.45 * weight, 2),
            max_score=weight,
            explanation="Standard urgency (no requirement urgency tier linked).",
            limitations=["No NGO requirement urgency or deadline specified."],
        )

    urg = str(requirement.get("urgency") or "MEDIUM").strip().upper()
    urg_ratio = URGENCY_SCORES.get(urg, 0.55)
    deadline_raw = str(requirement.get("requiredByDate") or "").strip()
    current_dt = now or datetime.now(timezone.utc)
    limitations: list[str] = []

    if deadline_raw:
        try:
            dl_dt = datetime.fromisoformat(deadline_raw)
            if dl_dt.tzinfo is None:
                dl_dt = dl_dt.replace(tzinfo=timezone.utc)
            days_left = (dl_dt.date() - current_dt.date()).days
            if days_left <= 2:
                dl_ratio = 1.0
                dl_note = "deadline within 2 days"
            elif days_left <= 7:
                dl_ratio = 0.80
                dl_note = "deadline within 7 days"
            elif days_left <= 14:
                dl_ratio = 0.55
                dl_note = "deadline within 14 days"
            else:
                dl_ratio = 0.35
                dl_note = f"deadline in {days_left} days"
        except ValueError:
            dl_ratio = 0.30
            dl_note = "invalid deadline format"
            limitations.append("Requirement deadline date format could not be parsed.")
    else:
        dl_ratio = 0.30
        dl_note = "no deadline set"
        limitations.append("Requirement has no target required-by date.")

    pts = round(((0.70 * urg_ratio) + (0.30 * dl_ratio)) * weight, 2)
    return FactorBreakdown(
        name="urgency",
        score=pts,
        max_score=weight,
        explanation=f"{urg.title()} urgency requirement ({dl_note}).",
        limitations=limitations,
    )


def score_operational(
    *,
    ngo: dict,
    requirement: dict | None,
    donation: dict,
    weight: float,
    now: datetime | None = None,
) -> FactorBreakdown:
    pickup_cap = str(
        (requirement or {}).get("pickupCapability")
        or ngo.get("pickupCapability")
        or ""
    ).strip().upper()
    don_avail = str(donation.get("pickupAvailability") or "").strip()
    limitations: list[str] = []

    if not pickup_cap:
        cap_ratio = 0.55
        limitations.append("NGO pickup capability not configured; confidence reduced.")
    elif pickup_cap in {"FULL_PICKUP", "FLEXIBLE"}:
        cap_ratio = 1.0
    else:
        cap_ratio = 0.75

    if not don_avail:
        avail_ratio = 0.50
        limitations.append("Donation pickup availability unspecified.")
    elif don_avail == "Flexible":
        avail_ratio = 1.0
    else:
        avail_ratio = 0.85

    # Mild freshness factor for older donations
    fresh_penalty = 0.0
    created_raw = donation.get("createdAt")
    if created_raw:
        try:
            cr_dt = datetime.fromisoformat(str(created_raw))
            if cr_dt.tzinfo is None:
                cr_dt = cr_dt.replace(tzinfo=timezone.utc)
            age_days = max(0, ((now or datetime.now(timezone.utc)) - cr_dt).days)
            if age_days > 14:
                fresh_penalty = min(0.20, (age_days - 14) * 0.01)
                limitations.append(f"Listing is {age_days} days old.")
        except ValueError:
            pass

    ratio = max(0.20, ((0.60 * cap_ratio) + (0.40 * avail_ratio)) - fresh_penalty)
    pts = round(ratio * weight, 2)
    return FactorBreakdown(
        name="operational",
        score=pts,
        max_score=weight,
        explanation=f"Pickup availability is {don_avail or 'unspecified'}; NGO capability: {pickup_cap or 'Standard'}.",
        limitations=limitations,
    )


def score_all_factors(
    *,
    ngo: dict,
    requirement: dict | None,
    donation: dict,
    weights: MatchWeights,
    now: datetime | None = None,
) -> list[FactorBreakdown]:
    return [
        score_geographic(ngo=ngo, requirement=requirement, donation=donation, weight=weights.geographic),
        score_item(requirement=requirement, donation=donation, weight=weights.item),
        score_quantity(requirement=requirement, donation=donation, weight=weights.quantity),
        score_urgency(requirement=requirement, donation=donation, weight=weights.urgency, now=now),
        score_operational(ngo=ngo, requirement=requirement, donation=donation, weight=weights.operational, now=now),
    ]
