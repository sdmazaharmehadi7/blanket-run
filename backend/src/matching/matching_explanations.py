from matching.matching_models import FactorBreakdown


def match_quality_label(score: float) -> str:
    if score >= 85:
        return "Excellent Match"
    if score >= 70:
        return "Good Match"
    if score >= 50:
        return "Fair Match"
    return "Low Match"


def build_explanation_payload(factors: list[FactorBreakdown]) -> dict:
    raw_total = sum(f.score for f in factors)
    max_total = sum(f.max_score for f in factors)
    normalized = round((raw_total / max_total) * 100.0, 1) if max_total > 0 else 0.0
    score_int = min(100, max(0, int(round(normalized))))

    reasons = [f.explanation for f in factors if f.explanation]
    limitations: list[str] = []
    for f in factors:
        limitations.extend(f.limitations)

    geo = next((f for f in factors if f.name == "geographic"), None)
    breakdown = {
        f.name: {
            "score": f.score,
            "maxScore": f.max_score,
            "explanation": f.explanation,
        }
        for f in factors
    }

    return {
        "matchScore": score_int,
        "matchQuality": match_quality_label(score_int),
        "reasons": reasons,
        "limitations": limitations,
        "distanceKm": geo.distance_km if geo else None,
        "isApproximateLocation": geo.approximate if geo else True,
        "breakdown": breakdown,
    }
