"""ImmoLens market model: one data contract for training, API and frontend.

Pipeline:
    listings CSV (contract v1)  ->  train.py  ->  bundle (model.joblib,
    market.json, metadata.json)  ->  API /v2/*  ->  frontend (api source)

The same code path handles synthetic and public data; only the CSV and the
declared ``data_mode`` / source metadata change.
"""

import os

# joblib otherwise probes the CPU through a subprocess (slow, and a warning on
# Windows) the first time a model runs, in training and in the API alike.
os.environ.setdefault("LOKY_MAX_CPU_COUNT", str(os.cpu_count() or 1))

CONTRACT_VERSION = 1
