# Public data: King County house sales

- `kc_house_data.csv`: *House Sales in King County, USA* (Kaggle). Sales from
  May 2014 to May 2015 around Seattle, prices in USD, areas in sq ft.
  Licence as listed on Kaggle: CC0 1.0 (public domain). Not yet checked against
  the original publisher.
- `kc_house_listings.csv`: the same data converted to the listings contract by
  `python -m immolens_market.adapters.kc_house` (m², ZIP codes as regions).

This is a pipeline test, not German market data. The trained bundle is in
`modelle/market-kc/`; see `docs/data/market-contract.md` for the commands.
