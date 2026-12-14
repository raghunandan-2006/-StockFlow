"""F17. The forecast origin is the first day to predict, never a predictor."""
import numpy as np
import pandas as pd

FEATURES = ["lag1", "lag7", "mean7", "mean28", "std28", "trend",
            "observed28", "weekday_sin", "weekday_cos", "month"]


def features(series):
    # Append a single index entry for the live prediction. All windows end yesterday.
    history = series.reindex(pd.date_range(series.index[0], periods=len(series)+1)).shift(1)
    month = history.rolling(28, min_periods=1)
    week = history.rolling(7, min_periods=1).mean()
    phase = history.index.day_of_week * (2 * np.pi / 7)
    values = pd.DataFrame(dict(lag1=history, lag7=history.shift(6), mean7=week,
        mean28=month.mean(), std28=month.std(ddof=0), trend=week-month.mean(),
        observed28=month.count(), weekday_sin=np.sin(phase), weekday_cos=np.cos(phase),
        month=history.index.month))
    # Missing lags remain distinguishable from actual zeros.
    return values[FEATURES].fillna(-1).to_numpy(dtype=float)
