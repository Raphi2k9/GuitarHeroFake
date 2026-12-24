import { execSync } from 'node:child_process'
import { BUILD_DIR } from './app'

/** Baut das Spiel mit Bot neben den normalen Build und legt das Testlied an. */
export default function setup(): void {
  const run = (command: string) => execSync(command, { stdio: 'inherit', env: { ...process.env, RENDERER_VITE_BOT: '1' } })
  run('node -p "require(\'electron\')"') // lädt Electron herunter, bevor mehrere Tests es gleichzeitig versuchen
  run(`npx electron-vite build --logLevel warn --outDir ${BUILD_DIR}`)
  run('npm run testsong')
}
