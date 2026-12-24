# Lieder hinzufügen

Ein Lied ist ein Ordner mit Musik und Noten. Das Spiel liest Lieder im Format von Clone Hero, einem anderen Rhythmusspiel. Viele fertige Lieder gibt es deshalb schon in diesem Format.

## In vier Schritten

1. Starte das Spiel und wähle **Solo**.
2. Klicke auf **Songordner öffnen**. Das ist der Ordner `GuitarHeroFake` in deinem Musikordner.
3. Kopiere den Liedordner hinein.
4. Klicke im Spiel auf **Neu einlesen**. Das Lied steht jetzt in der Liste.

Du darfst Lieder in Unterordner sortieren, zum Beispiel nach Künstlern. Einen anderen Songordner wählst du unter **Einstellungen → Ordner wählen**.

## Lieder aus dem Internet

- Lade Lieder als Ordner oder als `.zip` herunter. Eine `.zip` musst du zuerst entpacken, das Spiel öffnet sie nicht selbst.
- **`.sng` geht nicht.** Das ist ein ganzes Lied in einer einzigen Datei. Lade das Lied stattdessen als Ordner oder `.zip`.
- Nimm nur Lieder, die du benutzen darfst.

## Was in einen Liedordner gehört

```
Mein Lied/
├── notes.chart
├── song.ini
├── song.ogg
└── album.png
```

| Datei | Nötig? | Inhalt |
|---|---|---|
| `notes.chart` oder `notes.mid` | ja | die Noten |
| eine Audiodatei, zum Beispiel `song.ogg` | ja | die Musik |
| `song.ini` | nein, aber empfohlen | Titel, Künstler und mehr |
| `album.png` oder `album.jpg` | nein | das Bild zum Lied |

Größer als diese Grenzen darf keine Datei sein: Noten 10 MB, `song.ini` 32 KB, jede Audiodatei 500 MB, Bild 20 MB.

### `song.ini`

Das ist eine einfache Textdatei. Dieses Beispiel genügt:

```ini
[song]
name = Mein Lied
artist = Meine Band
charter = Dein Name
song_length = 180000
preview_start_time = 30000
```

| Zeile | Bedeutung |
|---|---|
| `name`, `artist` | Titel und Künstler |
| `charter` | wer die Noten gemacht hat |
| `song_length` | Länge des Lieds in Millisekunden, 180000 sind 3 Minuten |
| `preview_start_time` | ab wo die Hörprobe in der Liedauswahl beginnt, in Millisekunden |

Ohne `song.ini` zeigt das Spiel den Namen des Ordners an.

### Audiodateien

Erlaubt sind `.ogg`, `.opus`, `.mp3` und `.wav`. Gibt es denselben Namen mehrfach, nimmt das Spiel die erste Endung aus dieser Reihe.

Meist reicht eine Datei `song.ogg` mit der ganzen Musik. Hast du die Instrumente einzeln, gib ihnen diese Namen:

| Dateiname (ohne Endung) | Spur |
|---|---|
| `guitar` | E-Gitarre |
| `rhythm` oder `bass` | Akustik-/Rhythmusgitarre |
| `drums` oder `drums_1` bis `drums_4` | Schlagzeug |
| `song` | alles Übrige |

Verpasst du eine Note, wird deine eigene Spur leiser. Ohne eigene Spur hörst du stattdessen einen Fehlerton.

**Alle Audiodateien im Ordner spielen gleichzeitig,** auch wenn sie anders heißen. Nur `preview` und `crowd` werden ausgelassen. Lege also keine zweite Fassung des Lieds daneben.

## Eigene Noten erstellen

