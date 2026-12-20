import { Fragment } from 'react'
import { DESTATIS_CPI_URL, LICENCE_PARTS } from '../data/licences'
import { useI18n } from '../i18n/context'

/**
 * "Lizenz: dl-de/by-2-0 (Berichte 2019–2022), dl-de/zero-2-0 (2023–2025); eigene Berechnung",
 * each licence linked to its text. An unknown licence is shown as plain text.
 */
export function LicenceNote({ license }: { license: string }) {
  const { t } = useI18n()
  const parts = LICENCE_PARTS[license]
  return (
    <>
      {t.sources.licence}:{' '}
      {parts
        ? parts.map((part, i) => (
            <Fragment key={part.id}>
              {i > 0 && ', '}
              <a href={part.url}>{part.id}</a> ({i === 0 ? t.sources.reports(part.years) : part.years})
            </Fragment>
          ))
        : license}
      ; {t.sources.ownCalc}
    </>
  )
}

/** "Quelle: Statistisches Bundesamt (Destatis), Verbraucherpreisindex; eigene Berechnung". */
export function DestatisNote({ url = DESTATIS_CPI_URL }: { url?: string }) {
  const { t } = useI18n()
  return (
    <>
      {t.sources.source}: <a href={url}>{t.sources.destatis}</a>, {t.sources.cpi}; {t.sources.ownCalc}
    </>
  )
}
