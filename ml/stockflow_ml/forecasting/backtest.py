"""F17. Non-overlapping validation blocks and one untouched final test window."""
from time import perf_counter
import numpy as np
from ..training.direct import baselines, fit, training_rows, units
from ..evaluation.metrics import choose, metrics


def origins(size, horizon):
    # All horizons reserve the last 30 days before any model selection.
    test = size - 30
    return [test - k * horizon for k in (3, 2, 1)], test


def forecast(series, x, eligible, horizon, unit, times):
    y = series.to_numpy()

    def predict(origin, models=None):
        start = perf_counter()
        base = baselines(y[:origin], horizon)
        predictions = {k: units(v, unit) for k, v in base.items()}
        times["prediction"] += perf_counter() - start
        if origin < horizon:
            return predictions, 0
        train_x, train_y = training_rows(x, y, eligible, origin, horizon)
        if len(train_y) >= 28 and (models is None or "ridge" in models):
            start = perf_counter()
            model = fit(train_x, train_y)
            times["training"] += perf_counter() - start
            start = perf_counter()
            predictions["ridge"] = units(model.predict(x[origin:origin+1])[0], unit)
            times["prediction"] += perf_counter() - start
        return predictions, len(train_y)

    def window(origin):
        return dict(start=str(series.index[origin].date()),
                    end=str(series.index[origin+horizon-1].date()))

    def usable(origin):
        return (origin >= horizon and eligible[origin] and
                np.isfinite(y[origin:origin+horizon]).all())

    validation, test = origins(len(y), horizon)
    folds = []
    actual = []
    samples = []
    for origin in validation:
        if usable(origin):
            forecasts, rows = predict(origin)
            folds.append(forecasts)
            actual.extend(y[origin:origin+horizon])
            samples.append(dict(**window(origin), train=rows))
    scores = {}
    best = winner = "mean"
    if len(folds) >= 2:
        predictions = {name: np.concatenate([f[name] for f in folds])
                       for name in folds[0] if all(name in f for f in folds)}
        scores = {name: metrics(actual, p) for name, p in predictions.items()}
        best, winner = choose(scores, [n for n in scores if n != "ridge"])
        for name, p in predictions.items():
            scores[name] = metrics(actual, p, scores[best]["mae"])

    # Freeze choice before test. An incomplete test window yields no test score.
    test_scores = {}
    if usable(test):
        predicted, rows = predict(test)
        truth = y[test:test+horizon]
        ref = metrics(truth, predicted[best])["mae"]
        test_scores = dict(**window(test), train=rows, method=winner,
                           scores={k: metrics(truth, p, ref) for k, p in predicted.items()})
    # Today's eligibility cannot decide whether a historical comparison existed.
    if not eligible[-1]:
        result = dict(horizon=horizon, method="unavailable", daily=[], folds=samples,
                      validation=scores, test=test_scores)
        if scores or test_scores:
            result["baseline"] = best
        return result
    live, rows = predict(len(y), [winner])
    return dict(horizon=horizon, method=winner, baseline=best, daily=live[winner].tolist(),
                train=rows, folds=samples, validation=scores, test=test_scores)
