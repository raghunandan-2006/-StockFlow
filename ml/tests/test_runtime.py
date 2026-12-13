"""Phase 1C compatibility checks for the F17–F18 toolchain."""

import importlib
import sys

import pytest


def test_interpreter_is_isolated():
    assert sys.prefix != sys.base_prefix
    assert sys.version_info[:3] == (3, 14, 5)


@pytest.mark.parametrize("module", ["numpy", "pandas", "sklearn", "sklearn.ensemble", "pytest"])
def test_science_package_imports(module):
    assert importlib.import_module(module) is not None
