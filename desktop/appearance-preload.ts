import { contextBridge, ipcRenderer } from 'electron'
import { appearanceChannels, type AppearanceBridge, type AppearanceState } from '../shared/appearance.js'

const bridge: AppearanceBridge = {
  snapshot: () => ipcRenderer.sendSync(appearanceChannels.snapshot),
  subscribe(onChange) {
    const receive = (_event: Electron.IpcRendererEvent, state: AppearanceState) => onChange(state)
    ipcRenderer.on(appearanceChannels.change, receive)
    return () => ipcRenderer.off(appearanceChannels.change, receive)
  },
  toggle: () => ipcRenderer.send(appearanceChannels.toggle),
  ready: (revision) => ipcRenderer.send(appearanceChannels.ready, revision),
}

contextBridge.exposeInMainWorld('kulturaAppearance', bridge)
