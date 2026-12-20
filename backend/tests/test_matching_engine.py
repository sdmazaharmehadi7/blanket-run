import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_SRC = Path(__file__).resolve().parents[1] / "src"
if str(BACKEND_SRC) not in sys.path:
    sys.path.insert(0, str(BACKEND_SRC))

from matching.matching_filters import check_hard_eligibility, haversine_km  # noqa: E402
from matching.matching_models import MatchWeights  # noqa: E402
from matching.matching_service import evaluate_candidate, rank_matches_for_ngo  # noqa: E402


def _ngo(**overrides):
    base = {
        "userId": "ngo-1",
        "role": "NGO",
        "status": "ACTIVE",
        "fullName": "Vijayawada Winter Shelter",
        "city": "Vijayawada",
        "pickupCapability": "FULL_PICKUP",
        "serviceRadiusKm": 40,
    }
    base.update(overrides)
    return base


def _req(**overrides):
    base = {
        "requirementId": "req-1",
        "ngoId": "ngo-1",
        "category": "Blankets",
        "itemName": "Heavy wool blankets",
        "requiredQuantity": 10,
        "remainingQuantity": 8,
        "minCondition": "Gently Used",
        "urgency": "HIGH",
        "requiredByDate": (datetime.now(timezone.utc) + timedelta(days=3)).date().isoformat(),
        "city": "Vijayawada",
        "serviceRadiusKm": 40,
        "pickupCapability": "FULL_PICKUP",
        "allowPartial": True,
        "status": "ACTIVE",
    }
    base.update(overrides)
    return base


def _don(**overrides):
    base = {
        "donationId": "don-1",
        "category": "Blankets",
        "title": "10 heavy wool blankets",
        "description": "Clean heavy winter wool blankets ready for shelter.",
        "quantity": 10,
        "quantityAvailable": 10,
        "quantityAllocated": 0,
        "unit": "pieces",
        "condition": "Gently Used",
        "city": "Vijayawada",
        "pickupAddress": "99 Private Donor Lane",
        "pickupAvailability": "Flexible",
        "status": "AVAILABLE",
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    base.update(overrides)
    return base


def test_hard_filters_reject_ineligible_donations_and_never_leak_pickup_address():
    ngo = _ngo()
    req = _req()

    # Incompatible category rejected
    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=_don(category="Jackets")).eligible
    # Cancelled / completed / 0-qty rejected
    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=_don(status="CANCELLED")).eligible
    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=_don(status="COMPLETED")).eligible
    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=_don(quantityAvailable=0)).eligible
    # Below minimum condition rejected
    assert not check_hard_eligibility(ngo=ngo, requirement=_req(minCondition="New"), donation=_don(condition="Gently Used")).eligible
    # Partial disallowed when donation < remaining
    assert not check_hard_eligibility(ngo=ngo, requirement=_req(allowPartial=False, remainingQuantity=12), donation=_don(quantityAvailable=10)).eligible
    # DROP_OFF_ONLY NGO incompatible with pickup
    assert not check_hard_eligibility(ngo=_ngo(pickupCapability="DROP_OFF_ONLY"), requirement=_req(pickupCapability="DROP_OFF_ONLY"), donation=_don()).eligible
    # Stale donation rejected
    old_iso = (datetime.now(timezone.utc) - timedelta(days=120)).isoformat()
    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=_don(createdAt=old_iso)).eligible

    # Address never exposed in match output
    match = evaluate_candidate(ngo=ngo, requirement=req, donation=_don())
    assert match is not None
    assert "pickupAddress" not in match["donation"]
    assert match["matchScore"] >= 70
    assert match["matchQuality"] in {"Good Match", "Excellent Match"}
    assert len(match["reasons"]) == 5


