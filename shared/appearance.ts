export const appearances = {
  classic: { scheme: 'light', windowBackground: '#f8f7ef', pageBackground: '#f7f6ef' },
  alternative: { scheme: 'dark', windowBackground: '#101217', pageBackground: '#101217' },
} as const

export type Appearance = keyof typeof appearances
export type AppearanceState = { style: Appearance; revision: number }

export type AppearanceBridge = {
  snapshot: () => AppearanceState
  subscribe: (onChange: (state: AppearanceState) => void) => () => void
  toggle: () => void
  ready: (revision: number) => void
}

export const appearanceChannels = {
  snapshot: 'appearance:snapshot',
  change: 'appearance:change',
  toggle: 'appearance:toggle',
  ready: 'appearance:ready',
}
