import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

const api: Api = {
  listSongs: () => ipcRenderer.invoke('listSongs'),
  rescanSongs: () => ipcRenderer.invoke('rescanSongs'),
  openSongsFolder: () => ipcRenderer.invoke('openSongsFolder'),
  chooseSongsFolder: () => ipcRenderer.invoke('chooseSongsFolder'),
  loadChart: (songId) => ipcRenderer.invoke('loadChart', songId),
  getSettings: () => ipcRenderer.invoke('getSettings'),
  saveSettings: (settings) => ipcRenderer.invoke('saveSettings', settings),
  getScores: (songId) => ipcRenderer.invoke('getScores', songId),
  addScore: (score) => ipcRenderer.invoke('addScore', score),
}

contextBridge.exposeInMainWorld('api', api)
