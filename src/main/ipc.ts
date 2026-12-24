import { ipcMain } from 'electron'
import type { Api } from '../shared/types'
import { addScore, getScores } from './scores'
import { getSettings, saveSettings } from './settings'
import { chooseSongsFolder, listSongs, loadChart, openSongsFolder, rescanSongs } from './songs'

const api: Api = {
  listSongs, rescanSongs, openSongsFolder, chooseSongsFolder, loadChart,
  getSettings, saveSettings, getScores, addScore,
}

export function registerIpc(): void {
  for (const [name, fn] of Object.entries(api) as [string, (...args: unknown[]) => unknown][]) {
    ipcMain.handle(name, (_event, ...args) => fn(...args))
  }
}
