import type { Api } from '../shared/types'

declare global {
  interface Window { api: Api }
  interface ImportMetaEnv { readonly RENDERER_VITE_BOT?: string }
}
