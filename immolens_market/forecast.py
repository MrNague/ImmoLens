"""Monthly valuation from the market index and a damped growth scenario."""

from datetime import date
import math
from statistics import stdev

LAST_YEAR = 2050
DAMPING = 0.85
DECAY = -math.log(DAMPING)
Z80 = 1.2816


def _ordinal(day: date) -> int:
    return day.year * 12 + day.month - 1


def _month(ordinal: int) -> date:
    return date(ordinal // 12, ordinal % 12 + 1, 1)


class MarketForecast:
    def __init__(self, market: dict, region_id: str):
        year, month = map(int, market["index_start"].split("-"))
        self.start = _ordinal(date(year, month, 1))
        self.end = _ordinal(date(LAST_YEAR, 12, 1))
        national = market["national"]
        regions = market["regions"]
        self.region = next((region for region in regions if region["id"] == region_id), national)
        self.last = len(national["index"]) - 1
        self.anchor = _month(self.start + self.last)
        self.known = self.last + len(national.get("observed") or [])
        self.observation_interval = (market.get("benchmark") or {}).get("observation_interval_months")
        long_run = (market.get("price_index") or {}).get("long_run", {})
        self.target = math.log1p(long_run.get("growth", 0.03))
        self.volatility = long_run.get("volatility", 0.05)
        self.growth_sd = long_run.get("growth_sd", 0.01)
        self.national_observed = national.get("observed") or []
        self.rate_years = min(5, self.known // 12)
        self.recent = self.target
        self.spread = 0.03
        if self.rate_years:
            rates = [self._recent(region) for region in regions]
            regional_spread = stdev(rates) if len(rates) > 1 else 0.03
            if self.region is national:
                weight = 1.0
            elif self.region.get("observed") is not None:
                weight = 0.8
            else:
                listings = self.region["listings"]
                weight = listings / (listings + 300)
            self.recent = weight * self._recent(self.region) + (1 - weight) * self._recent(national)
            self.spread = regional_spread * math.sqrt(1 - weight)

    def _observed(self, region: dict) -> list:
        observed = region.get("observed")
        return self.national_observed if observed is None else observed

    def _known_level(self, region: dict, offset: int) -> float:
        if offset <= self.last:
            return region["index"][offset]
        observed = self._observed(region)
        return region["index"][self.last] * observed[min(offset - self.last, len(observed)) - 1]

    def _recent(self, region: dict) -> float:
        earlier = self._known_level(region, self.known - self.rate_years * 12)
        return math.log(self._known_level(region, self.known) / earlier) / self.rate_years

    def _level(self, offset: int) -> tuple[float, float]:
        """Price index level and additional log uncertainty at this month."""
        if offset <= self.last:
            return self._known_level(self.region, offset), 0.0
        indexed_sd = 0.04 if self._observed(self.region) else 0.0
        if offset <= self.known:
            return self._known_level(self.region, offset), indexed_sd
        years = (offset - self.known) / 12
        faded = -math.expm1(-DECAY * years) / DECAY
        log_growth = self.target * years + (self.recent - self.target) * faded
        sigma = math.sqrt(
            indexed_sd**2 + years * self.volatility**2
            + (self.spread * faded)**2 + (self.growth_sd * years)**2
        )
        return self._known_level(self.region, self.known) * math.exp(log_growth), sigma

    def _source(self, offset: int) -> str:
        if offset > self.known:
            return "scenario"
        if self.observation_interval:
            return "observed_index" if offset % self.observation_interval == 0 else "interpolated_index"
        return "observed_index" if offset > self.last else "market_data"

    def validate_date(self, when: date) -> None:
        if not self.start <= _ordinal(when) <= self.end:
            raise ValueError(f"Valuation date must be between {_month(self.start):%Y-%m} and {LAST_YEAR}-12")

    def build(self, anchor: dict, when: date, area: float, currency: str) -> dict:
        requested = _ordinal(when) - self.start
        anchor_level = self.region["index"][self.last]
        points = []
        current_factor = 1.0
        for offset in range(self.end - self.start + 1):
            level, sigma = self._level(offset)
            factor = level / anchor_level
            if offset == requested:
                current_factor = factor
            points.append({
                "month": _month(self.start + offset),
                "price": round(anchor["price"] * factor, 2),
                "low": None if anchor["low"] is None else round(anchor["low"] * factor * math.exp(-Z80 * sigma), 2),
                "high": None if anchor["high"] is None else round(anchor["high"] * factor * math.exp(Z80 * sigma), 2),
                "source": self._source(offset),
            })
        current = points[requested]
        later = requested > self.last
        projection = {
            "factor": current_factor,
            "from_month": self.anchor,
            "data_price": anchor["price"],
            "data_low": anchor["low"],
            "data_high": anchor["high"],
        } if later else None
        return {
            "currency": currency,
            "estimate": {
                **anchor,
                "price": current["price"],
                "price_per_m2": round(current["price"] / area, 2),
                "low": current["low"],
                "high": current["high"],
                "source": current["source"],
                "valuation_date": when,
                "market_factor": anchor["market_factor"] if later else self.region["index"][requested],
                "projection": projection,
                "warnings": [*anchor["warnings"], "VALUATION_AFTER_DATA_PERIOD"] if later else anchor["warnings"],
            },
            "forecast": {
                "anchor": points[self.last],
                "history": points[:self.last],
                "known_until": _month(self.start + self.known),
                "rate": math.expm1(self.recent),
                "rate_years": self.rate_years,
                "points": points[self.last + 1:],
            },
        }
