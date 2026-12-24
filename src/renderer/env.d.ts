import type { Api } from '../shared/types'

declare global {
  interface Window { api: Api }
  interface Navigator { keyboard?: { getLayoutMap(): Promise<ReadonlyMap<string, string>> } }
  interface ImportMetaEnv { readonly RENDERER_VITE_BOT?: string }
}
