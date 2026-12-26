"""Tree model for single properties. Research only: the website does not use it.

Pipeline:
    listings CSV (contract v1)  ->  train.py  ->  bundle (model.joblib,
    market.json, metadata.json)

It has been trained on generated listings and on US sales, never on German
transactions. Needs ``pip install -r requirements.txt`` (scikit-learn), which
the deployed app does not install. Docs: docs/data/market-contract.md.
"""

import os

# joblib otherwise probes the CPU through a subprocess (slow, and a warning on
# Windows) the first time a model runs.
os.environ.setdefault("LOKY_MAX_CPU_COUNT", str(os.cpu_count() or 1))
