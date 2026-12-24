// Aussehen der Bahn je Instrument. Die Spurfarben bleiben überall gleich, damit man nicht umlernen muss.
import { Color } from 'three'
import type { Instrument } from '../../shared/types'

export interface BoardStyle {
  laneCount: number
  /** Streifen in Längsrichtung, von links nach rechts gleichmäßig verteilt. */
  floor: number[]
  lane: number
  edge: number
  measure: number
  beat: number
  rails: [left: number, right: number]
  /** Rand unter jeder Note. */
  collar: number
}

export const STYLES: Record<Instrument, BoardStyle> = {
  // Neon auf Schwarzviolett, Bundstäbe und Notenränder aus Metall
  guitar: {
    laneCount: 5, floor: [0x150a2e], lane: 0x5a3f96, edge: 0x2c1a57, measure: 0xc9d2e6, beat: 0x4b2f86,
    rails: [0xff2bd6, 0x19e3ff], collar: 0xb9c4dc,
  },
  // Griffbrett aus Holz mit Bünden aus Messing, Rand wie Elfenbein
  rhythm: {
    laneCount: 5,
    floor: [0x3a2113, 0x432818, 0x361d10, 0x3f2516, 0x4a2d1a, 0x3b2214, 0x452917, 0x38200f, 0x412617, 0x3c2112, 0x472b19, 0x351c0f],
    lane: 0xa07a4c, edge: 0x22120a, measure: 0xffc766, beat: 0x7d5a31,
    rails: [0xffa23d, 0xffd9a0], collar: 0xf3e3c3,
  },
  // Dunkle Trommelfelle, Ränder wie Chrom
  drums: {
    laneCount: 4, floor: [0x101420, 0x141a29], lane: 0x101420, edge: 0x3d4a68, measure: 0x8fa3cc, beat: 0x35415e,
    rails: [0xa3aec4, 0xa3aec4], collar: 0xb4bed2,
  },
}

export const WHITE = new Color(0xffffff)
export const STAR_COLOR = new Color(0x9ff6ff)
/** Star Power */
export const STAR_BLUE = new Color(0x18a8ff)
export const MISSED = new Color(0x2b2440)
export const MISSED_DARK = new Color(0x1f1933)
