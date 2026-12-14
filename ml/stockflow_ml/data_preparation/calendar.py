"""F17. Validate one scoped daily extract. No forward fill across gaps."""
from datetime import date
from decimal import Decimal

import numpy as np
import pandas as pd


def calendar(item):
    if item["unit"] not in ("each", "kg") or type(item["active"]) is not bool:
        raise ValueError("Invalid catalog metadata")
    if not all(item[k] for k in ("business", "branch", "product", "category")):
        raise ValueError("Incomplete scope")
    cutoff = date.fromisoformat(item["cutoff"])
    days = item["days"]
    if not 1 <= len(days) <= 366:
        raise ValueError("History outside bounds")
    index = pd.date_range(end=cutoff, periods=366)
    for row in days:
        if pd.Timestamp(date.fromisoformat(row["date"])) not in index:
            raise ValueError("Outside snapshot")
        for key in ("trading", "stockout", "listed"):
            if type(row[key]) is not bool:
                raise ValueError("Invalid observation flag")
        for key in ("sales", "returns", "opening", "adjustments", "receipts", "price"):
            if key == "price" and row[key] is None and not float(row["sales"]):
                continue
            v = Decimal(str(row[key]))
            if not v.is_finite() or abs(v) >= 10**15 or (key != "adjustments" and v < 0):
                raise ValueError("Invalid quantity or price")
            if key != "price" and v % (1 if item["unit"] == "each" else Decimal(".001")):
                raise ValueError("Unit precision")
        if float(row["sales"]) and not row["trading"]:
            raise ValueError("Inconsistent trading signal")
    frame = pd.DataFrame(days)
    frame.index = pd.to_datetime(frame.pop("date"))
    if not frame.index.is_unique:
        raise ValueError("Duplicate day")
    frame = frame.reindex(index[index >= frame.index.min()])
    # A delivery cannot establish all-day availability if opening stock was zero.
    empty = frame.opening.astype(float).eq(0)
    frame["stockout"] = (frame.stockout.astype("boolean") | empty).where(frame.listed.eq(True))
    frame["sales"] = frame.sales.astype(float).where(frame.trading.eq(True))
    frame["target"] = frame.sales.where(frame.stockout.eq(False))
    return frame


def eligibility(series, required, recent):
    count = series.notna().astype(int)
    ok = (count.rolling(42, min_periods=1).sum() >= required) & (
        count.rolling(7, min_periods=1).sum() >= recent)
    return np.r_[False, ok.to_numpy()]
