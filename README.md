# GuitarHeroFake

Ein Rhythmusspiel für Windows und Linux. Farbige Noten kommen im Takt der Musik auf dich zu, und du triffst sie mit der Tastatur. Du spielst E-Gitarre, Akustik-/Rhythmusgitarre oder Schlagzeug, mit zwei Liedern zum Start und allen, die du selbst hinzufügst.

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
| Online spielen: 1 gegen 1, Band, Team gegen Team | geht, mit einem [eigenen Server](#online) |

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

1. Zwei Lieder sind dabei: „Freedom to Share“ und „Dirty Gertie“ ([Künstler und Lizenzen](songs/LICENSES.md)). Weitere fügst du selbst hinzu: [Lieder hinzufügen](docs/lieder.md).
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

![Band-Modus: neben der Notenbahn stehen die gemeinsamen Punkte und die drei Mitspieler](docs/bilder/online.png)

### So läuft eine Runde

1. Einer wählt **Online**, einen Modus und **Raum erstellen**. Das ist der Host. Er gibt den Raumcode aus fünf Zeichen weiter.
2. Die anderen geben den Code unter **Online** ein und klicken auf **Beitreten**.
3. Der Host wählt das Lied. Lieder werden nicht übertragen: Jeder braucht denselben Liedordner auf dem eigenen PC.
4. Jeder klickt auf **Ich bin bereit**, dann startet der Host. Das Lied beginnt bei allen gleichzeitig.
5. Am Ende seht ihr alle Ergebnisse. Mit **Revanche** oder in der Band mit **Nochmal** geht es zurück in den Raum.

Online gibt es keine Pause: `Esc` öffnet nur ein Menü, das Lied läuft weiter. **Aufgeben** beendet dort dein Lied und verlässt auch den Raum. Die anderen können zu Ende spielen.

### Die drei Modi

| Modus | Spieler | Instrument | Schwierigkeit | Ziel |
|---|---|---|---|---|
| 1 gegen 1 | 2 | für beide gleich, wählt der Host | für beide gleich, wählt der Host | mehr Punkte als der andere |
| Band | bis 3 | jeder ein anderes | jeder wählt selbst | gemeinsam möglichst viele Punkte |
| Team gegen Team | bis 3 gegen 3, beide Teams gleich groß | im selben Team jeder ein anderes | für alle gleich, wählt der Host | mehr Punkte als das andere Team |

## Entwicklung starten

Du brauchst [Git](https://git-scm.com/) und [Node.js](https://nodejs.org/) ab Version 22.18. Gib dann diese Befehle in einem Terminal ein:

```bash
git clone https://github.com/Raphi2k9/GuitarHeroFake.git
cd GuitarHeroFake
npm ci
npm run dev
```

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

- **Works today:** solo play with lead guitar, acoustic/rhythm guitar and drums, practice mode, your own songs, high scores, star power, online play.
- **Download:** there is no release yet. Run it from source with the commands under [Entwicklung starten](#entwicklung-starten).
- **Guitar keys:** `A` `S` `D` `F` `G` for the frets, `Enter` or `↓` to strum.
- **Drum keys:** `A` `S` `K` `L` for the pads, `Space` for the bass drum.
- **Both:** `Right Shift` or `Backspace` for star power, `Esc` to pause.
- **Online:** you need a shared server that one of you runs, see [the server guide](docs/server.md) (German). Everyone enters its address in the settings. One player creates a room and becomes the host, the others join with the room code. The host picks the song, everyone clicks **I am ready**, the host starts. Everyone needs the same song folder. There is no pause online, and **Give up** also leaves the room.
  - **1 vs 1:** both play the same instrument and difficulty, chosen by the host.
  - **Band (up to 3):** everyone plays a different instrument at their own difficulty for one shared score.
  - **Team vs team (up to 3 vs 3):** teams of equal size, different instruments within a team, the same difficulty for everyone, chosen by the host.
- **Songs:** two songs are included ([artists and licenses](songs/LICENSES.md), in German). To add more, choose **Solo → Open song folder**, copy in a song folder in Clone Hero format, then choose **Rescan**. It needs `notes.chart` or `notes.mid` and at least one audio file (`.ogg`, `.opus`, `.mp3` or `.wav`). `.sng` files are not supported.
- **Copyright:** keep your songs on your own PC. Do not upload them to this public repository.