def test_geographic_coordinates_haversine_and_outside_service_radius():
    ngo = _ngo(latitude=16.5062, longitude=80.6480, serviceRadiusKm=30)
    req = _req(latitude=16.5062, longitude=80.6480, serviceRadiusKm=30)

    near = _don(donationId="near", latitude=16.5200, longitude=80.6500)  # ~1.5 km
    mid = _don(donationId="mid", latitude=16.6500, longitude=80.7000)   # ~17 km
    far_outside = _don(donationId="far", latitude=17.3850, longitude=78.4867)  # ~250 km
    no_coords = _don(donationId="fallback")  # Same city fallback (lower confidence)

    assert not check_hard_eligibility(ngo=ngo, requirement=req, donation=far_outside).eligible

    ranked = rank_matches_for_ngo(ngo=ngo, requirements=[req], donations=[far_outside, no_coords, mid, near])
    ids = [r["donation"]["donationId"] for r in ranked]
    assert ids == ["near", "mid", "fallback"]
    assert ranked[0]["isApproximateLocation"] is False
    assert ranked[0]["distanceKm"] == haversine_km(16.5062, 80.6480, 16.5200, 80.6500)
    assert ranked[2]["isApproximateLocation"] is True
    assert ranked[0]["matchScore"] > ranked[1]["matchScore"] > ranked[2]["matchScore"]


def test_full_vs_partial_quantity_urgency_and_deterministic_ordering():
    ngo = _ngo()
    req_urgent = _req(requirementId="r-hi", urgency="CRITICAL", remainingQuantity=10)
    req_low = _req(requirementId="r-lo", urgency="LOW", category="Jackets", itemName="Winter jackets", remainingQuantity=10, requiredByDate="")

    d_full = _don(donationId="d-full", quantityAvailable=10)
    d_part = _don(donationId="d-part", quantityAvailable=3)
    d_jacket = _don(donationId="d-jac", category="Jackets", title="Winter jackets", quantityAvailable=10)

    fixed_now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)
    ranked_1 = rank_matches_for_ngo(ngo=ngo, requirements=[req_low, req_urgent], donations=[d_part, d_jacket, d_full], now=fixed_now)
    ranked_2 = rank_matches_for_ngo(ngo=ngo, requirements=[req_urgent, req_low], donations=[d_full, d_part, d_jacket], now=fixed_now)

    # Completely deterministic regardless of input order
    assert ranked_1 == ranked_2
    assert ranked_1[0]["donation"]["donationId"] == "d-full"
    assert ranked_1[0]["matchScore"] > ranked_1[1]["matchScore"]
    # Urgent blankets beat low-urgency jackets
    assert ranked_1[0]["urgency"] == "CRITICAL"


def test_configurable_weights_and_filters():
    custom = MatchWeights(geographic=10, item=10, quantity=60, urgency=10, operational=10)
    assert custom.total() == 100.0
    ngo = _ngo()
    req = _req(remainingQuantity=10)
    res_full = evaluate_candidate(ngo=ngo, requirement=req, donation=_don(quantityAvailable=10), weights=custom)
    res_part = evaluate_candidate(ngo=ngo, requirement=req, donation=_don(quantityAvailable=2), weights=custom)
    assert res_full["matchScore"] - res_part["matchScore"] >= 40


def test_matching_breakdown_keys_sum_strictly_to_match_score():
    ngo = _ngo(latitude=16.5062, longitude=80.6480, serviceRadiusKm=30)
    req = _req(latitude=16.5062, longitude=80.6480, serviceRadiusKm=30, remainingQuantity=15)
    don = _don(latitude=16.6100, longitude=80.6900, quantityAvailable=11)
    res = evaluate_candidate(ngo=ngo, requirement=req, donation=don)
    bd = res["breakdown"]
    assert set(bd.keys()) == {"geographic", "item", "quantity", "urgency", "operational"}
    total_factor_scores = sum(v["score"] for v in bd.values())
    total_max_scores = sum(v["maxScore"] for v in bd.values())
    assert total_max_scores == 100
    assert total_factor_scores == res["matchScore"]
    assert all(0 <= v["score"] <= v["maxScore"] for v in bd.values())
    assert bd["geographic"]["score"] > 0
    assert bd["item"]["score"] > 0
    assert bd["quantity"]["score"] > 0
