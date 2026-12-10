import type { FixedField, PropertyType } from '../data/contract'

export type Lang = 'de' | 'en'

const de = {
  locale: 'de-DE',
  inflation: {
    inReferenceEuros: (year: number) => `in Euro von ${year}`,
    observed: 'gemessene Inflation',
    assumption: (rate: string) => `Inflationsannahme ${rate} pro Jahr`,
    methodology: (date: string) => `Verbraucherpreisindex bis ${date}.`,
  },

  benchmark: {
    title: 'Richtwert für Berliner Eigentumswohnungen',
    calculation: 'Wohnfläche × Berliner Referenzpreis je m²',
    explanation: 'Der Richtwert verwendet die Wohnfläche und das Berliner Preisniveau. Individuelle Merkmale wie Baujahr, Zustand oder Ausstattung fließen nicht ein.',
    years: 'Berichtsjahre',
    forecast: 'Jeder Jahreswert aus dem Berliner Immobilienmarktbericht liegt im Juli. Monatswerte dazwischen sind interpoliert. Nach dem letzten Jahreswert zeigt die gestrichelte Linie ein Szenario.',
    chart: 'Berliner Richtwert mit historischem Preisindex und Szenario',
    anchor: 'Referenzpreis je m²',
    anchorSource: 'Immobilienmarktbericht Berlin',
  },

  // Navigation & header
  nav: { overview: 'Übersicht', estimate: 'Schätzung', history: 'Verlauf', method: 'Methodik' },
  skipLink: 'Zum Inhalt',
  mainNav: 'Hauptnavigation',
  homeAria: 'ImmoLens – Übersicht',
  menuOpen: 'Menü öffnen',
  menuClose: 'Menü schließen',
  project: 'Projekt',
  projectOnGithub: 'Projekt auf GitHub',
  themeToDark: 'Dunkles Design aktivieren',
  themeToLight: 'Helles Design aktivieren',
  language: 'Sprache',

  // Shared property vocabulary
  propertyTypes: { wohnung: 'Wohnung', haus: 'Haus' },
  conditions: { neuwertig: 'Neuwertig', gepflegt: 'Gepflegt', renovierung: 'Renovierungsbedürftig' },
  livingArea: 'Wohnfläche',
  rooms: 'Zimmer',
  yearBuilt: 'Baujahr',
  location: 'Lage',
  germany: 'Deutschland',

  // Data source status (loading / errors)
  data: {
    title: 'Daten werden geladen',
    sourceSynthetic: 'Synthetisches Modell im Browser',
    sourceApi: 'Marktmodell über die ImmoLens-API',
    loading: 'Marktdaten und Modell werden geladen …',
    wakingUp: 'Der Server startet gerade – das kann bis zu einer Minute dauern.',
    errorTitle: 'Marktdaten nicht verfügbar',
    errors: {
      network: 'Keine Verbindung zum Dienst.',
      timeout: 'Der Dienst antwortet nicht rechtzeitig.',
      unavailable: 'Das Modell ist auf dem Server nicht geladen.',
      invalid: 'Die Anfrage wurde abgelehnt. Bitte prüfen Sie die Angaben.',
      contract: 'Der Dienst liefert ein unerwartetes Datenformat.',
      http: 'Die Anfrage konnte nicht verarbeitet werden.',
    },
    apiHint: 'Lokal: python api.py starten (Port 8000).',
    retry: 'Erneut versuchen',
  },

  // Übersicht
  overview: {
    title: 'Übersicht',
    subtitle1: 'Immobilienwerte verstehen, schätzen',
    subtitle2: 'und im Zeitverlauf analysieren.',
    current: 'Aktuelle Schätzung',
    example: 'Beispielschätzung',
    vsMedian: 'gegenüber dem regionalen Median',
    comparables: 'Vergleichswerte',
    regionalMedian: 'Regionaler Median',
    modelQuality: 'Modellgüte',
    testData: 'Testdaten (synthetisch)',
    testDataPublic: 'Testdaten (öffentlicher Datensatz)',
    dataBasis: 'Datengrundlage',
    properties: 'Immobilien',
    priceTrend: 'Preisverlauf (Region)',
    chartAria: (region: string) => `Modellierter Wert der Immobilie in ${region} von 2020 bis heute`,
    features: 'Merkmale der Immobilie',
  },

  // Schätzung
  estimate: {
    title1: 'Immobilienwert',
    title2: 'präzise ',
    titleAccent: 'schätzen.',
    /** `market` is the trained market's name; null keeps the German product line. */
    subtitle: (market: string | null) => `KI-gestützte Bewertung von Immobilien ${market ? `– Markt: ${market}` : 'in Deutschland'}`,
    subtitleTail: ' – schnell, transparent und datenbasiert',
    formTitle: 'Immobiliendaten',
    address: 'Adresse',
    addressError: 'Bitte geben Sie eine Adresse oder einen Ort ein.',
    addressUnknown: 'Ort nicht erkannt – es wird der bundesweite Durchschnitt verwendet.',
    region: 'Region',
    horizon: 'Prognosejahr',
    projectedNote: (dataEnd: string, indexEnd: string | null) =>
      indexEnd
        ? `Heutiger Wert: Modell bis ${dataEnd}, danach Preisindex bis ${indexEnd}, dann Trend`
        : `Heutiger Wert, fortgeschrieben ab Datenstand ${dataEnd}`,
    forecastTitle: (year: number) => `Prognose ${year}`,
    forecastRate: (rate: string, longRun: string) => `Trend zuletzt ≈ ${rate} p. a., langfristig ${longRun} p. a.`,
    forecastAria: 'Wertverlauf mit Prognose und Unsicherheitsbereich',
    type: 'Immobilientyp',
    typeShort: 'Typ',
    area: 'Wohnfläche (m²)',
    areaShort: 'Fläche (m²)',
    floor: 'Etage',
    condition: 'Zustand',
    more: 'Weitere Kriterien',
    optional: '(optional)',
    balcony: 'Balkon / Terrasse',
    garden: 'Garten',
    station: 'Entfernung zum Bahnhof (km)',
    fixedNote: (onlyType: PropertyType | null, fields: FixedField[]) => {
      const names = fields.map((key) => ({ balcony: 'Balkon', stationKm: 'Bahnhofsnähe', floor: 'Etage', garden: 'Garten', condition: 'Zustand' })[key])
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0]
      const typeText = onlyType ? `Die Trainingsdaten enthalten nur ${onlyType === 'haus' ? 'Häuser' : 'Wohnungen'}. ` : ''
      return list ? `${typeText}${list} ${names.length > 1 ? 'sind' : 'ist'} darin nicht erfasst und deshalb ausgeblendet.` : typeText.trim()
    },
    submit: 'Wert schätzen',
    saved: 'Schätzung aktualisiert und im Verlauf gespeichert.',
    roomsRange: '1 – 12 Zimmer',
    resultLong: 'Geschätzter Immobilienwert',
    resultShort: 'Geschätzter Wert',
    priceRange: 'Preisspanne',
    r2: 'Modellgüte (R²)',
    mae: 'Abweichung (MAE)',
    market: 'Lage & Marktumfeld',
    notRecognized: ' (kein Ort erkannt)',
    perYear: (years: number) => (years === 1 ? 'p. a. im letzten Jahr' : `p. a. in den letzten ${years} Jahren`),
    trend: {
      dynamic: 'dynamische Preisentwicklung',
      stable: 'stabile Preisentwicklung',
      subdued: 'verhaltene Preisentwicklung',
      declining: 'rückläufige Preisentwicklung',
    },
    sparkAria: 'Regionale Preisentwicklung der letzten fünf Jahre',
    computing: 'Wird berechnet …',
    noGrowth: 'Datenzeitraum zu kurz für einen Jahrestrend',
    warnings: {
      OUTSIDE_TRAINING_RANGE: 'Fläche oder Baujahr liegen außerhalb der Trainingsdaten – die Schätzung ist unsicherer.',
      VALUATION_AFTER_DATA_PERIOD: (end: string, indexEnd: string | null) =>
        indexEnd
          ? `Trainingsdaten bis ${end}. Die Preisentwicklung danach stammt aus dem regionalen Preisindex (bis ${indexEnd}); dieses Haus kann davon abweichen.`
          : `Trainingsdaten bis ${end}; danach ist der Wert mit dem Markttrend fortgeschrieben und unsicherer.`,
    },
  },

  // Enlarged result boxes (Schätzung)
  focus: {
    showDetails: 'Details anzeigen',
    details: 'Details',
    close: 'Schließen',
    composition: 'So setzt sich der Wert zusammen',
    base: (region: string) => `Basispreis ${region}`,
    factors: {
      size: 'Größeneffekt',
      type: 'Immobilientyp',
      age: 'Baujahr',
      condition: 'Zustand',
      rooms: 'Zimmeraufteilung',
      floor: 'Etage',
      balcony: 'Balkon / Terrasse',
      garden: 'Garten',
      station: 'Nähe zum Bahnhof',
    },
    marketFactor: 'Marktentwicklung (Stichtag)',
    projectionFactor: (date: string) => `Preisentwicklung seit ${date}`,
    result: 'Geschätzter Wert',
    factorNote: 'Effekte relativ zu einer Referenzwohnung (85 m², Baujahr um 1990, gepflegt, ohne Extras).',
    valuationDate: 'Bewertungsstichtag',
    forecast: {
      year: 'Jahr',
      value: 'Prognosewert',
      range: 'Spanne (10–90 %)',
      start: (date: string) => `Ausgangswert ${date}`,
      trend: 'Trend zuletzt',
      longRun: 'Langfristiger Trend',
      longRunMeasured: (from: number, to: number) => `gemessen ${from}–${to}`,
      longRunAssumed: 'Annahme',
      observedUntil: 'Preisindex bis',
      today: 'Heute',
      method: (o: { years: number; damping: string; longRun: string; measured: string | null; indexEnd: string | null }) =>
        `Die Verkaufsdaten dienen nur dem Training und der Bewertung des Modells. ${o.indexEnd ? `Danach folgt der Wert dem Preisindex der Region bis ${o.indexEnd}. ` : ''}Ab dann wird er fortgeschrieben: zuerst mit dem regionalen Jahrestrend ${o.years === 0 ? '(keiner messbar)' : `der letzten ${o.years === 1 ? '12 Monate' : `${o.years} Jahre`}`}, mit dem Gesamttrend gemischt. Jedes Jahr nähert sich der Trend dem langfristigen Wachstum von ${o.longRun} p. a. (${o.measured ? `${o.measured} im Preisindex` : 'angenommen'}; ${o.damping} der Abweichung bleiben). Die Spanne wächst mit dem Abstand.`,
      caveat: 'Ein Szenario aus vergangenen Preisen, keine Garantie: Zinsen, Konjunktur und Angebot sind nicht modelliert.',
    },
    region: 'Region',
    recognized: 'Ort erkannt',
    notRecognized: 'nicht erkannt – Bundesdurchschnitt',
    low: 'Untergrenze',
    high: 'Obergrenze',
    width: 'Breite der Spanne',
    estimateMarker: 'Schätzung',
    rangeText:
      '80 % der Testobjekte lagen innerhalb einer Spanne dieser Breite um die Prognose (10.–90. Perzentil des Verhältnisses Ist / Prognose).',
    r2Text:
      'R² gibt an, welcher Anteil der Preisunterschiede im Testdatensatz vom Modell erklärt wird. 1,0 wäre eine perfekte Erklärung.',
    explained: (pct: string) => `${pct} der Preisunterschiede erklärt`,
    trainSize: 'Trainingsobjekte',
    testSize: 'Testobjekte',
    publicNote: (source: string) => `Gemessen auf den neuesten 20 % der Daten (${source}), die das Modell beim Training nicht gesehen hat.`,
    syntheticNote: 'Gemessen auf synthetischen Daten – auf realen Marktdaten wird die Güte nach der Umstellung neu bestimmt.',
    maeText:
      'Im Mittel weicht die Prognose um diesen Betrag vom tatsächlichen Preis der Testobjekte ab. Der RMSE gewichtet große Fehler stärker.',
    maeRelative: 'Relativ zu dieser Schätzung',
    growth5: (years: number) => `Wachstum p. a. (${years} ${years === 1 ? 'Jahr' : 'Jahre'})`,
    change12: 'Veränderung (12 Monate)',
    regionalMedian: 'Regionaler Median (vergleichbare Objekte)',
    basePerM2: 'Basispreis je m² (Region)',
    national: 'Bundesdurchschnitt p. a.',
    chartAria: 'Preisentwicklung der letzten fünf Jahre',
  },

  // Verlauf
  history: {
    title: 'Verlauf',
    subtitle1: 'Ihre bisherigen Schätzungen',
    subtitleMid: ' und die Entwicklung des Immobilienwerts',
    subtitle2: ' im Überblick.',
    emptyTitle: 'Noch keine Schätzungen',
    emptyText: 'Sobald Sie eine Immobilie bewerten, erscheint sie hier im Verlauf.',
    toEstimate: 'Zur Schätzung',
    last: 'Letzte Schätzung',
    change: 'Wertentwicklung',
    sinceFirst: 'seit der ersten Schätzung',
    count: 'Anzahl Schätzungen',
    valueTrend: 'Wertverlauf',
    chartAria: 'Wertverlauf der bisherigen Schätzungen',
    previous: 'Bisherige Schätzungen',
    reuse: 'Erneut schätzen',
  },

  // Methodik
  method: {
    title: 'Methodik',
    subtitle1: 'Transparente Beschreibung der Daten, des Modells',
    subtitle2: 'und der Evaluationsstrategie.',
    flowAria: 'Ablauf',
    steps: [
      { title: 'Daten', text: 'Aufbereitung und Quelle' },
      { title: 'Modell', text: 'Machine-Learning-Ansatz' },
      { title: 'Evaluation', text: 'Metriken und Ergebnisse' },
    ],
    dataTitle: 'Datenbasis',
    dataItems: (size: string, cities: number) => [
      `${size} synthetische Immobilienangebote (Deutschland, 2020–2025)`,
      'Strukturierte Merkmale (z. B. Größe, Zimmer, Baujahr, Zustand, Lage)',
      `${cities} Städte mit eigenem, monatlichem Preisindex`,
      'Reproduzierbar erzeugt (fester Zufalls-Seed)',
    ],
    modelTitle: 'Modell & Evaluation',
    algorithm: 'Algorithmus',
    algorithmText: 'Hedonisches Preismodell (Referenzmodell für die Demo)',
    metrics: 'Metriken',
    testSplit: (test: string, total: string) => `Test-Split ${test} von ${total} Objekten (20 %)`,
    noticeTitle: 'Hinweis zur Datengrundlage',
    dataItemsPublic: (size: string, cities: number, period: string, source: string) => [
      `${size} Objekte aus dem öffentlichen Datensatz „${source}“ (${period})`,
      'Auf das ImmoLens-Datenformat (Vertrag v1) abgebildet und geprüft',
      `${cities} Regionen; Regionen mit genügend Objekten erhalten einen eigenen Monatsindex`,
      'Training reproduzierbar per Skript (python -m immolens_market.train)',
    ],
    algorithmTextPublic: 'Gradient Boosting auf log. Preisen mit Region und Monat; Index und Faktoren aus dem Modell abgeleitet',
    testSplitChrono: (test: string, total: string) => `Test auf den neuesten ${test} von ${total} Objekten (zeitlich getrennt)`,
    noticeTextPublic: (source: string, license: string) =>
      `Die Werte basieren auf dem öffentlichen Datensatz „${source}“ (Lizenz: ${license}). Sie sind eine modellbasierte Schätzung und keine Wertermittlung nach ImmoWertV.`,
    noticeText:
      'Alle Werte basieren derzeit auf synthetischen Daten und stellen keine reale Marktwertermittlung dar. Im nächsten Schritt wird ein frei nutzbarer, öffentlicher Datensatz angebunden und das Modell darauf neu trainiert.',
  },

  // Footer
  footer: {
    tagline: 'Datenbasierte Bewertung von Wohnimmobilien in Deutschland – transparent und nachvollziehbar.',
    navAria: 'Fußzeilennavigation',
    navigation: 'Navigation',
    project: 'Projekt',
    repo: 'GitHub-Repository',
    portfolio: 'Portfolio',
    dataMethod: 'Daten & Methodik',
    note: 'Hinweis',
    noteText: 'Alle Werte basieren derzeit auf synthetischen Daten und stellen keine reale Marktwertermittlung dar.',
    noteTextPublic: (market: string) =>
      `Modellschätzungen für ${market}, trainiert auf öffentlichen Verkaufsdaten. Werte nach dem Datenstand sind fortgeschrieben – keine Marktwertermittlung.`,
  },
}

