"""F17 deterministic synthetic checks. No database credentials or external data."""
from copy import deepcopy
import numpy as np
import pytest
from ml.stockflow_ml.batch import batch
from ml.stockflow_ml.data_preparation.synthetic import synthetic
from ml.stockflow_ml.data_preparation.calendar import calendar, eligibility
from ml.stockflow_ml.evaluation.metrics import metrics, choose
from ml.stockflow_ml.feature_engineering.windows import features
from ml.stockflow_ml.forecasting.backtest import origins
from ml.stockflow_ml.training.direct import training_rows, units, baselines


@pytest.fixture
def sample():
    return next(synthetic())


def test_synthetic():
    rows = list(synthetic())
    assert rows == list(synthetic())
    assert len(rows) == 20 and {s["unit"] for s in rows} == {"kg", "each"}
    assert {s["branch"] for s in rows} == {"north", "south"}


def test_dates_and_zeros(sample):
    sample["days"].pop(-2)
    sample["days"][-1]["sales"] = 0
    values = calendar(sample).target
    assert np.isnan(values.iloc[-2]) and values.iloc[-1] == 0


@pytest.mark.parametrize("key", ["stockout", "trading", "listed"])
def test_censored(sample, key):
    sample["days"][-1].update(sales=0, **{key: key == "stockout"})
    assert np.isnan(calendar(sample).target.iloc[-1])


def test_returns_and_receipts_do_not_change_target(sample):
    original = calendar(sample).target
    sample["days"][-1].update(returns=20, receipts=100, adjustments=-2)
    assert calendar(sample).target.equals(original)


@pytest.mark.parametrize("change", [dict(sales=-1), dict(sales=.5), dict(opening="NaN"),
                                   dict(trading=None), dict(date="2030-01-01")])
def test_invalid(sample, change):
    sample["days"][-1].update(change)
    with pytest.raises(ValueError):
        calendar(sample)


def test_duplicates_and_scope(sample):
    sample["days"].append(sample["days"][-1])
    with pytest.raises(ValueError):
        calendar(sample)
    with pytest.raises(ValueError):
        batch([sample, dict(sample, branch="other")], 28, 5)


def test_lags_and_availability(sample):
    s = calendar(sample).target
    s.iloc[:] = np.arange(len(s))
    x = features(s)
    np.testing.assert_allclose(x[28, :7], [27, 21, 24, 13.5, np.sqrt(65.25), 10.5, 28])
    s.iloc[28:] = 999
    np.testing.assert_array_equal(x[:29], features(s)[:29])


def test_chronology(sample):
    s = calendar(sample).target
    assert origins(270, 30) == ([150, 180, 210], 240)
    x, y = training_rows(features(s), s.to_numpy(), eligibility(s,28,5), 150, 30)
    assert len(x) == len(y) == 93
    np.testing.assert_array_equal(y[-1], s.iloc[120:150])


def test_independent_holdout(sample):
    changed = deepcopy(sample)
    for day in changed["days"][-30:]:
        day["sales"] = 999
    a, b = [batch([v],28,5)["results"][0]["forecasts"] for v in (sample, changed)]
    for f, g in zip(a, b):
        assert f["validation"] == g["validation"] and f["method"] == g["method"]
        assert f["test"] != g["test"]


def test_baselines():
    result = baselines(np.arange(1, 15), 9)
    assert result["last"].tolist() == [14]*9
    assert result["seasonal"].tolist() == [8,9,10,11,12,13,14,8,9]
    assert result["mean"].tolist() == [7.5]*9
    assert result["zero"].tolist() == [0]*9


def test_errors():
    assert metrics([2, 4], [1, 7], 4) == dict(n=2, mae=2, rmse=np.sqrt(5),
                                             bias=1, wape=2/3, improvement=.5)
    empty = metrics([0, 0], [1, 1], 0)
    assert empty["wape"] is None and empty["improvement"] is None


def test_selection():
    for error, winner in [(0.96, "mean"), (0.95, "mean"), (0.94, "ridge")]:
        assert choose({"mean":{"mae":1},"ridge":{"mae":error}}, ["mean"]) == ("mean",winner)


def test_quantities():
    assert units(np.array([-1, 1.2346]), "kg").tolist() == [0, 1.235]
    assert units(np.array([-1, 1.2346]), "each").tolist() == [0, 1]


def test_repeatability_and_horizons(sample):
    a, b = [batch([sample], 28, 5)["results"] for _ in range(2)]
    assert a == b
    assert [len(f["daily"]) for f in a[0]["forecasts"]] == [7,14,30]


def test_history_boundary(sample):
    for n, available in [(27,False),(28,True)]:
        result = batch([dict(sample,days=sample["days"][-n:])],28,5)
        assert all(bool(f["daily"]) == available for f in result["results"][0]["forecasts"])
    for day in sample["days"][-3:]:
        day["stockout"] = True
    assert not eligibility(calendar(sample).target,28,5)[-1]


def test_new_extended_stockout_and_archived(sample):
    rows = list(synthetic())[7:10:2]
    result = batch(rows+[dict(sample,active=False)],28,5)
    assert len(result["results"]) == 2
    assert all(f["method"] == "unavailable" for r in result["results"] for f in r["forecasts"])


def test_future_stockout_cannot_remove_prior_validation_or_test(sample):
    changed = deepcopy(sample)
    for row in changed["days"][-12:]:
        row.update(opening=0, stockout=True, sales=0)
    before, after = [batch([s], 28, 5)["results"][0]["forecasts"] for s in (sample, changed)]
    for a, b in zip(before, after):
        assert b["method"] == "unavailable" and b["daily"] == []
        assert a["validation"] == b["validation"] and a["folds"] == b["folds"]
        if b["horizon"] <= 14:
            assert a["test"] == b["test"] and b["test"]["method"] == a["method"]
        else:
            assert not b["test"]  # Incomplete 30-day actuals.


def test_unknown_chart_days_and_receipt_day_availability(sample):
    sample["days"][-2].update(listed=False, trading=False, sales=0, opening=0, stockout=True)
    sample["days"][-1].update(opening=0, stockout=False, sales=0, receipts=50)
    history = batch([sample], 28, 5)["results"][0]["history"]
    assert history[-2]["observed"] is None and history[-2]["stockout"] is None
    assert history[-1]["demand"] is None and history[-1]["stockout"] is True


def test_rolling_history_counts_only_days_before_each_origin(sample):
    s = calendar(sample).target.copy()
    s.iloc[:] = np.nan
    s.iloc[0:23] = 0
    s.iloc[37:42] = 0
    ok = eligibility(s, 28, 5)
    assert not ok[41] and ok[42] and not ok[43]
    s.iloc[36] = 0
    s.iloc[37] = np.nan
    assert eligibility(s, 28, 5)[42]
    s.iloc[36] = np.nan
    s.iloc[25] = 0
    assert not eligibility(s, 28, 5)[42]  # 28 total, just four recent.


def test_gap_preserves_calendar_lags_and_no_future_label(sample):
    sample["days"].pop(-7)
    s = calendar(sample).target
    assert features(s)[-1, 1] == -1
    assert features(s)[-1, 2] == pytest.approx(s.iloc[-6:].mean())
    assert len(s) == 270 and np.isnan(s.iloc[-7])
    assert eligibility(s, 28, 5)[-1]
