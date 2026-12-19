from dataclasses import dataclass, field


@dataclass(frozen=True)
class MatchWeights:
    geographic: float = 30.0
    item: float = 25.0
    quantity: float = 20.0
    urgency: float = 15.0
    operational: float = 10.0

    def total(self) -> float:
        return (
            self.geographic
            + self.item
            + self.quantity
            + self.urgency
            + self.operational
        )


DEFAULT_WEIGHTS = MatchWeights()

CONDITION_RANK = {
    "Used - Good": 1,
    "Gently Used": 2,
    "New": 3,
}

URGENCY_SCORES = {
    "CRITICAL": 1.0,
    "HIGH": 0.80,
    "MEDIUM": 0.55,
    "LOW": 0.30,
}

# Explicit compatibility map: target category -> {compatible category: ratio}
CATEGORY_COMPATIBILITY = {
    "Blankets": {"Blankets": 1.0},
    "Jackets": {"Jackets": 1.0, "Winter Clothes": 0.65},
    "Sweaters": {"Sweaters": 1.0, "Winter Clothes": 0.65},
    "Winter Clothes": {"Winter Clothes": 1.0, "Jackets": 0.65, "Sweaters": 0.65},
    "Other": {"Other": 1.0},
}


@dataclass(frozen=True)
class HardFilterResult:
    eligible: bool
    reasons: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class FactorBreakdown:
    name: str
    score: float
    max_score: float
    explanation: str
    limitations: list[str] = field(default_factory=list)
    distance_km: float | None = None
    approximate: bool = False
