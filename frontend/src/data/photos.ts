/**
 * Background photos (Wikimedia Commons). Files in public/images/photos are resized
 * WebP copies; the licences require the credit shown on the page and in the footer.
 */
export interface Photo {
  id: string
  /** City shown in the photo, always named on the page (Frankfurt photos are no Berlin data). */
  city: 'Berlin' | 'Frankfurt am Main'
  author: string
  license: 'CC BY 4.0' | 'CC BY-SA 4.0'
  licenseUrl: string
  sourceUrl: string
  /** CSS object-position, so the interesting part stays in view. */
  position: string
}

const BY = 'https://creativecommons.org/licenses/by/4.0/'
const BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/'

export const PHOTOS = {
  berlinAerial: {
    id: 'berlin-aerial',
    city: 'Berlin',
    author: 'Hansueli Krapf',
    license: 'CC BY-SA 4.0',
    licenseUrl: BY_SA,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:2011-05-03_18-55-04_Aerial_photograph_of_Berlin.jpg',
    position: 'center 40%',
  },
  berlinFriedrichshain: {
    id: 'berlin-friedrichshain',
    city: 'Berlin',
    author: 'Olivier Cleynen',
    license: 'CC BY 4.0',
    licenseUrl: BY,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Aerial_Friedrichshain,_Frankfurter_Allee,_Karl-Marx-Allee.jpg',
    position: 'center',
  },
  berlinRummelsburg: {
    id: 'berlin-rummelsburg',
    city: 'Berlin',
    author: 'Olivier Cleynen',
    license: 'CC BY 4.0',
    licenseUrl: BY,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Aerial_Friedrichshain,_Rummelsburg,_Frankfurter_Allee,_Karl-Marx-Allee.jpg',
    position: 'center',
  },
  frankfurtSkyline: {
    id: 'frankfurt-skyline',
    city: 'Frankfurt am Main',
    author: 'Flocci Nivis',
    license: 'CC BY 4.0',
    licenseUrl: BY,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:20230103_Skylines_of_Frankfurt_am_Main_01.jpg',
    position: 'center 35%',
  },
  frankfurtAerial: {
    id: 'frankfurt-aerial',
    city: 'Frankfurt am Main',
    author: 'Matti Blume',
    license: 'CC BY-SA 4.0',
    licenseUrl: BY_SA,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Aerial,_Frankfurt_am_Main_(P1090685).jpg',
    position: 'center 55%',
  },
} satisfies Record<string, Photo>

export function photoSrc(photo: Photo, width: 960 | 1600): string {
  return `/images/photos/${photo.id}-${width}.webp`
}

export function photoSrcSet(photo: Photo): string {
  return `${photoSrc(photo, 960)} 960w, ${photoSrc(photo, 1600)} 1600w`
}
