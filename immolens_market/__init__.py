"""ImmoLens market model: one data contract for training, API and frontend.

Pipeline:
    listings CSV (contract v1)  ->  train.py  ->  bundle (model.joblib,
    market.json, metadata.json)  ->  API /v2/*  ->  frontend (api source)

The same code path handles synthetic and public data; only the CSV and the
declared ``data_mode`` / source metadata change.
"""

CONTRACT_VERSION = 1
