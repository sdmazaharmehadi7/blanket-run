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
    breakdown: dict[str, dict] = {}
    if max_total > 0 and factors:
        scale = 100.0 / max_total
        exact_scores = [max(0.0, min(f.max_score * scale, f.score * scale)) for f in factors]
        max_ints = [int(round(f.max_score * scale)) for f in factors]
        int_scores = [min(max_ints[idx], int(exact_scores[idx] + 1e-9)) for idx in range(len(factors))]
        remainder_target = max(0, min(sum(max_ints), score_int) - sum(int_scores))
        remainders = sorted(
            range(len(factors)),
            key=lambda idx: (exact_scores[idx] - int_scores[idx], max_ints[idx] - int_scores[idx]),
            reverse=True,
        )
        for idx in remainders:
            if remainder_target <= 0:
                break
            if int_scores[idx] < max_ints[idx]:
                int_scores[idx] += 1
                remainder_target -= 1
        for idx, f in enumerate(factors):
            breakdown[f.name] = {
                "score": int_scores[idx],
                "rawScore": f.score,
                "maxScore": max_ints[idx],
                "explanation": f.explanation,
            }
    else:
        breakdown = {
            f.name: {
                "score": int(round(f.score)),
                "rawScore": f.score,
                "maxScore": int(round(f.max_score)),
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
