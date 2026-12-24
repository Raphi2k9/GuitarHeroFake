import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { listTarget } from './List'

const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')

function luminance(name: string): number {
  const hex = css.match(new RegExp(`--${name}: #([0-9a-f]{6});`))![1]!
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

test('Text ist auf jeder Fläche mit mindestens 4,5:1 lesbar', () => {
  for (const surface of ['bg', 'surface', 'surface-raised']) {
    for (const text of ['text', 'muted', 'accent', 'error']) {
      expect(contrast(text, surface), `${text} auf ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
    for (const edge of ['border', 'focus']) {
      expect(contrast(edge, surface), `${edge} auf ${surface}`).toBeGreaterThanOrEqual(3)
    }
  }
})

test('Listentasten bleiben innerhalb der Liste', () => {
  expect(listTarget('ArrowDown', 0, 1000)).toBe(1)
  expect(listTarget('ArrowUp', 0, 1000)).toBe(0)
  expect(listTarget('PageDown', 995, 1000)).toBe(999)
  expect(listTarget('End', 0, 1000)).toBe(999)
  expect(listTarget('ArrowUp', -1, 5)).toBe(0) // noch nichts gewählt
  expect(listTarget('ArrowDown', -1, 0)).toBeUndefined()
  expect(listTarget('ArrowLeft', 3, 5)).toBeUndefined()
})
