// Der Schriftzug als Leuchtröhren: selbst gezeichnete Linien, deshalb ohne Schriftdatei.
// Pro Buchstabe Breite und Pfad, Grundlinie bei y = 98.
const LETTERS: Record<string, [width: number, path: string]> = {
  G: [68, 'M66 24C59 9 48 2 36 2 15 2 2 20 2 50s13 48 34 48c20 0 32-12 32-32V54H42'],
  H: [58, 'M2 2v96M58 2v96M2 50h56'],
  F: [50, 'M2 98V2h48M2 48h40'],
  u: [42, 'M2 40v36c0 14 8 22 20 22s20-8 20-22V40'],
  i: [2, 'M2 40v58M2 14v2'],
  t: [32, 'M14 14v66c0 12 6 18 18 18M2 40h28'],
  a: [42, 'M42 40v58M42 69a20 29 0 1 0-40 0 20 29 0 1 0 40 0'],
  r: [28, 'M2 98V40M2 66c0-17 10-26 26-26'],
  e: [42, 'M2 69h40c0-18-7-29-20-29S2 52 2 69s8 29 21 29c8 0 14-4 18-10'],
  o: [42, 'M2 69a20 29 0 1 0 40 0 20 29 0 1 0-40 0'],
  k: [42, 'M2 2v96M40 40 2 76M17 62l25 36'],
}
const GAP = 19

function layout(word: string, startX: number) {
  let x = startX
  const letters = [...word].map((letter) => {
    const [width, path] = LETTERS[letter]!
    const at = x
    x += width + GAP
    return { at, path }
  })
  return { letters, endX: x }
}
const first = layout('GuitarHero', 0)
const second = layout('Fake', first.endX)

export function Wordmark() {
  return (
    <svg viewBox={`-6 -6 ${second.endX - GAP + 12} 112`} aria-hidden>
      {[first, second].map(({ letters }, i) => (
        <g key={i} className="tube">
          {/* Erst das farbige Glas, darauf der helle Kern. */}
          {['glass', 'core'].map((part) => (
            <g key={part} className={part}>
              {letters.map(({ at, path }) => <path key={at} d={path} transform={`translate(${at})`} />)}
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}
