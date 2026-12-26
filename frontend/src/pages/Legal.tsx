import type { ReactNode } from 'react'
import PhotoHero from '../components/PhotoHero'
import { OPERATOR } from '../data/operator'
import { PHOTOS } from '../data/photos'
import { useI18n } from '../i18n/context'

export function Imprint() {
  const { t } = useI18n()
  return (
    <LegalPage title={t.legal.imprint}>
      <h2>{t.legal.imprintLaw}</h2>
      <address>
        <Address />
      </address>
      <h2>{t.legal.contact}</h2>
      <Email />
    </LegalPage>
  )
}

export function Privacy() {
  const { t } = useI18n()
  return (
    <LegalPage title={t.legal.privacy}>
      <h2>{t.legal.controller}</h2>
      <address>
        <Address />
      </address>
      <Email />
      {t.legal.privacySections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <p>{section.text}</p>
        </section>
      ))}
    </LegalPage>
  )
}

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <PhotoHero photo={PHOTOS.berlinAerial} size="page" shade={0.62}>
        <h1 className="display-title">{title}</h1>
      </PhotoHero>
      <div className="container section section--tight">
        <div className="legal">{children}</div>
      </div>
    </>
  )
}

function Address() {
  return (
    <>
      {OPERATOR.name}
      <br />
      {OPERATOR.street}
      <br />
      {OPERATOR.city}
    </>
  )
}

function Email() {
  const { t } = useI18n()
  return (
    <p>
      {t.legal.email}: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
    </p>
  )
}
