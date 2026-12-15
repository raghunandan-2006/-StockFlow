"""F17. Bounded, ephemeral training and evaluation. JSON over private pipes only."""
import hashlib
import json
import platform
import sys
from datetime import datetime, timezone
from time import perf_counter

import numpy as np
import pandas as pd
import sklearn

from .data_preparation.calendar import calendar, eligibility
from .data_preparation.synthetic import synthetic
from .feature_engineering.windows import features, FEATURES
from .forecasting.backtest import forecast


def batch(items, required, recent):
    if not 1 <= len(items) <= 100:
        raise ValueError("Batch size")
    if len({(s["business"], s["branch"], s["cutoff"]) for s in items}) != 1:
        raise ValueError("Mixed scope")
    if len({s["product"] for s in items}) != len(items):
        raise ValueError("Duplicate product")
    started = datetime.now(timezone.utc).isoformat()
    times = dict(features=0., training=0., prediction=0.)
    results = []
    for item in items:
        if not item["active"]:
            continue
        start = perf_counter()
        df = calendar(item)
        x = features(df.target)
        ok = eligibility(df.target, required, recent)
        times["features"] += perf_counter() - start
        history = [dict(date=str(day.date()), observed=None if pd.isna(row.sales) else float(row.sales),
                        demand=None if pd.isna(row.target) else row.target,
                        stockout=None if pd.isna(row.stockout) else bool(row.stockout))
                   for day, row in df.tail(30).iterrows()]
        results.append(dict(product=item["product"], unit=item["unit"], history=history,
                            observed=int(df.target.count()), days=len(df),
                            forecasts=[forecast(df.target, x, ok, h, item["unit"], times)
                                       for h in (7, 14, 30)]))
    source = json.dumps(items, sort_keys=True, allow_nan=False).encode()
    return dict(version="direct-v1", trained=started, cutoff=items[0]["cutoff"],
                features=FEATURES, required=required, recent=recent,
                versions=[platform.python_version(), np.__version__, pd.__version__, sklearn.__version__],
                sha256=hashlib.sha256(source).hexdigest(), seconds=times, results=results)


def demo():
    data = list(synthetic())
    for branch in ("north", "south"):
        report = batch([s for s in data if s["branch"] == branch], 28, 5)
        print("Synthetic", branch, sum(r["days"] for r in report["results"]), report["seconds"])
        for row in report["results"]:
            for f in row["forecasts"]:
                scores = f["test"].get("scores", {})
                print(row["product"], row["unit"], f["horizon"], f["method"],
                      f.get("baseline"), f["test"].get("train"),
                      *(round(scores[k]["mae"], 4) if k in scores else "-"
                        for k in ["last", "seasonal", "mean", "zero", "ridge"]),
                      scores.get(f["method"]))


if __name__ == "__main__":
    if sys.argv[1:] == ["--synthetic"]:
        demo()
    elif sys.argv[1:] == ["--pipe"]:
        raw = sys.stdin.buffer.read(16_000_001)
        if len(raw) > 16_000_000:
            raise ValueError("Extract too large")
        request = json.loads(raw)
        report = batch(request["items"], request["required"], request["recent"])
        report["inputHash"] = hashlib.sha256(raw).hexdigest()
        print(json.dumps(report, allow_nan=False))
    else:
        raise SystemExit("Use --synthetic or the StockFlow job runner")
