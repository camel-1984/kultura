import '@mantine/core/styles/baseline.css'
import '@mantine/core/styles/global.css'
import '@mantine/core/styles/default-css-variables.css'
import '@mantine/core/styles/ScrollArea.css'
import '@mantine/core/styles/UnstyledButton.css'
import '@mantine/core/styles/VisuallyHidden.css'
import '@mantine/core/styles/Paper.css'
import '@mantine/core/styles/Overlay.css'
import '@mantine/core/styles/Loader.css'
import '@mantine/core/styles/ActionIcon.css'
import '@mantine/core/styles/CloseButton.css'
import '@mantine/core/styles/ModalBase.css'
import '@mantine/core/styles/Input.css'
import '@mantine/core/styles/Popover.css'
import '@mantine/core/styles/Combobox.css'
import '@mantine/core/styles/InlineInput.css'
import '@mantine/core/styles/Checkbox.css'
import '@mantine/core/styles/CheckboxCard.css'
import '@mantine/core/styles/CheckboxIndicator.css'
import '@mantine/core/styles/Button.css'
import '@mantine/core/styles/Modal.css'
import '@mantine/core/styles/PasswordInput.css'
import '@fontsource-variable/golos-text'
import './styles.css'
import './appearance.css'
import { MantineProvider, type MantineThemeOverride } from '@mantine/core'
import { StrictMode, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { desktopAppearance, reflectAppearance } from './appearance'
import { appearances, type AppearanceState } from '../shared/appearance'

const theme: MantineThemeOverride = {
  respectReducedMotion: true,
  focusRing: 'never',
  fontFamily: "'Golos Text Variable', sans-serif",
  primaryColor: 'iron',
  primaryShade: 7,
  colors: {
    iron: [
      '#eff4fa', '#dbe5ef', '#becfe1', '#9cb6cf', '#799bbd',
      '#5b81aa', '#39618f', '#234576', '#1f3c63', '#192f4d',
    ],
  },
}

const initialAppearance = desktopAppearance?.snapshot()
if (initialAppearance) reflectAppearance(initialAppearance)

function Root() {
  const [appearance, setAppearance] = useState(initialAppearance)
  useLayoutEffect(() => {
    if (!desktopAppearance) return
    const update = (state: AppearanceState) => setAppearance((current) =>
      !current || state.revision > current.revision ? state : current)
    const unsubscribe = desktopAppearance.subscribe(update)
    update(desktopAppearance.snapshot())
    return unsubscribe
  }, [])
  useLayoutEffect(() => {
    if (!appearance) return
    reflectAppearance(appearance)

    let paintedFrame = 0
    const frame = requestAnimationFrame(() => {
      paintedFrame = requestAnimationFrame(() => desktopAppearance?.ready(appearance.revision))
    })
    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(paintedFrame)
    }
  }, [appearance])
  const scheme = appearance && appearances[appearance.style].scheme
  return (
    <MantineProvider theme={theme} forceColorScheme={scheme} defaultColorScheme={scheme}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MantineProvider>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<StrictMode><Root /></StrictMode>)
