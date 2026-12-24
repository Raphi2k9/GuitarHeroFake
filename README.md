# GuitarHeroFake

Ein Rhythmusspiel für Windows und Linux. Farbige Noten kommen im Takt der Musik auf dich zu, und du triffst sie mit der Tastatur. Du spielst E-Gitarre, Akustik-/Rhythmusgitarre oder Schlagzeug, mit Liedern, die du selbst hinzufügst.

*[English summary below](#english)*

![Das Spiel: Noten laufen auf fünf farbigen Spuren auf den Spieler zu](docs/bilder/spiel.png)

| Titelbild | Liedauswahl | Schlagzeug |
|---|---|---|
| ![Titelbild mit Menü](docs/bilder/titel.png) | ![Liedauswahl mit Instrument und Schwierigkeit](docs/bilder/liedauswahl.png) | ![Schlagzeug mit vier runden Pads und einem Balken für die Bassdrum](docs/bilder/schlagzeug.png) |

## Was schon geht

| | Stand |
|---|---|
| Allein spielen mit allen drei Instrumenten, vier Schwierigkeiten, Bestenliste | geht |
| Schwere Stellen langsamer üben | geht |
| Eigene Lieder | geht, siehe [Lieder hinzufügen](docs/lieder.md) |
| Online einen Raum erstellen und mit einem Code beitreten | geht, das gemeinsame Spielen fehlt noch |
| 1 gegen 1, Band, Team gegen Team | geplant |

Den genauen Plan zeigt [Issue 1](https://github.com/Raphi2k9/GuitarHeroFake/issues/1).

## Installieren

**Einen fertigen Download gibt es noch nicht.** Bis dahin startest du das Spiel [aus dem Quellcode](#entwicklung-starten). Das dauert nur ein paar Befehle.

Später gibt es drei Dateien:

| Datei | Für |
|---|---|
| `GuitarHeroFake-Setup-….exe` | Windows, normale Installation ohne Administratorrechte |
| `GuitarHeroFake-…-portable.exe` | Windows, startet ohne Installation |
| `GuitarHeroFake-….AppImage` | Linux: in den Eigenschaften der Datei das Ausführen erlauben, dann doppelklicken |

**Windows wird beim ersten Start warnen:** „Der Computer wurde durch Windows geschützt“. Das liegt daran, dass das Spiel nicht signiert ist, also kein gekauftes Echtheitszertifikat hat. Klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**. Tu das nur, wenn du die Datei von dieser GitHub-Seite hast.

## Spielen

1. Füge ein Lied hinzu: [Lieder hinzufügen](docs/lieder.md).
2. Wähle im Titelbild **Solo**, dann Lied, Instrument und Schwierigkeit.
3. Klicke auf **Spielen**. Nach drei Sekunden geht es los.

Triff jede Note in dem Moment, in dem sie die Linie vorne erreicht.

### Tasten

Alle Tasten kannst du unter **Einstellungen → Tasten** ändern.

**E-Gitarre und Akustik-/Rhythmusgitarre**

| Taste | Wirkung |
|---|---|
| `A` `S` `D` `F` `G` | Grün, Rot, Gelb, Blau, Orange greifen |
| `Enter` oder `↓` | Anschlagen |
| `Shift rechts` oder `Rücktaste` | Star Power zünden |
| `Esc` | Pause |

Halte die Farbe der Note gedrückt und schlage im richtigen Moment an. Mehrere Noten nebeneinander greifst du zusammen.

| Note | So spielst du sie |
|---|---|
| mit langem Schweif | anschlagen und die Farbe gedrückt halten |
| mit weißer Mitte | nur greifen, wenn du die Note davor getroffen hast, sonst anschlagen |
| weiß mit farbiger Mitte | nur greifen |
| lila Balken | anschlagen, ohne eine Farbe zu greifen |

**Schlagzeug**

| Taste | Wirkung |
|---|---|
| `A` `S` `K` `L` | Rot, Gelb, Blau, Grün |
| `Leertaste` | Bassdrum, das ist der orange Balken über die ganze Breite |
| `Shift rechts` oder `Rücktaste` | Star Power zünden |
| `Esc` | Pause |

Hier gibt es keinen Anschlag: Drücke die Taste einfach im richtigen Moment.

### Punkte und Star Power

- Je 10 Treffer hintereinander steigt der Multiplikator, bis zum Vierfachen. Ein Fehler setzt ihn zurück.
- Triffst du alle Noten einer Gruppe mit Stern, füllt sich die Star-Power-Leiste um ein Viertel. Ab halber Leiste kannst du sie zünden: Dann zählen die Punkte doppelt.

### Üben

Unter **Übung** wiederholst du eine schwere Stelle, so oft du willst. Wähle mit **Von** und **Bis** den Abschnitt und stelle das **Tempo** auf 50 bis 100 %. Langsamer klingt die Musik auch tiefer. `Esc` hält an, mit **Beenden** kommst du zurück zur Auswahl. Beim Üben gibt es keine Rekorde und keine Star Power.

### Wenn sich etwas falsch anfühlt

- **Ton und Bild passen nicht zusammen:** Miss die Verzögerung einmal unter **Einstellungen → Kalibrieren**, vor allem mit Bluetooth-Kopfhörern.
- **Bei mehreren Tasten zugleich fehlt eine:** Das liegt oft an der Tastatur. Prüfe es unter **Einstellungen → Tastentest** und nimm andere Tasten.
- **Blitze und Bewegung stören dich:** Stelle unter **Einstellungen** den Punkt **Effekte reduzieren** auf **An**.
- **Die Noten kommen zu schnell oder zu dicht:** Ändere unter **Einstellungen** die **Notengeschwindigkeit**.

## Online

Zum Online-Spielen braucht ihr einen gemeinsamen Server, den einer von euch betreibt: [Server einrichten](docs/server.md). Seine Adresse trägt jeder unter **Einstellungen → Serveradresse** ein.

Danach erstellt einer unter **Online** einen Raum und gibt den Code weiter. Lieder werden nicht übertragen: Jeder braucht denselben Liedordner. Bisher könnt ihr euch im Raum treffen und ein Lied wählen, das gemeinsame Spielen kommt noch.

## Entwicklung starten

Du brauchst [Git](https://git-scm.com/) und [Node.js](https://nodejs.org/) ab Version 22.18. Gib dann diese Befehle in einem Terminal ein:

```bash
git clone https://github.com/Raphi2k9/GuitarHeroFake.git
cd GuitarHeroFake
npm ci
npx electron --version
npm run dev
```

`npx electron --version` lädt beim ersten Mal das Programm herunter, in dem das Spiel läuft. Ohne diesen Schritt endet `npm run dev` mit „Electron uninstall“.

Zum Ausprobieren gibt es ein Testlied aus Klicktönen:

```bash
npm run testsong
```

Wähle danach im Spiel unter **Einstellungen → Ordner wählen** den Ordner `test-songs` aus.

Vor jedem Pull Request muss das hier ohne Fehler durchlaufen:

```bash
npm run typecheck && npm test && npm run build
```

Wie das Projekt aufgebaut ist und welche Regeln gelten, steht in [AGENTS.md](AGENTS.md).

## Lieder und Urheberrecht

Deine eigenen Lieder bleiben auf deinem PC. Dieses Repo ist öffentlich: Lade hier keine Lieder, Noten oder Bilder hoch, die dir nicht gehören.

## English

GuitarHeroFake is a rhythm game for Windows and Linux, played with the keyboard. You can switch the game to English under **Einstellungen → Sprache**.

- **Works today:** solo play with lead guitar, acoustic/rhythm guitar and drums, practice mode, your own songs, high scores, star power, online rooms with a code. Playing together online is not finished yet.
- **Download:** there is no release yet. Run it from source with the commands under [Entwicklung starten](#entwicklung-starten).
- **Guitar keys:** `A` `S` `D` `F` `G` for the frets, `Enter` or `↓` to strum.
- **Drum keys:** `A` `S` `K` `L` for the pads, `Space` for the bass drum.
- **Both:** `Right Shift` or `Backspace` for star power, `Esc` to pause.
- **Songs:** choose **Solo → Open song folder**, copy in a song folder in Clone Hero format, then choose **Rescan**. It needs `notes.chart` or `notes.mid` and at least one audio file (`.ogg`, `.opus`, `.mp3` or `.wav`). `.sng` files are not supported.
- **Copyright:** keep your songs on your own PC. Do not upload them to this public repository.