Dafür brauchst du einen Editor. Ein kostenloser ist [Moonscraper Chart Editor](https://moonscrapercharteditor.com/) für Windows und Linux. Lade ihn nur von dieser Seite oder von [GitHub](https://github.com/FireFox2000000/Moonscraper-Chart-Editor/releases).

1. Lege in Moonscraper ein neues Lied an. Trage unter **Song Properties** Titel und Künstler ein und lade bei **Song audio** deine Audiodatei.
2. Stelle das Tempo ein, damit die Taktlinien zur Musik passen.
3. Setze die Noten. Diese Instrumente liest GuitarHeroFake:

   | In Moonscraper | Im Spiel |
   |---|---|
   | Guitar | E-Gitarre |
   | Rhythm (sonst Guitar Co-op, sonst Bass) | Akustik / Rhythmus |
   | Drums | Schlagzeug |

   Die Schwierigkeiten Easy, Medium, Hard und Expert sind Leicht, Mittel, Schwer und Experte. Du musst nicht alle machen.
4. Exportiere das Lied und schalte dabei **Clone Hero Package** ein. Moonscraper legt dann einen fertigen Liedordner mit den richtigen Dateinamen an.
5. Kopiere diesen Ordner in deinen Songordner und klicke im Spiel auf **Neu einlesen**.

### Ohne Editor ausprobieren

`notes.chart` ist auch nur eine Textdatei. Mit diesem Inhalt, der `song.ini` von oben und einer eigenen `song.ogg` hast du ein kleines Lied mit sechs Noten:

```
[Song]
{
  Resolution = 192
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
}
[EasySingle]
{
  768 = N 0 0
  960 = N 1 0
  1152 = N 2 0
  1344 = N 0 192
  1728 = N 1 0
  1920 = N 2 0
}
```

- `B 120000` heißt 120 Schläge pro Minute.
- 192 ist ein Schlag. Die erste Note bei 768 kommt also nach 4 Schlägen, das sind hier 2 Sekunden.
- `N 0 0` ist eine grüne Note, `N 1 0` eine rote, `N 2 0` eine gelbe. Die letzte Zahl sagt, wie lange man sie hält.
- `EasySingle` ist die E-Gitarre auf Leicht.

## Häufige Fehler

**Das Lied steht nicht in der Liste**

- Hast du nach dem Kopieren auf **Neu einlesen** geklickt?
- Heißt die Notendatei genau `notes.chart` oder `notes.mid`? Windows blendet Endungen gern aus, dann heißt sie in Wahrheit `notes.chart.txt`. Schalte im Explorer die Anzeige der Dateinamenerweiterungen ein.
- Liegt eine Audiodatei mit erlaubter Endung direkt daneben? `.flac` und `.m4a` erkennt das Spiel nicht.
- Ist die `.zip` entpackt?
- Hast du das Lied schon? Ordner mit genau denselben Noten zeigt das Spiel nur einmal, auch wenn Titel oder Musik anders sind.
- Ist der Liedordner nur eine Verknüpfung? Kopiere den echten Ordner.
- Liegt er sehr tief verschachtelt? Mehr als zehn Ordner tief sucht das Spiel nicht.

Startest du das Spiel [aus dem Quellcode](../README.md#entwicklung-starten), steht der Grund im Terminal, zum Beispiel „Liedordner übersprungen: … keine Audiodatei“.

**Titel oder Künstler fehlen**

- Heißt die Datei genau `song.ini` und nicht `song.ini.txt`?
- Steht `[song]` in der ersten Zeile?

**Ein Instrument oder eine Schwierigkeit ist gesperrt**

Dafür enthält das Lied keine Noten.

**„Das Lied konnte nicht geladen werden“**

Die Meldung nennt die Datei. Meist ist sie beschädigt. Öffne sie in einem Musikprogramm und speichere sie neu als `.ogg`.

**Alle Noten kommen zu früh oder zu spät**

- Bei jedem Lied: Miss die Verzögerung unter **Einstellungen → Kalibrieren**.
- Nur bei diesem Lied: Ergänze in `song.ini` die Zeile `delay = 100`. Dann kommen alle Noten 100 Millisekunden später, mit `-100` früher.

## Urheberrecht

Eigene Lieder bleiben auf deinem PC. Sie gehören nicht in dieses Repo, denn es ist öffentlich. Lade auch keine fremden Noten, Logos oder Albumbilder hoch.

Willst du mit Freunden online spielen, braucht jeder denselben Liedordner auf dem eigenen PC. Der Server überträgt keine Lieder.
