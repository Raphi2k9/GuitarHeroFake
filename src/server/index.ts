// Startet den Multiplayer-Server: npm run server
// Läuft direkt mit Node, deshalb Importe hier und in src/shared mit Endung .ts.
import { startServer } from './server.ts'

// Hinter einem eigenen Proxy (z. B. Caddy) TRUST_PROXY=1 setzen, sonst gelten die Grenzen pro Adresse für alle zusammen.
// Ohne Proxy weglassen, sonst kann jeder seine Adresse fälschen.
startServer({ port: Number(process.env.PORT || 8080), trustProxy: process.env.TRUST_PROXY === '1' }).then((server) => {
  console.log(`Multiplayer-Server läuft auf Port ${server.port}`)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void server.close())
}, (error: Error) => {
  console.error(`Server konnte nicht starten: ${error.message}`)
  process.exitCode = 1
})
