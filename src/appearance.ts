import { appearances, type AppearanceBridge, type AppearanceState } from '../shared/appearance'

declare global {
  interface Window {
    kulturaAppearance?: AppearanceBridge
  }
}

export const desktopAppearance = window.location.protocol === 'kultura:' ? window.kulturaAppearance : undefined

export function reflectAppearance({ style }: AppearanceState) {
  const root = document.documentElement
  const { scheme, pageBackground } = appearances[style]
  root.dataset.kulturaAppearance = style
  root.dataset.mantineColorScheme = scheme
  root.style.setProperty('--paper', pageBackground)
}
