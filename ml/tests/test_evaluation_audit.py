"""F17. Independent arithmetic and chronology checks for the synthetic report."""
from collections import Counter
from pathlib import Path

import numpy as np
import pytest

from ml.stockflow_ml.batch import batch
from ml.stockflow_ml.data_preparation.synthetic import synthetic


def reference(item):
    # A second implementation using calendar slices and a closed-form ridge solve.
    days = item["days"]
    y = np.array([r["sales"] if r["listed"] and r["trading"] and not r["stockout"]
                  else np.nan for r in days])
    def eligible(t):
        return (np.isfinite(y[max(0, t-42):t]).sum() >= 28 and
                np.isfinite(y[max(0, t-7):t]).sum() >= 5)

    x = {}
    for t in range(len(y)):
        if not eligible(t):
            continue
        past = y[t-28:t]
        week = np.nanmean(past[-7:])
        mean = np.nanmean(past)
        day = np.datetime64(days[t]["date"])
        phase = (int(day.astype(int)) + 3) % 7 * 2 * np.pi / 7
        x[t] = np.nan_to_num([past[-1], past[-7], week, mean, np.nanstd(past),
                              week-mean, np.isfinite(past).sum(), np.sin(phase),
                              np.cos(phase), int(str(day)[5:7])], nan=-1)

    def compare(t, h):
        # Only earlier origins with every target observed through t-1 qualify.
        starts = [i for i in x if i+h <= t and np.isfinite(y[i:i+h]).all()]
        a = np.stack([x[i] for i in starts])
        b = np.stack([y[i:i+h] for i in starts])
        scale = np.std(a, axis=0)
        scale[scale == 0] = 1
        z = (a - a.mean(axis=0)) / scale
        w = np.linalg.solve(z.T @ z + 10 * np.eye(a.shape[1]), z.T @ (b - b.mean(axis=0)))
        ridge = b.mean(axis=0) + (x[t] - a.mean(axis=0)) / scale @ w
        last = y[:t][np.isfinite(y[:t])][-1]
        mean = np.nanmean(y[t-28:t])
        seasonal = [y[t-7+i%7] if np.isfinite(y[t-7+i%7]) else mean for i in range(h)]
        values = dict(last=[last]*h, seasonal=seasonal, mean=[mean]*h, zero=[0]*h, ridge=ridge)
        precision = 3 if item["unit"] == "kg" else 0
        return len(starts), {name: np.maximum(p, 0).round(precision) - y[t:t+h]
                             for name, p in values.items()}

    return y, eligible, compare


def test_synthetic_report_against_independent_calculations():
    report = (Path(__file__).parents[2] / "docs/SYNTHETIC_RESULTS.md").read_text(encoding="utf8")
    rows = [[v.strip() for v in line.split("|")[1:-1]] for line in report.splitlines()
            if line.startswith("| ") and "Profile" not in line]
    assert len(rows) == 60
    assert Counter(r[11] for r in rows) == dict(ridge=13, mean=16, seasonal=5, last=12,
                                                zero=2, unavailable=12)
    data = list(synthetic())
    tested = 0
    for branch in ("north", "south"):
        items = [s for s in data if s["branch"] == branch]
        result = batch(items, 28, 5)
        assert result["sha256"] in report
        for item, series in zip(items, result["results"], strict=True):
            y, eligible, compare = reference(item)
            for h, f in zip((7, 14, 30), series["forecasts"], strict=True):
                row = rows.pop(0)
                assert row[:3] == [item["product"], item["unit"], str(h)]
                assert row[11] == f["method"]
                assert bool(f["daily"]) == eligible(270)
                if not eligible(240):
                    assert not f["validation"] and not f["test"] and row[12] == "—"
                    continue
                errors = []
                train_counts = []
                for t in range(240-3*h, 240, h):
                    if eligible(t) and np.isfinite(y[t:t+h]).all():
                        train_count, error = compare(t, h)
                        train_counts.append(train_count)
                        errors.append(error)
                assert train_counts == [fold["train"] for fold in f["folds"]]
                mae = {k: np.abs(np.concatenate([e[k] for e in errors])).mean()
                       for k in errors[0] if k != "ridge" or min(train_counts) >= 28}
                assert {k: v["mae"] for k, v in f["validation"].items()} == pytest.approx(mae)
                best = min(("last", "seasonal", "mean", "zero"), key=mae.get)
                chosen = "ridge" if mae.get("ridge", np.inf) < .95 * mae[best] else best
                assert f["baseline"] == row[10] == best
                assert f["method"] == (chosen if eligible(270) else "unavailable")
                actual = y[240:240+h]
                if not np.isfinite(actual).all():
                    assert not f["test"] and row[12] == "—"
                    continue
                tested += 1
                count, residuals = compare(240, h)
                test = f["test"]
                assert count == test["train"] == int(row[3])
                assert test["method"] == row[12] == chosen
                assert test["start"] == "2025-08-29" and test["end"] == item["days"][239+h]["date"]
                ref = sum(abs(residuals[best])) / h
                for i, (name, e) in enumerate(residuals.items()):
                    daily = sum(abs(e)) / h
                    assert float(row[i+5]) == pytest.approx(daily, abs=.00005001)
                    values = dict(n=h, mae=daily, rmse=(sum(e*e)/h)**.5,
                                  wape=sum(abs(e))/sum(actual) if sum(actual) else None,
                                  bias=sum(e)/h, improvement=1-daily/ref if ref else None)
                    assert test["scores"][name] == pytest.approx(values)
                    if name == chosen:
                        assert int(row[4]) == h
                        for field, value in zip(row[13:], list(values.values())[1:], strict=True):
                            if value is None:
                                assert field == "—"
                            else:
                                assert float(field) == pytest.approx(value, abs=.00005001)
    assert tested == 52 and not rows
