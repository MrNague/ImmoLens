# Public data

## Berlin apartment benchmark

The local pilot uses two files under `data/public/greix/`. The
[GREIX legal notice](https://greix.de/legal-notice) requires express permission
for republication of its datasets. Keep the downloaded series and its
derived CSV local until permission is recorded in issue #34.

- `greix/berlin-apartments-quarterly.csv` contains the quarterly nominal GREIX
  apartment index for Berlin. Its derived EUR/m² column scales the official annual
  2025 mean of €5,511/m² by the index relative to the 2025 mean index level.
- `greix/berlin-apartments-quarterly.metadata.json` records the sources and the
  anchor. Each CSV row covers a quarter. The backend interpolates between quarter
  midpoints on a log scale.
- Sources: [GREIX downloads](https://greix.de/download) and the
  [Berlin property market report](https://www.berlin.de/sen/stadt/presse/pressemeldungen/pressemitteilung.1699073.php).
