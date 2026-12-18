import { preloadable } from './preloadable'
import { api } from './store'

export const bludoPath = /^\/nutrition\/bludo\/?$/
export const galleryPath = /^\/progress\/gallery\/?$/
export const bludoScreen = preloadable(() => import('./pages/BludoPage'))
export const galleryScreen = preloadable(() => import('./pages/GalleryPage'))

const lastPreparation = new Map<string, number>()

function preparePhotos(endpoint: 'bludo' | 'progress-photos') {
  const now = performance.now()
  if (now - (lastPreparation.get(endpoint) ?? -Infinity) <= 500) return
  lastPreparation.set(endpoint, now)
  void api(endpoint + '?prepare=1').catch(() => {
    if (lastPreparation.get(endpoint) === now) lastPreparation.delete(endpoint)
  })
}

export function prepareBludo() {
  preparePhotos('bludo')
  return bludoScreen.preload()
}

export function prepareGallery() {
  preparePhotos('progress-photos')
  return galleryScreen.preload()
}
