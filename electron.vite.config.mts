import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

// Im Dev-Modus braucht Vite Inline-Skripte, im fertigen Spiel sind sie verboten.
const csp: Plugin = {
  name: 'csp',
  transformIndexHtml: (_html, ctx) => [{
    tag: 'meta',
    injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: [
        "default-src 'self'",
        `script-src 'self'${ctx.server ? " 'unsafe-inline'" : ''}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: song:",
        "media-src 'self' blob: song:",
        "connect-src 'self' song: ws: wss:",
        "object-src 'none'",
        "base-uri 'none'",
      ].join('; '),
    },
  }],
}

export default defineConfig({
  main: {},
  preload: {},
  renderer: { plugins: [react(), csp] },
})
