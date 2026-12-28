/**
 * Tinggi bangunan. Prioritas: tag height -> tag building:levels -> estimasi kategori -> cadangan.
 * Estimasi memakai angka acak deterministik (seed dari id OSM) sehingga hasilnya sama tiap dimuat.
 */

const FALLBACK_EAVE = 6
const ESTIMATE_MIN = 3
const ESTIMATE_MAX = 15
const TAG_MIN = 3
const TAG_MAX = 60
const TAG_FLOOR_HEIGHT = 3.2

export function createRng(seed) {
  let a = seed >>> 0
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function parseMeters(value) {
  if (value === undefined || value === null) return NaN
  const text = String(value)
  const match = text.match(/-?\d+(\.\d+)?/)
  if (!match) return NaN

  const number = parseFloat(match[0])
  return /ft|feet|'/.test(text) ? number * 0.3048 : number
}

function pickWeighted(options, u) {
  let acc = 0
  for (const [value, weight] of options) {
    acc += weight
    if (u < acc) return value
  }
  return options[options.length - 1][0]
}

/**
 * @returns {{ value:number, kind:'total'|'eave', levels:number|null, source:string }}
 *   kind 'total' = tinggi total (tag height, termasuk atap); 'eave' = tinggi dinding sampai tepi atap.
 */
export function resolveHeight({ tags, kit, rng, clusterU, attached }) {
  const tagHeight = parseMeters(tags.height)
  if (Number.isFinite(tagHeight) && tagHeight > 0) {
    return { value: clamp(tagHeight, TAG_MIN, TAG_MAX), kind: 'total', levels: null, source: 'tag-height' }
  }

  const tagLevels = parseMeters(tags['building:levels'])
  if (Number.isFinite(tagLevels) && tagLevels > 0) {
    return {
      value: clamp(tagLevels * TAG_FLOOR_HEIGHT, TAG_MIN, TAG_MAX),
      kind: 'eave',
      levels: Math.round(tagLevels),
      source: 'tag-levels'
    }
  }

  if (!kit) return { value: FALLBACK_EAVE, kind: 'eave', levels: null, source: 'cadangan' }

  if (kit.single) {
    const [lo, hi] = kit.single
    return { value: clamp(lo + rng() * (hi - lo), ESTIMATE_MIN, ESTIMATE_MAX), kind: 'eave', levels: 1, source: 'estimasi' }
  }

  // Bangunan dalam satu deret berbagi tinggi dasar (clusterU), dengan variasi kecil per bangunan.
  let levels = pickWeighted(kit.levels, attached ? clusterU : rng())

  if (attached && rng() < 0.2) {
    const min = kit.levels[0][0]
    const max = kit.levels[kit.levels.length - 1][0]
    levels = clamp(levels + (rng() < 0.5 ? -1 : 1), min, max)
  }

  const value = kit.ground + (levels - 1) * kit.upper
  return { value: clamp(value, ESTIMATE_MIN, ESTIMATE_MAX), kind: 'eave', levels, source: 'estimasi' }
}
