# Public data: King County house sales

- `kc_house_data.csv`: *House Sales in King County, USA* (Kaggle). Sales from
  May 2014 to May 2015 around Seattle, prices in USD, areas in sq ft.
  Licence as listed on Kaggle: CC0 1.0 (public domain). Not yet checked against
  the original publisher.
- `kc_house_listings.csv`: the same data converted to the listings contract by
  `python -m immolens_market.adapters.kc_house` (m², ZIP codes as regions).

- `fhfa_king_county.csv`: the King County part of the FHFA House Price Index
  (all-transactions): 83 ZIP codes and the county (annual, 1975–2025) and the
  Seattle-Bellevue-Kent metro area (quarterly, 1975 – Q3 2026). Extracted by
  `python -m immolens_market.adapters.fhfa_hpi` from `hpi_at_zip5.xlsx`,
  `hpi_at_county.xlsx` and `hpi_master.csv` (https://www.fhfa.gov/data/hpi/datasets).
  The raw files (about 60 MB) stay local in `data/public/fhfa/` and are not
  committed. U.S. government data; terms of use not verified.

This is a pipeline test, not German market data. The trained bundle is in
`modelle/market-kc/`; see `docs/data/market-contract.md` for the commands.
