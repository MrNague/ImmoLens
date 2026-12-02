"""Fail-closed location checks before restricted, local-only ImmoLens research.

Does not open a dataset, train a model, or verify disk encryption.
Only test fixtures and generic code belong in version control.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit


class PrivacyGateError(ValueError):
    """Research environment must not be used in this configuration."""


def _absolute_local_path(value: str | Path, label: str) -> Path:
    raw = str(value)
    if not raw or raw.startswith(("\\\\", "//")):
        raise PrivacyGateError(f"{label} must be a local, non-network path.")
    path = Path(raw)
    if not path.is_absolute():
        raise PrivacyGateError(f"{label} must be absolute.")
    return path.resolve()


def _within(child: Path, parent: Path) -> bool:
    return child == parent or parent in child.parents


def _local_tracking_path(uri: str) -> Path:
    parsed = urlsplit(uri)
    if (
        parsed.scheme != "file"
        or parsed.netloc not in ("", "localhost")
        or parsed.query
        or parsed.fragment
    ):
        raise PrivacyGateError("MLflow tracking must use a local file:// URI.")
    path = unquote(parsed.path)
    if os.name == "nt" and re.match(r"^/[A-Za-z]:/", path):
        path = path[1:]
    return _absolute_local_path(path, "MLflow tracking")


def validate_local_research(
    *,
    checkout: Path,
    private_root: Path,
    model_dir: Path,
    tracking_uri: str,
    temp_dir: Path,
    encrypted_storage_confirmed: bool,
) -> None:
    """Check path isolation; encryption is a separate manual prerequisite."""
    if not encrypted_storage_confirmed:
        raise PrivacyGateError(
            "Verify encrypted local storage first; do not use RWI data yet."
        )
    repo = _absolute_local_path(checkout, "Git checkout")
    root = _absolute_local_path(private_root, "Research root")
    if _within(root, repo) or _within(repo, root):
        raise PrivacyGateError("Research storage and Git checkout must be separate.")
    if not root.is_dir():
        raise PrivacyGateError("Research root must already exist as a directory.")
    targets = {
        "Model output": _absolute_local_path(model_dir, "Model output"),
        "MLflow tracking": _local_tracking_path(tracking_uri),
        "Temporary files": _absolute_local_path(temp_dir, "Temporary files"),
    }
    for label, target in targets.items():
        if target == root or not _within(target, root):
            raise PrivacyGateError(f"{label} must be inside research storage.")
    if not targets["Temporary files"].is_dir():
        raise PrivacyGateError("Temporary directory must already exist.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--encrypted-storage-confirmed",
        action="store_true",
        help="Manual attestation only; encryption cannot be detected by this script.",
    )
    args = parser.parse_args()
    required = (
        "IMMOLENS_RESEARCH_DIR",
        "IMMOLENS_REAL_MODEL_DIR",
        "MLFLOW_TRACKING_URI",
        "TMP",
        "TEMP",
        "TMPDIR",
    )
    missing = [key for key in required if not os.environ.get(key)]
    if missing:
        print("BLOCKED: missing environment settings: " + ", ".join(missing))
        return 1
    try:
        temp_paths = {
            Path(os.environ[name]).resolve()
            for name in ("TMP", "TEMP", "TMPDIR")
        }
        if len(temp_paths) != 1:
            raise PrivacyGateError("TMP, TEMP and TMPDIR must share one private directory.")
        validate_local_research(
            checkout=Path(__file__).resolve().parents[1],
            private_root=Path(os.environ["IMMOLENS_RESEARCH_DIR"]),
            model_dir=Path(os.environ["IMMOLENS_REAL_MODEL_DIR"]),
            tracking_uri=os.environ["MLFLOW_TRACKING_URI"],
            temp_dir=Path(os.environ["TEMP"]),
            encrypted_storage_confirmed=args.encrypted_storage_confirmed,
        )
    except PrivacyGateError as exc:
        print(f"BLOCKED: {exc}")
        return 1
    print("PASS: research paths and MLflow tracking are local and outside Git.")
    print("CAUTION: disk/container encryption was manually attested, not verified.")
    print("No real dataset was opened or uploaded.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
