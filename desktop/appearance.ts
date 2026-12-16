import type { Appearance, AppearanceState } from '../shared/appearance.js'

export function createAppearance(readSystemStyle: () => Appearance, publish: (state: AppearanceState) => void) {
  let systemStyle = readSystemStyle()
  let state: AppearanceState = { style: systemStyle, revision: 0 }

  function apply(style: Appearance) {
    if (state.style === style) return
    state = { style, revision: state.revision + 1 }
    publish(state)
  }

  return {
    get state() { return state },
    syncSystemStyle() {
      const style = readSystemStyle()
      if (style === systemStyle) return
      systemStyle = style
      apply(style)
    },
    toggle() {
      apply(state.style === 'classic' ? 'alternative' : 'classic')
    },
  }
}
