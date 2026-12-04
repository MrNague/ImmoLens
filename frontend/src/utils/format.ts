export interface Formatters {
  /** 356.412 → "356.000 €" / "€356,000" (rounded to thousands, like a valuation). */
  price: (value: number) => string
  euro: (value: number) => string
  perM2: (value: number) => string
  int: (value: number) => string
  r2: (value: number) => string
  percent: (value: number) => string
  dateShort: (date: Date) => string
  dateLong: (date: Date) => string
  monthYear: (date: Date) => string
}

export function createFormatters(locale: string, currencyCode = 'EUR'): Formatters {
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode, maximumFractionDigits: 0 })
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  const decimal3 = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  })

  return {
    price: (v) => currency.format(Math.round(v / 1000) * 1000),
    euro: (v) => currency.format(Math.round(v)),
    perM2: (v) => `${currency.format(Math.round(v))} / m²`,
    int: (v) => integer.format(v),
    r2: (v) => decimal3.format(v),
    percent: (v) => percent.format(v),
    dateShort: (d) => d.toLocaleDateString(locale, { day: '2-digit', month: 'short' }),
    dateLong: (d) => d.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
    monthYear: (d) => d.toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
  }
}
