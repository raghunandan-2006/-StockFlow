"""F17. Synthetic demonstration only. Never written to an application database."""
import numpy as np
import pandas as pd


def synthetic(seed=17018):
    rng = np.random.default_rng(seed)
    dates = pd.date_range("2025-01-01", periods=270)
    day = np.arange(len(dates))
    profiles = {
        "stable": 12, "rising": 3 + day / 10, "falling": 30 - day / 10,
        "weekly": np.where(dates.day_of_week >= 5, 45, 8),
        "intermittent": (day % 11 == 0) * 6, "slow": .15, "high": 250,
        "stockout": 14, "spikes": 5 + (day % 31 == 0) * 60, "new": 4,
    }
    for branch, scale in [("north", 1), ("south", .7)]:
        for i, (profile, mean) in enumerate(profiles.items()):
            unit = "kg" if i % 3 == 1 else "each"
            factor = .125 if unit == "kg" else 1
            latent = rng.poisson(np.asarray(mean) * scale, size=len(day)) * factor
            empty = (profile == "stockout") & (((day >= 73) & (day < 90)) | (day >= 258))
            listed = (profile != "new") | (day >= 260)
            sales = np.where(empty | ~listed, 0, latent)
            frame = pd.DataFrame(dict(date=dates.strftime("%Y-%m-%d"), sales=sales,
                returns=np.where((day % 19 == 0) & (sales > 0), factor, 0),
                receipts=np.where(listed & (day % 7 == 1), 100 * factor, 0),
                adjustments=0, price=np.where(sales > 0, 10 + i, np.nan),
                opening=np.where(listed & ~empty, 500, 0), stockout=empty,
                trading=True, listed=listed))
            yield dict(business="synthetic", branch=branch, product=profile,
                       category=["dry", "produce", "dairy"][i % 3], unit=unit,
                       cutoff=str(dates[-1].date()), active=True,
                       days=frame.astype(object).where(frame.notna(), None).to_dict("records"))
