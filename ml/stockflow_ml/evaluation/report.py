"""F17. Generate a small Markdown audit table for both synthetic branches."""
from ..data_preparation.synthetic import synthetic
from ..batch import batch


def fmt(v):
    return "—" if v is None else f"{v:.4f}"


def main():
    print("# F17 synthetic evaluation · seed 17018")
    print("\nThese are synthetic daily errors. Units vary by row. Lower MAE is better.")
    print("WAPE and improvement are ratios. A dash indicates unavailable evidence.")
    print("The baseline column is the validation winner among the four simple methods.")
    print("Live is the current forecast method. Tested and the last five columns describe the independent test.")
    rows = list(synthetic())
    for branch in ("north", "south"):
        result = batch([r for r in rows if r["branch"] == branch], 28, 5)
        print(f"\n## Synthetic {branch}\n")
        print("Snapshot SHA-256", result["sha256"])
        print("\nLocal elapsed seconds across all fits and forecasts, including refits")
        for key, value in result["seconds"].items():
            print(f"\n- {key} {value:.6f}")
        print("\n| Profile | Unit | Days | Train windows | Test days | Last MAE | Weekly MAE | Mean MAE | Zero MAE | Ridge MAE | Baseline | Live | Tested | MAE | RMSE | WAPE | Bias | Improvement |")
        print("|" + "---|" * 18)
        for r in result["results"]:
            for f in r["forecasts"]:
                test = f["test"]
                scores = test.get("scores", {})
                s = scores.get(test.get("method"), {})
                columns = [r["product"], r["unit"], f["horizon"], test.get("train", "—"),
                           s.get("n", 0), *[fmt(scores.get(k, {}).get("mae"))
                             for k in ("last", "seasonal", "mean", "zero", "ridge")],
                           f.get("baseline") or "—", f["method"], test.get("method", "—"),
                           *[fmt(s.get(k)) for k in ("mae", "rmse", "wape", "bias", "improvement")]]
                print("| " + " | ".join(map(str, columns)) + " |")


if __name__ == "__main__":
    main()
