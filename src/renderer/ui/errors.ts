/** Text eines Fehlers. Electron stellt Fehlern aus dem Hauptprozess seine eigene Meldung voran. */
export const messageOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '\w+': (Error: )?/, '')
