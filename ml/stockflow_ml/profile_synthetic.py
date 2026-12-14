"""F17. Separate synthetic heap measurements, never used to time the job."""
import tracemalloc
from copy import deepcopy

from .batch import batch
from .data_preparation.synthetic import synthetic


def profile():
    profiles = [s for s in synthetic() if s["branch"] == "north"]
    for size in (2, 10, 30):
        tracemalloc.start()
        items = []
        for i in range(size):
            sample = deepcopy(profiles[i % len(profiles)])
            sample["product"] += f"-{i}"
            items.append(sample)
        result = batch(items, 28, 5)
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        print("Synthetic F17", size, "series, peak traced bytes", peak, flush=True)
        del result, items


if __name__ == "__main__":
    profile()