export type Dict = typeof de

const en: Dict = {
  locale: 'en-GB',
  inflation: {
    inReferenceEuros: (year: number) => `in ${year} euros`,
    observed: 'observed inflation',
    assumption: (rate: string) => `${rate} annual inflation assumption`,
    methodology: (date: string) => `Consumer price index through ${date}.`,
  },

  benchmark: {
    title: 'Berlin apartment benchmark',
    calculation: 'Floor area × Berlin reference price per m²',
    explanation: 'The benchmark uses floor area and Berlin’s price level. Individual features such as age, condition and amenities are excluded.',
    years: 'reporting years',
    forecast: 'Each annual Berlin market report value is placed in July. Months between annual values are interpolated. The dashed line shows the scenario after the final annual value.',
    chart: 'Berlin apartment benchmark with historical index and scenario',
    anchor: 'Reference price per m²',
    anchorSource: 'Berlin property market report',
  },

  nav: { overview: 'Overview', estimate: 'Valuation', history: 'History', method: 'Methodology' },
  skipLink: 'Skip to content',
  mainNav: 'Main navigation',
  homeAria: 'ImmoLens – Overview',
  menuOpen: 'Open menu',
  menuClose: 'Close menu',
  project: 'Project',
  projectOnGithub: 'Project on GitHub',
  themeToDark: 'Switch to dark theme',
  themeToLight: 'Switch to light theme',
  language: 'Language',

  propertyTypes: { wohnung: 'Apartment', haus: 'House' },
  conditions: { neuwertig: 'Like new', gepflegt: 'Well kept', renovierung: 'Needs renovation' },
  livingArea: 'Living area',
  rooms: 'Rooms',
  yearBuilt: 'Year built',
  location: 'Location',
  germany: 'Germany',

  data: {
    title: 'Loading data',
    sourceSynthetic: 'Synthetic model in the browser',
    sourceApi: 'Market model via the ImmoLens API',
    loading: 'Loading market data and model …',
    wakingUp: 'The server is starting up – this can take up to a minute.',
    errorTitle: 'Market data unavailable',
    errors: {
      network: 'Cannot reach the service.',
      timeout: 'The service did not respond in time.',
      unavailable: 'The model is not loaded on the server.',
      invalid: 'The request was rejected. Please check your input.',
      contract: 'The service returned an unexpected data format.',
      http: 'The request could not be processed.',
    },
    apiHint: 'Locally: start python api.py (port 8000).',
    retry: 'Try again',
  },

  overview: {
    title: 'Overview',
    subtitle1: 'Understand, estimate and track',
    subtitle2: 'property values over time.',
    current: 'Current valuation',
    example: 'Example valuation',
    vsMedian: 'compared with the regional median',
    comparables: 'Comparables',
    regionalMedian: 'Regional median',
    modelQuality: 'Model quality',
    testData: 'Test data (synthetic)',
    testDataPublic: 'Test data (public dataset)',
    dataBasis: 'Data basis',
    properties: 'Properties',
    priceTrend: 'Price trend (region)',
    chartAria: (region: string) => `Modelled value of the property in ${region} from 2020 to today`,
    features: 'Property details',
  },

  estimate: {
    title1: 'Estimate property',
    title2: 'values ',
    titleAccent: 'precisely.',
    subtitle: (market: string | null) => `AI-assisted valuation of residential property ${market ? `– market: ${market}` : 'in Germany'}`,
    subtitleTail: ' – fast, transparent and data-driven',
    formTitle: 'Property details',
    address: 'Address',
    addressError: 'Please enter an address or a town.',
    addressUnknown: 'Town not recognised – the national average is used.',
    region: 'Region',
    horizon: 'Forecast year',
    projectedNote: (dataEnd: string, indexEnd: string | null) =>
      indexEnd
        ? `Today's value: model up to ${dataEnd}, then the price index up to ${indexEnd}, then the trend`
        : `Today's value, carried forward from the data (${dataEnd})`,
    forecastTitle: (year: number) => `Forecast ${year}`,
    forecastRate: (rate: string, longRun: string) => `Recent trend ≈ ${rate} p.a., ${longRun} p.a. in the long run`,
    forecastAria: 'Value over time with forecast and uncertainty range',
    type: 'Property type',
    typeShort: 'Type',
    area: 'Living area (m²)',
    areaShort: 'Area (m²)',
    floor: 'Floor',
    condition: 'Condition',
    more: 'More criteria',
    optional: '(optional)',
    balcony: 'Balcony / terrace',
    garden: 'Garden',
    station: 'Distance to station (km)',
    fixedNote: (onlyType: PropertyType | null, fields: FixedField[]) => {
      const names = fields.map((key) => ({ balcony: 'balcony', stationKm: 'distance to the station', floor: 'floor', garden: 'garden', condition: 'condition' })[key])
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
      const typeText = onlyType ? `The training data contains ${onlyType === 'haus' ? 'houses' : 'flats'} only. ` : ''
      if (!list) return typeText.trim()
      return `${typeText}${list[0].toUpperCase()}${list.slice(1)} ${names.length > 1 ? 'are' : 'is'} not recorded there, so ${names.length > 1 ? 'they are' : 'it is'} hidden.`
    },
    submit: 'Estimate value',
    saved: 'Valuation updated and saved to your history.',
    roomsRange: '1 – 12 rooms',
    resultLong: 'Estimated property value',
    resultShort: 'Estimated value',
    priceRange: 'Price range',
    r2: 'Model quality (R²)',
    mae: 'Mean error (MAE)',
    market: 'Location & market',
    notRecognized: ' (town not recognised)',
    perYear: (years: number) => (years === 1 ? 'p. a. over the last year' : `p. a. over the last ${years} years`),
    trend: {
      dynamic: 'dynamic price growth',
      stable: 'stable price growth',
      subdued: 'subdued price growth',
      declining: 'declining prices',
    },
    sparkAria: 'Regional price trend over the last five years',
    computing: 'Calculating …',
    noGrowth: 'Data period too short for a yearly trend',
    warnings: {
      OUTSIDE_TRAINING_RANGE: 'Area or year built lie outside the training data – the estimate is less certain.',
      VALUATION_AFTER_DATA_PERIOD: (end: string, indexEnd: string | null) =>
        indexEnd
          ? `Training data ends in ${end}. Price movement after that comes from the regional price index (up to ${indexEnd}); this house may differ.`
          : `Training data ends in ${end}; after that the value follows the market trend and is less certain.`,
    },
  },

  focus: {
    showDetails: 'show details',
    details: 'Details',
    close: 'Close',
    composition: 'How the value is made up',
    base: (region: string) => `Base price ${region}`,
    factors: {
      size: 'Size effect',
      type: 'Property type',
      age: 'Year built',
      condition: 'Condition',
      rooms: 'Room layout',
      floor: 'Floor',
      balcony: 'Balcony / terrace',
      garden: 'Garden',
      station: 'Distance to station',
    },
    marketFactor: 'Market trend (valuation date)',
    projectionFactor: (date: string) => `Price movement since ${date}`,
    result: 'Estimated value',
    factorNote: 'Effects relative to a reference flat (85 m², built around 1990, well kept, no extras).',
    valuationDate: 'Valuation date',
    forecast: {
      year: 'Year',
      value: 'Forecast value',
      range: 'Range (10–90 %)',
      start: (date: string) => `Starting value ${date}`,
      trend: 'Recent trend',
      longRun: 'Long-run trend',
      longRunMeasured: (from: number, to: number) => `measured ${from}–${to}`,
      longRunAssumed: 'assumption',
      observedUntil: 'Price index up to',
      today: 'Today',
      method: (o: { years: number; damping: string; longRun: string; measured: string | null; indexEnd: string | null }) =>
        `The sales data only trains and evaluates the model. ${o.indexEnd ? `After it the value follows the region's price index up to ${o.indexEnd}. ` : ''}From then on it is carried forward: first with the region's annual trend ${o.years === 0 ? '(none measurable)' : `over the last ${o.years === 1 ? '12 months' : `${o.years} years`}`}, blended with the overall trend. Each year the trend moves towards long-run growth of ${o.longRun} p.a. (${o.measured ? `${o.measured} in the price index` : 'assumed'}; ${o.damping} of the gap remains). The range widens with the distance.`,
      caveat: 'A scenario based on past prices, not a guarantee: interest rates, the economy and supply are not modelled.',
    },
    region: 'Region',
    recognized: 'town recognised',
    notRecognized: 'not recognised – national average',
    low: 'Lower bound',
    high: 'Upper bound',
    width: 'Range width',
    estimateMarker: 'Estimate',
    rangeText:
      '80% of the test properties fell within a range of this width around the prediction (10th–90th percentile of actual / predicted).',
    r2Text:
      'R² is the share of price differences in the test set that the model explains. 1.0 would be a perfect explanation.',
    explained: (pct: string) => `${pct} of price differences explained`,
    trainSize: 'Training properties',
    testSize: 'Test properties',
    publicNote: (source: string) => `Measured on the most recent 20% of the data (${source}), unseen during training.`,
    syntheticNote: 'Measured on synthetic data – quality will be re-measured once real market data is connected.',
    maeText:
      'On average, the prediction differs from the actual price of the test properties by this amount. RMSE weighs large errors more heavily.',
    maeRelative: 'Relative to this estimate',
    growth5: (years: number) => `Growth p. a. (${years} ${years === 1 ? 'year' : 'years'})`,
    change12: 'Change (12 months)',
    regionalMedian: 'Regional median (comparable properties)',
    basePerM2: 'Base price per m² (region)',
    national: 'National average p. a.',
    chartAria: 'Price trend over the last five years',
  },

  history: {
    title: 'History',
    subtitle1: 'Your previous valuations',
    subtitleMid: ' and how the property value developed',
    subtitle2: ' at a glance.',
    emptyTitle: 'No valuations yet',
    emptyText: 'As soon as you value a property, it will appear here.',
    toEstimate: 'Go to valuation',
    last: 'Latest valuation',
    change: 'Value change',
    sinceFirst: 'since the first valuation',
    count: 'Valuations',
    valueTrend: 'Value trend',
    chartAria: 'Value trend of previous valuations',
    previous: 'Previous valuations',
    reuse: 'Estimate again',
  },

  method: {
    title: 'Methodology',
    subtitle1: 'A transparent description of the data, the model',
    subtitle2: 'and the evaluation strategy.',
    flowAria: 'Workflow',
    steps: [
      { title: 'Data', text: 'Preparation and source' },
      { title: 'Model', text: 'Machine-learning approach' },
      { title: 'Evaluation', text: 'Metrics and results' },
    ],
    dataTitle: 'Data basis',
    dataItems: (size: string, cities: number) => [
      `${size} synthetic property listings (Germany, 2020–2025)`,
      'Structured features (e.g. size, rooms, year built, condition, location)',
      `${cities} cities, each with its own monthly price index`,
      'Reproducible generation (fixed random seed)',
    ],
    modelTitle: 'Model & evaluation',
    algorithm: 'Algorithm',
    algorithmText: 'Hedonic price model (reference model for the demo)',
    metrics: 'Metrics',
    testSplit: (test: string, total: string) => `Test split: ${test} of ${total} properties (20%)`,
    noticeTitle: 'About the data',
    dataItemsPublic: (size: string, cities: number, period: string, source: string) => [
      `${size} properties from the public dataset “${source}” (${period})`,
      'Mapped to the ImmoLens data format (contract v1) and validated',
      `${cities} regions; regions with enough properties get their own monthly index`,
      'Reproducible training script (python -m immolens_market.train)',
    ],
    algorithmTextPublic: 'Gradient boosting on log prices with region and month; index and factors derived from the model',
    testSplitChrono: (test: string, total: string) => `Tested on the most recent ${test} of ${total} properties (time-based split)`,
    noticeTextPublic: (source: string, license: string) =>
      `Values are based on the public dataset “${source}” (licence: ${license}). They are model estimates, not a formal valuation.`,
    noticeText:
      'All values are currently based on synthetic data and are not a real market valuation. Next, a freely usable public dataset will be connected and the model retrained on it.',
  },

  footer: {
    tagline: 'Data-driven valuation of residential property in Germany – transparent and traceable.',
    navAria: 'Footer navigation',
    navigation: 'Navigation',
    project: 'Project',
    repo: 'GitHub repository',
    portfolio: 'Portfolio',
    dataMethod: 'Data & methodology',
    note: 'Note',
    noteText: 'All values are currently based on synthetic data and are not a real market valuation.',
    noteTextPublic: (market: string) =>
      `Model estimates for ${market}, trained on public sales data. Values after the data are carried forward – not a market valuation.`,
  },
}

export const translations: Record<Lang, Dict> = { de, en }
