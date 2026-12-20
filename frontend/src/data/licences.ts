// Source notes required by the data licences (issue #67).
//
// Datenlizenz Deutschland – Namensnennung 2.0 asks for a link to the licence
// text (§ 2) and a note that the data were changed (§ 3). Destatis asks for
// its name as publisher and a note such as "eigene Berechnung" when its data
// are used for own calculations.

export interface LicencePart {
  /** Short licence name shown as the link text. */
  id: string
  url: string
  /** Report years published under this licence. */
  years: string
}

/**
 * Licences per `source.license` value sent by the API (immolens_market/benchmark.py).
 * The years follow the `license` column of data/public/berlin/apartment-prices.csv;
 * tests/unit/licences.test.ts fails if the two drift apart.
 */
export const LICENCE_PARTS: Record<string, LicencePart[]> = {
  'Datenlizenz Deutschland – Namensnennung 2.0 / Zero 2.0': [
    { id: 'dl-de/by-2-0', url: 'https://www.govdata.de/dl-de/by-2-0', years: '2019–2022' },
    { id: 'dl-de/zero-2-0', url: 'https://www.govdata.de/dl-de/zero-2-0', years: '2023–2025' },
  ],
}

/** Destatis consumer price index table (same page as immolens_market/inflation.py). */
export const DESTATIS_CPI_URL = 'https://www.destatis.de/DE/Themen/Wirtschaft/Konjunkturindikatoren/Basisdaten/vpi001a.html'
