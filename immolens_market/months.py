"""Month arithmetic and interpolation shared by the reference series."""

import numpy as np
import pandas as pd


def ordinal(year: int, month: int) -> int:
    """Months since year 0; month is 1-12."""
    return year * 12 + month - 1


def month_label(value: int) -> str:
    return f"{value // 12:04d}-{value % 12 + 1:02d}"


def monthly(points: pd.Series) -> pd.Series:
    """Log-linear interpolation between points, one value per month."""
    months = np.arange(points.index.min(), points.index.max() + 1)
    return pd.Series(np.exp(np.interp(months, points.index, np.log(points.to_numpy()))), index=months)
