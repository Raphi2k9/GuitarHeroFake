# GuitarHeroFake: Regeln für Agents

Rhythmusspiel als Electron-App (Windows + Linux). Plan, Entscheidungen und Reihenfolge: [Issue 1](https://github.com/Raphi2k9/GuitarHeroFake/issues/1).

## Befehle
| Befehl | Zweck |
|---|---|
| `npm run dev` | Spiel starten |
| `npm run typecheck && npm test && npm run build` | muss vor jedem PR grün sein |
| `npm run testsong` | Testlied nach `test-songs/metronom/` schreiben |
| `RENDERER_VITE_BOT=1 npm run dev` | Bot spielt jedes Lied fehlerfrei über echte Tastaturereignisse, geht auch mit `build` |
| `npm run dist` | Installer nach `dist/` bauen, `scripts/smoke-packaged.mjs` startet das Ergebnis zur Probe |

## Aufbau
- `src/main/`: Electron-Hauptprozess (Dateien, Einstellungen, Rekorde). `ipc.ts` verbindet ihn mit `window.api`.
- `src/shared/`: Verträge (`types.ts`) und Spiellogik. Reine Berechnung: kein DOM, kein Node, kein Zufall. `npm run typecheck` prüft das.
- `src/server/`: Multiplayer-Server. Läuft direkt mit Node, deshalb Importe hier **und in `src/shared/`** immer mit Endung `.ts`.
- `src/renderer/`: Oberfläche (React) und Spiel (Three.js, Web Audio).
  - `navigation.ts` legt fest, welche Parameter jeder Screen bekommt.
  - `i18n/<bereich>.ts` enthält die Texte eines Bereichs auf Deutsch und Englisch, benutzt mit `t('bereich.schlüssel')`.
- Stubs nennen im Kommentar das Issue, das sie ersetzt.

## Grundsätze
- Die Audio-Uhr ist die einzige Zeitquelle. Alle Zeiten sind Millisekunden ab Beginn der Audiodatei.
- `.chart` und `.mid` liest `scan-chart`, kein eigener Parser.
- Online rechnet jeder PC sein eigenes Spiel, der Server verteilt nur Räume, Startzeit und Punkte.
- Liedordner und Netzwerknachrichten sind nicht vertrauenswürdig: prüfen, bevor sie benutzt werden.

## Swarm-Regeln
1. **Startbar** ist ein offenes Issue ohne offene Blocker und ohne `in-arbeit` oder `braucht-mensch`:
   ```bash
   gh api 'repos/{owner}/{repo}/issues?state=open&per_page=100' --jq '.[] | select(.pull_request==null and .number!=1 and .issue_dependencies_summary.blocked_by==0) | select([.labels[].name] | any(.=="in-arbeit" or .=="braucht-mensch") | not) | "#\(.number) \(.title)"'
   ```
2. **Verteilen:** Ein Koordinator vergibt die Issues und setzt `in-arbeit`. Nicht selbst zugreifen.
3. **Ein Issue = ein Worktree = ein Branch = ein PR.** Branch `issue-<nummer>-<stichwort>`, im PR `Closes #<nummer>`.
4. **Nur die „Eigenen Dateien“ des Issues ändern.** Muss etwas anderes angepasst werden, so klein wie möglich und im PR begründen.
5. **Verträge** (`src/shared/types.ts`, `src/shared/protocol.ts`) nur in einem eigenen kleinen PR mit Label `vertrag` ändern. Der wird zuerst gemergt.
6. **Keine neuen Pakete** ohne Rückfrage beim Projektinhaber.
7. **Fertig** heißt: alle Punkte unter „Fertig, wenn“ erfüllt, CI auf Windows und Linux grün, Branch aktuell mit `main`. Bei sichtbaren Änderungen Screenshot im PR.
8. **Nichts vortäuschen:** Was nicht geprüft wurde, steht im PR. Tests nie abschalten, um grün zu werden.
9. **Unklar?** Im Issue fragen, `braucht-mensch` setzen, `in-arbeit` entfernen, nächstes Issue nehmen. Nicht raten, keine neuen Funktionen erfinden.
10. **Mergen** nur, wenn der Projektinhaber es dem Swarm erlaubt hat.
11. **Urheberrecht:** Das Repo ist öffentlich. Keine geschützten Lieder, fremden Charts, Logos oder Grafiken.
12. Oberfläche auf Deutsch und Englisch, Code und Bezeichner auf Englisch.
