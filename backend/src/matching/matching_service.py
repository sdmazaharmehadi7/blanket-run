from datetime import datetime, timezone

from matching.matching_explanations import build_explanation_payload
from matching.matching_filters import check_hard_eligibility
from matching.matching_models import DEFAULT_WEIGHTS, MatchWeights
from matching.matching_scoring import score_all_factors


def sanitize_donation_for_matching(donation: dict) -> dict:
    """Never expose private donor pickupAddress in matching recommendations."""
    return {
        "donationId": donation.get("donationId", ""),
        "category": donation.get("category", ""),
        "title": donation.get("title", ""),
        "description": donation.get("description", ""),
        "quantity": int(donation.get("quantity", 0) or 0),
        "quantityAvailable": int(donation.get("quantityAvailable", 0) or 0),
        "quantityAllocated": int(donation.get("quantityAllocated", 0) or 0),
        "unit": donation.get("unit", "pieces"),
        "condition": donation.get("condition", ""),
        "city": donation.get("city", ""),
        "pickupAvailability": donation.get("pickupAvailability", ""),
        "photoUrls": donation.get("photoUrls", []),
        "status": donation.get("status", ""),
        "createdAt": donation.get("createdAt", ""),
    }


def evaluate_candidate(
    *,
    ngo: dict,
    requirement: dict | None,
    donation: dict,
    excluded_donation_ids: set[str] | None = None,
    weights: MatchWeights = DEFAULT_WEIGHTS,
    now: datetime | None = None,
) -> dict | None:
    """Evaluate one (donation, requirement) pair deterministically; return None if ineligible."""
    elig = check_hard_eligibility(
        ngo=ngo,
        requirement=requirement,
        donation=donation,
        excluded_donation_ids=excluded_donation_ids,
        now=now,
    )
    if not elig.eligible:
        return None

    factors = score_all_factors(
        ngo=ngo,
        requirement=requirement,
        donation=donation,
        weights=weights,
        now=now,
    )
    explained = build_explanation_payload(factors)
    current_iso = (now or datetime.now(timezone.utc)).isoformat()

    return {
        "donation": sanitize_donation_for_matching(donation),
        "requirementId": requirement.get("requirementId", "") if requirement else "",
        "requirementTitle": (
            requirement.get("itemName") or requirement.get("category", "")
            if requirement
            else "General Availability"
        ),
        "urgency": requirement.get("urgency", "MEDIUM") if requirement else "MEDIUM",
        "remainingNeeded": (
            int(requirement.get("remainingQuantity", 0) or 0)
            if requirement
            else int(donation.get("quantityAvailable", 0) or 0)
        ),
        "recommendedAt": current_iso,
        **explained,
    }


def rank_matches_for_ngo(
    *,
    ngo: dict,
    requirements: list[dict],
    donations: list[dict],
    excluded_donation_ids: set[str] | None = None,
    weights: MatchWeights = DEFAULT_WEIGHTS,
    filters: dict | None = None,
    sort_by: str = "best_match",
    limit: int = 20,
    now: datetime | None = None,
) -> list[dict]:
    """Deterministically rank eligible donations for an NGO across active requirements."""
    current_now = now or datetime.now(timezone.utc)
    active_reqs = [
        r
        for r in requirements
        if str(r.get("status", "")).upper() == "ACTIVE"
        and int(r.get("remainingQuantity", 0) or 0) > 0
    ]
    eval_reqs: list[dict | None] = active_reqs if active_reqs else [None]

    best_by_donation: dict[str, dict] = {}
    for don in donations:
        did = don.get("donationId", "")
        if not did:
            continue
        for req in eval_reqs:
            candidate = evaluate_candidate(
                ngo=ngo,
                requirement=req,
                donation=don,
                excluded_donation_ids=excluded_donation_ids,
                weights=weights,
                now=current_now,
            )
            if candidate is None:
                continue
            prev = best_by_donation.get(did)
            if prev is None or (
                candidate["matchScore"],
                candidate["remainingNeeded"],
            ) > (prev["matchScore"], prev["remainingNeeded"]):
                best_by_donation[did] = candidate

    results = list(best_by_donation.values())
    flt = filters or {}

    if flt.get("category"):
        target_cat = str(flt["category"]).strip().lower()
        results = [r for r in results if r["donation"]["category"].lower() == target_cat]
    if flt.get("city"):
        target_city = str(flt["city"]).strip().lower()
        results = [r for r in results if target_city in r["donation"]["city"].lower()]
    if flt.get("matchQuality"):
        target_q = str(flt["matchQuality"]).strip().lower()
        results = [r for r in results if r["matchQuality"].lower() == target_q]
    if flt.get("urgency"):
        target_u = str(flt["urgency"]).strip().upper()
        results = [r for r in results if str(r.get("urgency", "")).upper() == target_u]
    if flt.get("minQuantity"):
        min_q = int(flt["minQuantity"])
        results = [r for r in results if r["donation"]["quantityAvailable"] >= min_q]
    if flt.get("availability"):
        target_av = str(flt["availability"]).strip().lower()
        results = [
            r for r in results if r["donation"]["pickupAvailability"].lower() == target_av
        ]

    urgency_rank = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1}

    def sort_key(item: dict):
        don_id = item["donation"]["donationId"]
        if sort_by == "nearest":
            dkm = item["distanceKm"]
            return (
                0 if dkm is not None else 1,
                dkm if dkm is not None else 999999.0,
                -item["matchScore"],
                don_id,
            )
        if sort_by == "highest_quantity":
            return (-item["donation"]["quantityAvailable"], -item["matchScore"], don_id)
        if sort_by == "most_urgent":
            return (
                -urgency_rank.get(str(item.get("urgency", "")).upper(), 0),
                -item["matchScore"],
                don_id,
            )
        # Default: best_match (deterministic tie-breaker on donationId)
        return (-item["matchScore"], -item["donation"]["quantityAvailable"], don_id)

    results.sort(key=sort_key)
    safe_limit = max(1, min(50, int(limit)))
    return results[:safe_limit]
