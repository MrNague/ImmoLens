"""Public-safe tests: fabricated paths only, no RWI files or ML artifacts."""

from pathlib import Path

import pytest

from research.preflight import PrivacyGateError, validate_local_research


@pytest.fixture
def paths(tmp_path):
    checkout = tmp_path / "checkout"
    checkout.mkdir()
    research = tmp_path / "encrypted-research"
    research.mkdir()
    temp = research / "tmp"
    temp.mkdir()
    return {
        "checkout": checkout,
        "private_root": research,
        "model_dir": research / "models",
        "tracking_uri": (research / "mlruns").as_uri(),
        "temp_dir": temp,
        "encrypted_storage_confirmed": True,
    }


def test_valid_private_paths_are_allowed(paths):
    validate_local_research(**paths)


def test_encryption_confirmation_is_required(paths):
    with pytest.raises(PrivacyGateError, match="encrypted"):
        validate_local_research(**(paths | {"encrypted_storage_confirmed": False}))


def test_research_directory_must_be_outside_git(paths):
    nested = paths["checkout"] / "research-private"
    nested.mkdir()
    with pytest.raises(PrivacyGateError, match="separate"):
        validate_local_research(**(paths | {"private_root": nested}))


def test_git_checkout_must_be_outside_research_directory(paths):
    with pytest.raises(PrivacyGateError, match="separate"):
        validate_local_research(
            **(paths | {"checkout": paths["private_root"] / "source"})
        )


@pytest.mark.parametrize("uri", [
    "https://mlflow.example.invalid",
    "file://other-server/share/mlruns",
    "sqlite:///local.db",
])
def test_rejects_non_local_mlflow_tracking(paths, uri):
    with pytest.raises(PrivacyGateError, match="file://"):
        validate_local_research(**(paths | {"tracking_uri": uri}))


def test_model_output_must_be_inside_research_storage(paths):
    with pytest.raises(PrivacyGateError, match="inside"):
        validate_local_research(
            **(paths | {"model_dir": paths["checkout"] / "modelle"})
        )


def test_temp_directory_must_be_inside_research_storage(paths):
    with pytest.raises(PrivacyGateError, match="inside"):
        validate_local_research(
            **(paths | {"temp_dir": paths["checkout"] / "tmp"})
        )


def test_relative_model_output_is_rejected(paths):
    with pytest.raises(PrivacyGateError, match="absolute"):
        validate_local_research(**(paths | {"model_dir": Path("models")}))


def test_missing_research_directory_is_rejected(paths):
    with pytest.raises(PrivacyGateError, match="already exist"):
        validate_local_research(
            **(paths | {"private_root": paths["private_root"] / "missing"})
        )
