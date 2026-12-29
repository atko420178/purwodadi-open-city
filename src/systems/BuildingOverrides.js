import { pointInRing } from './BuildingFootprint.js'

/**
 * Koreksi manual per bangunan dari public/data/building_overrides.json (opsional).
 * Setiap entri memilih bangunan lewat "id" OSM (mis. "way/123") ATAU koordinat "lat" + "lon"
 * (bangunan yang footprint-nya memuat titik itu). Kolom yang boleh diisi:
 *   category  : residential | shophouse | retail | commercial | office | public | education | religious | industrial | large
 *   levels    : jumlah lantai
 *   height    : tinggi dinding sampai tepi atap (m); menggantikan levels
 *   roof      : "gable" | "hip" | "flat"
 *   wallColor, roofColor, shutterColor : warna hex, mis. "#d9d0bf"
 */
export async function loadOverrides() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/building_overrides.json`)
    if (!response.ok) return []

    const data = await response.json()
    return Array.isArray(data.overrides) ? data.overrides : []
  } catch {
    return []
  }
}

/** @returns Map(indeks item -> override) */
export function matchOverrides(overrides, items, project) {
  const matched = new Map()
  if (!overrides?.length) return matched

  for (const override of overrides) {
    let index = -1

    if (override.id !== undefined) {
      index = items.findIndex((item) => item.id === String(override.id))
    } else if (Number.isFinite(override.lat) && Number.isFinite(override.lon)) {
      const p = project([override.lon, override.lat])
      index = items.findIndex(
        (item) =>
          p.x >= item.metrics.bbox.minX && p.x <= item.metrics.bbox.maxX &&
          p.z >= item.metrics.bbox.minZ && p.z <= item.metrics.bbox.maxZ &&
          pointInRing(p.x, p.z, item.ring)
      )
    }

    if (index >= 0) matched.set(index, override)
  }

  return matched
}
