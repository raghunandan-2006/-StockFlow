"""F17. Daily errors in a single measurement unit."""
import numpy as np


def metrics(actual, predicted, reference=None):
    y, p = np.asarray(actual, dtype=float), np.asarray(predicted, dtype=float)
    if not y.size or y.shape != p.shape or not np.isfinite([y, p]).all() or (y < 0).any():
        raise ValueError("Invalid comparison")
    errors = p - y
    mae = float(np.abs(errors).mean())
    return dict(n=int(y.size), mae=mae, rmse=float(np.sqrt(np.mean(errors**2))),
                bias=float(errors.mean()),
                wape=float(np.abs(errors).sum() / y.sum()) if y.sum() else None,
                improvement=1 - mae / reference if reference else None)


def choose(scores, baselines):
    best = min(baselines, key=lambda name: scores[name]["mae"])
    winner = min(scores, key=lambda name: scores[name]["mae"])
    # Fixed before testing. Prefer the simpler forecast within a 5% margin.
    if scores[winner]["mae"] >= 0.95 * scores[best]["mae"]:
        winner = best
    return best, winner
