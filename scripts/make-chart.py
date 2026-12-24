#!/usr/bin/env python3
"""Macht aus Musikdateien einen Liedordner: Tonspuren, Notenentwurf, song.ini und Cover.

python3 scripts/make-chart.py <Lied aus SONGS> <Ordner mit den Originaldateien>

Werkzeug für `songs/`, nicht Teil der App. Braucht ffmpeg, numpy und scipy. Der Entwurf folgt den
erkannten Anschlägen. Ob er sich gut spielt, muss ein Mensch ausprobieren.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d, median_filter, percentile_filter
from scipy.signal import istft, stft

# start: Zeit eines Taktanfangs in den Originaldateien. steps: Raster je Schlag, 3 = Shuffle.
# files: Datei → (Beginn in s, Lautstärke). stems: Spur im Spiel → Dateien.
# play: Instrument → Quellen nach Vorrang, je mit Frequenzbereich. sections: Takt → Name.
SONGS = {
    'freedom-to-share': {
        'title': 'Freedom to Share', 'artist': 'TheDICE', 'year': 2012, 'preview_bar': 41, 'hue': 0.55,
        'bpm': 180, 'start': 0.135, 'steps': 4,
        'files': {
            'drums.flac': (10.179, 1.25), 'bass.flac': (20.709, 0.9), 'lead guitar.flac': (9.414, 3.8),
            'eguitar.flac': (52.122, 2.0), 'powerchords.flac': (14.555, 1.05), 'mguitar.flac': (-1.212, 3.3),
            'aguitar.flac': (53.091, 7), 'piano.flac': (36.121, 1.0), 'epiano.flac': (0.095, 0.55),
            'viola.flac': (5.280, 0.6), 'choir.flac': (32.121, 0.5),
        },
        'stems': {
            'drums': ['drums.flac'], 'rhythm': ['aguitar.flac', 'bass.flac'],
            'guitar': ['lead guitar.flac', 'eguitar.flac', 'powerchords.flac', 'mguitar.flac'],
            'song': ['piano.flac', 'epiano.flac', 'viola.flac', 'choir.flac'],
        },
        'play': {
            'guitar': [('lead guitar.flac', 80, 5000), ('eguitar.flac', 80, 5000), ('powerchords.flac', 80, 5000),
                       ('mguitar.flac', 80, 5000)],
            'rhythm': [('aguitar.flac', 80, 5000), ('bass.flac', 40, 1500)],
            'drums': 'drums.flac',
        },
        'sections': {0: 'Intro', 16: 'Riff 1', 24: 'Verse 1', 34: 'Bridge', 41: 'Acoustic 1', 57: 'Break', 63: 'Riff 2', 67: 'Lead',
                     79: 'Verse 2', 83: 'Acoustic 2', 96: 'Outro'},
    },
    'dirty-gertie': {
        'title': 'Dirty Gertie', 'artist': 'Shane Ivers', 'year': 2021, 'preview_bar': 17, 'hue': 0.02,
        'bpm': 128, 'start': 0.024, 'steps': 3,
        'files': {'dirty-gertie.mp3': (0, 1)},
        'stems': {'song': ['dirty-gertie.mp3']},
        'play': {
            'guitar': [('dirty-gertie.mp3', 300, 4000)], 'rhythm': [('dirty-gertie.mp3', 50, 300)],
            'drums': 'dirty-gertie.mp3',
        },
        'sections': {0: 'Riff 1', 17: 'Bridge 1', 21: 'Riff 2', 37: 'Bridge 2', 41: 'Riff 3', 57: 'Bridge 3', 61: 'Riff 4'},
    },
}

# Noten pro Sekunde im Schnitt, kleinster Abstand in s, Spuren der Gitarre
LEVELS = {'Expert': (5, 0.1, 5), 'Hard': (3.5, 0.15, 5), 'Medium': (2, 0.3, 4), 'Easy': (0.8, 0.45, 3)}
TRACKS = {'guitar': 'Single', 'rhythm': 'DoubleRhythm', 'drums': 'Drums'}
KICK, RED, YELLOW, BLUE, GREEN = range(5)

RATE = 44100
HOP = 128
WINDOW = 1024
TICKS = 192  # pro Schlag
LOUDNESS = 0.11  # alle Lieder ungefähr gleich laut


def load(path, channels=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', str(channels), '-ar', str(RATE), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels)


def split_percussive(x):
    """Trennt Töne (waagerecht im Spektrum) von Schlägen (senkrecht)."""
    _, _, spectrum = stft(x, RATE, nperseg=2048, noverlap=1536)
    size = np.abs(spectrum).astype(np.float32)
    tones, hits = median_filter(size, (1, 31)) ** 2, median_filter(size, (31, 1)) ** 2
    share = hits / (tones + hits + 1e-12)
    return [istft(spectrum * part, RATE, nperseg=2048, noverlap=1536)[1][:len(x)] for part in (1 - share, share)]


class Sound:
    """Eine Quelle in einem Frequenzbereich: wie laut sie ist und wo sie neu anschlägt."""

    def __init__(self, x, low, high):
        self.x = x
        padded = np.concatenate([np.zeros(WINDOW), x, np.zeros(WINDOW)]).astype(np.float32)
        frames = np.lib.stride_tricks.sliding_window_view(padded, WINDOW)[::HOP]
        freq = np.fft.rfftfreq(WINDOW, 1 / RATE)
        keep = (freq >= low) & (freq < high)
        size = np.concatenate([np.abs(np.fft.rfft(part * np.hanning(WINDOW), axis=1))[:, keep]
                               for part in np.array_split(frames, 40)])
        self.level = np.sqrt((size ** 2).mean(1))
        size = np.log1p(size * 10)
        rise = np.zeros(len(size))
        rise[4:] = np.maximum(0, size[4:] - size[:-4]).mean(1)
        rise = np.maximum(0, rise - percentile_filter(rise, 60, size=self.frames(0.6)))
        # Nur echte Spitzen zählen, nicht die Flanke eines Anschlags daneben
        self.attack = np.where(rise == maximum_filter1d(rise, 2 * self.frames(0.035) + 1), rise, 0)

    @staticmethod
    def frames(seconds): return max(1, int(seconds * RATE / HOP))

    def index(self, times): return np.clip(((np.asarray(times) * RATE + WINDOW / 2) / HOP).astype(int), 0, len(self.level) - 1)

    def at(self, times, reach=0.03):
        """Stärkster Anschlag nahe an jedem Zeitpunkt."""
        return maximum_filter1d(self.attack, 2 * self.frames(reach) + 1)[self.index(times)]

    def loud(self, start, length):
        a, b = self.index([start, start + length])
        return float(np.sqrt((self.level[a:b + 1] ** 2).mean()))

    def peaks(self):
        return (np.flatnonzero(self.attack > 0.1 * self.attack.max()) * HOP - WINDOW / 2) / RATE

    def pitch(self, start, length):
        """Tonhöhe in Halbtönen: der Ton, dessen Obertöne zusammen am stärksten sind."""
        a = int((start + 0.02) * RATE)
        part = self.x[a:a + int(np.clip(length - 0.03, 0.08, 0.2) * RATE)]
        if len(part) < 1000: return 52
        size = np.abs(np.fft.rfft(part * np.hanning(len(part)), 1 << 15))
        notes = np.arange(28, 80)
        hertz = 440 * 2 ** ((notes - 69) / 12)
        return int(notes[np.argmax(sum(size[np.round(hertz * h * (1 << 15) / RATE).astype(int)] / h for h in range(1, 5)))])

    def ring(self, start, longest):
        """Wie lange der Ton nach dem Anschlag klingt."""
        a, b = self.index([start + 0.03, start + longest])
        quiet = np.flatnonzero(self.level[a:b] < 0.35 * self.level[a:a + self.frames(0.08)].max(initial=0))
        return (quiet[0] * HOP / RATE + 0.03) if len(quiet) else longest


class Grid:
    def __init__(self, song, seconds):
        self.steps, self.beat = song['steps'], 60 / song['bpm']
        self.bar = 4 * self.steps  # Rasterschritte im Takt
        self.step = self.beat / self.steps
        self.count = int(seconds / self.step)
        self.times = np.arange(self.count) * self.step
        self.tick = TICKS // self.steps
        place = np.arange(self.count) % self.bar
        inner = {4: [1, .4, .7, .4], 3: [1, .35, .7]}[self.steps]
        self.weight = np.array(inner)[place % self.steps] * np.where(place == 0, 1.2, 1)


def local_scale(values, width):
    """Teilt durch das, was in der Umgebung ein kräftiger Anschlag ist. So bekommen auch leise Teile Noten."""
    return values / np.maximum(percentile_filter(values, 92, size=width, mode='nearest'), 0.25 * np.percentile(values, 95) + 1e-9)


def thin(steps, score, grid, level):
    """Behält die wichtigsten Anschläge, bis Abstand und Dichte zur Schwierigkeit passen."""
    per_second, gap, _ = LEVELS[level]
    window = 2 * grid.bar
    most = per_second * 1.35 * window * grid.step
    kept = np.zeros(grid.count)
    for step in sorted(steps, key=lambda s: -score[s]):
        reach = int(np.ceil(gap / grid.step - 1e-6)) - 1
        if kept[max(0, step - reach):step + reach + 1].any(): continue
        if kept[max(0, step - window // 2):step + window // 2].sum() >= most: continue
        kept[step] = 1
    return [int(s) for s in np.flatnonzero(kept)]


def strings(sources, grid, section_starts):
    """Gitarre und Rhythmus: Liste je Schwierigkeit aus (Schritt, Spuren, Länge in Schritten)."""
    # Je zwei Takte spielt die erste Quelle, die dort wirklich klingt.
    block = 2 * grid.bar
    loudest = [np.percentile(s.level, 95) for s in sources]
    owner = np.full(grid.count, -1)
    for start in range(0, grid.count, block):
        for i, sound in enumerate(sources):
            if sound.loud(start * grid.step, block * grid.step) > 0.2 * loudest[i]:
                owner[start:start + block] = i
                break
    score = np.zeros(grid.count)
    for i, sound in enumerate(sources):
        mine = owner == i
        score[mine] = local_scale(sound.at(grid.times), 4 * grid.bar)[mine]
    steps = np.flatnonzero(score > 0.3)
    score = score * grid.weight
    gaps = dict(zip(steps, np.diff(np.append(steps, grid.count)) * grid.step))
    pitch = {s: sources[owner[s]].pitch(grid.times[s], gaps[s]) for s in steps}

    out = {}
    for level, (_, _, lanes) in LEVELS.items():
        steps = thin(steps, score, grid, level)  # leichter = Auswahl aus schwerer
        lane = {}
        for a, b in zip(section_starts, section_starts[1:] + [grid.count]):
            part = [s for s in steps if a <= s < b]
            # Tiefe Töne links, hohe rechts, gleiche Töne im Abschnitt immer auf derselben Spur
            names, amount = np.unique([pitch[s] for s in part], return_counts=True)
            middle = (np.cumsum(amount) - amount / 2) / max(1, amount.sum())
            lane |= {s: int(lanes * middle[np.searchsorted(names, pitch[s])]) for s in part}
        strong = np.percentile([score[s] for s in steps], {'Expert': 72, 'Hard': 80, 'Medium': 92}.get(level, 100)) if steps else 0
        notes = []
        for s, following in zip(steps, steps[1:] + [grid.count]):
            room = (following - s) * grid.step
            chord = level != 'Easy' and score[s] >= strong and s % grid.steps == 0 and room > 0.2
            tone = min(sources[owner[s]].ring(grid.times[s], min(room, 8 * grid.beat)), room - max(0.15, grid.beat / 2))
            length = int(tone / grid.step) if tone >= max(0.4, grid.beat) else 0
            other = lane[s] + (1 if lane[s] < lanes - 1 else -1)
            notes.append((s, sorted({lane[s], other}) if chord else [lane[s]], length))
        out[level] = notes
    return out


def drums(x, grid):
    def scaled(low, high): return local_scale(Sound(x, low, high).at(grid.times, 0.025), 8 * grid.bar)
    # Ein tiefer Basston ist kein Kick: Der klickt auch in den Mitten.
    click = scaled(1500, 6000)
    kick, tom, snare, hat = np.minimum(scaled(35, 110), 2 * click), scaled(110, 400), click, scaled(8000, 16000)
    bright = Sound(x, 6000, 16000)
    # Becken klingen nach, eine Hi-Hat nicht
    after = np.array([bright.loud(t + 0.2, 0.15) for t in grid.times])
    crash = (hat > 0.7) & (after > np.percentile(after, 93)) & (np.arange(grid.count) % grid.steps == 0)
    hits = {}
    for s in np.flatnonzero(scaled(30, 16000) > 0.2):
        lanes = [KICK] if kick[s] > 0.5 else []
        if crash[s]: lanes.append(GREEN)
        elif snare[s] > 0.6 and tom[s] > 0.35: lanes.append(RED)
        elif tom[s] > 0.7 and hat[s] < 0.35 and KICK not in lanes: lanes.append(BLUE)
        elif hat[s] > 0.35: lanes.append(YELLOW)
        if lanes: hits[s] = lanes
    score = (kick + snare + 0.6 * hat + crash) * grid.weight
    out, steps = {}, list(hits)
    for level in LEVELS:
        steps = thin(steps, score, grid, level)
        if level == 'Hard':  # viel dichter wird es oft nicht, also die leisesten Schläge weglassen
            steps = [s for s in steps if score[s] > np.percentile(score[steps], 15)]
        keep = {'Easy': 1, 'Medium': 2}.get(level, 3)
        # Leicht: nur Kick, Snare und Hi-Hat, Kick auf der Eins und der Drei
        easier = (lambda lane: YELLOW if level == 'Easy' and lane in (BLUE, GREEN) else lane)
        def order(s): return [KICK, RED, GREEN, BLUE, YELLOW] if s // grid.steps % 2 == 0 else [RED, KICK, GREEN, BLUE, YELLOW]
        out[level] = [(int(s), sorted(easier(lane) for lane in sorted(hits[s], key=order(s).index)[:keep]), 0) for s in steps]
    return out


def star_power(charts, grid, wanted=6):
    """Gleichmäßig verteilte Phrasen von zwei Takten, in denen jedes Instrument etwas zu spielen hat."""
    window = 2 * grid.bar
    enough = [a for a in range(0, grid.count - window, window)
              if all(sum(a <= s < a + window for s, *_ in levels['Easy']) >= 1 and sum(a <= s < a + window for s, *_ in levels['Expert']) >= 4
                     for levels in charts.values())]
    return [enough[i] for i in np.unique(np.linspace(1, len(enough) - 3, wanted).astype(int))]


def write_chart(song, charts, grid, sections, phrases):
    def block(name, lines): return f'[{name}]\n{{\n' + ''.join(f'  {line}\n' for line in lines) + '}\n'
    parts = [
        block('Song', [f'Name = "{song["title"]}"', f'Artist = "{song["artist"]}"', f'Resolution = {TICKS}']),
        block('SyncTrack', ['0 = TS 4', f'0 = B {song["bpm"] * 1000}']),
        block('Events', [f'{bar * 4 * TICKS} = E "section {name}"' for bar, name in sorted(sections.items())]),
    ]
    for level in reversed(LEVELS):
        for instrument, track in TRACKS.items():
            lines = [(a * grid.tick, 0, f'S 2 {2 * grid.bar * grid.tick}') for a in phrases]
            lines += [(s * grid.tick, 1 + lane, f'N {lane} {length * grid.tick}') for s, lanes, length in charts[instrument][level] for lane in lanes]
            parts.append(block(level + track, [f'{tick} = {what}' for tick, _, what in sorted(lines)]))
    return ''.join(parts)


def cover(path, hue):
    """Eigenes Bild: Neonsonne über einem Gitter, Farbe je Lied."""
    y, x = np.mgrid[-1:1:512j, -1:1:512j]
    tone = 0.5 + 0.5 * np.cos(2 * np.pi * (hue + np.array([0, 1 / 3, 2 / 3])))
    sun = (x ** 2 + (y + 0.15) ** 2 < 0.3) & ~((y > -0.2) & (np.sin(60 * y) > 0.3))
    depth = 1 / np.maximum(0.02, y - 0.35)
    lines = (y > 0.36) & ((np.abs((x * depth) % 1 - 0.5) > 0.46) | (np.abs(depth % 1 - 0.5) > 0.44))
    image = np.array([0.05, 0.02, 0.1]) + np.clip(0.4 - np.abs(y - 0.35), 0, 1)[..., None] * tone * 0.8
    image[sun] = (np.array([1, 0.85, 0.4]) * (0.6 - y[sun, None]) + tone * (0.4 + y[sun, None]))
    image[lines] = tone * 0.9 + 0.1
    raw = (np.clip(image, 0, 1) * 255).astype(np.uint8).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '512x512', '-i', '-', '-frames:v', '1', str(path)],
                   input=raw, check=True)


def main(name, source_dir):
    song, target = SONGS[name], Path(__file__).parent.parent / 'songs' / name
    target.mkdir(parents=True, exist_ok=True)
    bar = 240 / song['bpm']
    shift = bar - song['start']  # Stille davor, damit die Datei mit einem ganzen Takt beginnt
    files = {file: (load(Path(source_dir) / file, 2) * gain, shift + start) for file, (start, gain) in song['files'].items()}
    length = int(max(len(x) / RATE + start for x, start in files.values() ) * RATE)
    length = min(length, int((song.get('end', 1e9) + shift) * RATE))

    def place(names):
        out = np.zeros((length, 2), np.float32)
        for file in names:
            x, start = files[file]
            at = round(start * RATE)
            x = x[max(0, -at):][:length - max(0, at)]
            out[max(0, at):max(0, at) + len(x)] += x
        return out

    stems = {stem: place(names) for stem, names in song['stems'].items()}
    whole = sum(stems.values())
    louder = min(LOUDNESS / np.sqrt((whole ** 2).mean()), 0.85 / np.abs(whole).max())
    for stem, x in stems.items():
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-', '-map_metadata', '-1',
                        '-c:a', 'libvorbis', '-q:a', '5', str(target / f'{stem}.ogg')], input=(x * louder).astype(np.float32).tobytes(), check=True)

    grid = Grid(song, length / RATE)
    sections = song['sections']
    starts = [b * grid.bar for b in sorted(sections)]
    mono = {file: place([file]).mean(1) for file in files}
    alone = len(files) > 1  # sonst stecken alle Instrumente in einer Datei
    tones = {file: x if alone else split_percussive(x)[0] for file, x in mono.items()}
    sounds = {i: [Sound(tones[file], low, high) for file, low, high in song['play'][i]] for i in ('guitar', 'rhythm')}
    charts = {i: strings(s, grid, starts) for i, s in sounds.items()}
    beats = mono[song['play']['drums']]
    charts['drums'] = drums(beats if alone else split_percussive(beats)[1], grid)

    phrases = star_power(charts, grid)
    (target / 'notes.chart').write_text(write_chart(song, charts, grid, sections, phrases))
    (target / 'song.ini').write_text('\n'.join([
        '[song]', f'name = {song["title"]}', f'artist = {song["artist"]}', f'year = {song["year"]}', 'genre = Rock', 'charter = GuitarHeroFake',
        *[f'diff_{i} = {min(6, round(len(levels["Expert"]) / (length / RATE)))}' for i, levels in charts.items()],
        f'song_length = {length * 1000 // RATE}', f'preview_start_time = {int((song["preview_bar"]) * bar * 1000)}', '']))
    cover(target / 'album.png', song['hue'])
    report(charts, sounds | {'drums': [Sound(beats, 30, 16000)]}, grid, phrases, target)


def report(charts, sounds, grid, phrases, target):
    print(f'{target.name}: {grid.count * grid.step:.0f} s, {len(phrases)} Star-Power-Phrasen in Takt {[a // grid.bar for a in phrases]}, '
          f'{sum(f.stat().st_size for f in target.glob("*.ogg")) / 1e6:.1f} MB Ton')
    for instrument, levels in charts.items():
        heard = np.sort(np.concatenate([s.peaks() for s in sounds[instrument]]))
        for level, notes in levels.items():
            times = np.array([n[0] for n in notes]) * grid.step
            near = np.searchsorted(heard, times).clip(1, len(heard) - 1)
            off = np.minimum(np.abs(heard[near] - times), np.abs(heard[near - 1] - times))
            lanes = np.bincount([lane for n in notes for lane in n[1]], minlength=5)
            print(f'  {instrument:7}{level:7}{len(notes):5} Anschläge {len(notes) / (times[-1] - times[0]):4.1f}/s  '
                  f'neben dem Ton {off.mean() * 1000:3.0f} ms  Spuren {lanes}  Akkorde {sum(len(n[1]) > 1 for n in notes)}  '
                  f'gehalten {sum(n[2] > 0 for n in notes)}  längste Pause {np.diff(times).max():.1f} s')


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in SONGS: sys.exit(f'{__doc__}\nLieder: {", ".join(SONGS)}')
    main(*sys.argv[1:])
