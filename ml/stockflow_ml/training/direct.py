"""F17. One local, direct multi-output estimator per SKU and horizon."""
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def baselines(past, horizon):
    valid = past[np.isfinite(past)]
    avg = np.nanmean(past[-28:])
    week = np.where(np.isfinite(past[-7:]), past[-7:], avg)
    return {"last": np.full(horizon, valid[-1]), "seasonal": np.resize(week, horizon),
            "mean": np.full(horizon, avg), "zero": np.zeros(horizon)}


def training_rows(x, y, eligible, origin, horizon):
    # Even the last complete training target must end strictly before origin.
    targets = np.lib.stride_tricks.sliding_window_view(y[:origin], horizon)
    keep = eligible[:len(targets)] & np.isfinite(targets).all(axis=1)
    return x[:len(targets)][keep], targets[keep]


def fit(train_x, train_y):
    return make_pipeline(StandardScaler(), Ridge(alpha=10)).fit(train_x, train_y)


def units(vector, unit):
    if not np.isfinite(vector).all():
        raise ValueError("Non-finite forecast")
    return np.maximum(vector, 0).round(0 if unit == "each" else 3)
