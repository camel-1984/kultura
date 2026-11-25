import '@mantine/core/styles.css'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/roboto-condensed'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './styles.css'
import { MantineProvider } from '@mantine/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'

const root = document.getElementById('root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      <MantineProvider
        theme={{
          fontFamily: "'Golos Text Variable', sans-serif",
          primaryColor: 'iron',
          primaryShade: 7,
          colors: {
            iron: [
              '#eff4fa',
              '#dbe5ef',
              '#becfe1',
              '#9cb6cf',
              '#799bbd',
              '#5b81aa',
              '#39618f',
              '#234576',
              '#1f3c63',
              '#192f4d',
            ],
          },
        }}
      >
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </MantineProvider>
    </StrictMode>,
  )
}
