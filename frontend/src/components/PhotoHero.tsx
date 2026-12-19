import type { ReactNode } from 'react'
import { photoSrc, photoSrcSet } from '../data/photos'
import type { Photo } from '../data/photos'
import { useI18n } from '../i18n/context'

interface PhotoHeroProps {
  photo: Photo
  /** 'home': tall landing hero; 'page': regular page header; 'compact': followed by overlapping cards. */
  size?: 'home' | 'page' | 'compact'
  /** Darkness of the overlay (0–1), so white text keeps its contrast on every photo. */
  shade?: number
  children: ReactNode
}

/** Dark photo header shared by all pages; stays dark in the light theme too. */
export default function PhotoHero({ photo, size = 'page', shade = 0.55, children }: PhotoHeroProps) {
  return (
    <section className={`photo-hero photo-hero--${size} on-photo`}>
      <img
        className="photo-hero__img a-zoom"
        src={photoSrc(photo, 1600)}
        srcSet={photoSrcSet(photo)}
        sizes="100vw"
        alt=""
        style={{ objectPosition: photo.position }}
        fetchPriority="high"
      />
      <div className="photo-hero__shade" style={{ opacity: shade }} aria-hidden="true" />
      <div className="container photo-hero__inner">{children}</div>
      <PhotoCredit photo={photo} className="photo-hero__credit" />
    </section>
  )
}

/** Credit chip: names the city (Frankfurt photos are no Berlin data), author and licence. */
export function PhotoCredit({ photo, className = '' }: { photo: Photo; className?: string }) {
  const { t } = useI18n()
  return (
    <p className={`photo-credit glass ${className}`}>
      {t.photoCredit(photo.city, photo.author, photo.license)}
    </p>
  )
}

/** Full-width section with a photo background (Übersicht). */
export function PhotoSection({ photo, shade = 0.6, labelledBy, children }: { photo: Photo; shade?: number; labelledBy: string; children: ReactNode }) {
  return (
    <section className="photo-section on-photo" aria-labelledby={labelledBy}>
      <img className="photo-hero__img" src={photoSrc(photo, 1600)} srcSet={photoSrcSet(photo)} sizes="100vw" alt="" loading="lazy" style={{ objectPosition: photo.position }} />
      <div className="photo-hero__shade" style={{ opacity: shade }} aria-hidden="true" />
      <div className="container photo-section__inner">{children}</div>
      <PhotoCredit photo={photo} className="photo-hero__credit" />
    </section>
  )
}
