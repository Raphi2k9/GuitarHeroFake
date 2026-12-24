import { app, BrowserWindow, protocol, shell } from 'electron'
import { join } from 'node:path'
import { registerIpc } from './ipc'
import { registerSongProtocol } from './songs'

// Nicht "standard": sonst würde die Lied-ID in song://<id>/ kleingeschrieben.
protocol.registerSchemesAsPrivileged([
  { scheme: 'song', privileges: { secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
])

function openExternal(url: string): void {
  if (/^https?:\/\//.test(url)) void shell.openExternal(url)
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    show: false,
    backgroundColor: '#0b0618',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false, // Online läuft das Lied auch im minimierten Fenster weiter
    },
  })
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => {
    event.preventDefault()
    openExternal(event.url)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && !app.isPackaged) void window.loadURL(devUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  registerSongProtocol()
  registerIpc()
  createWindow()
})
app.on('window-all-closed', () => app.quit())
