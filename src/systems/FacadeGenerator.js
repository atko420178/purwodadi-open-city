/**
 * Dinding bangunan dibangun langsung dari sisi-sisi footprint.
 * Tahap 3A: dinding polos (tinggi puncak dinding per titik mengikuti atap).
 * Tahap 3B menambahkan bukaan (jendela, pintu) dan detail di modul ini dan BuildingDetails.js.
 *
 * Konvensi: cincin luar berorientasi area > 0, lubang area < 0; normal luar sisi = (dz, 0, -dx) / panjang.
 */

/**
 * @param ring        cincin titik {x,z} (urutan sama dengan topHeights)
 * @param topHeights  tinggi puncak dinding pada tiap titik (sudah mengikuti bentuk atap)
 * @returns segitiga { p, n, uv } ; uv = [jarak sepanjang sisi (m), tinggi (m)]
 */
export function buildWalls(ring, topHeights) {
  const tris = []
  const count = ring.length
  let along = 0

  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    const a = ring[i]
    const b = ring[j]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz)

    if (len < 1e-6) continue

    const n = [dz / len, 0, -dx / len]
    const ha = topHeights[i]
    const hb = topHeights[j]
    const u0 = along
    const u1 = along + len
    along = u1

    const b0 = [a.x, 0, a.z]
    const b1 = [b.x, 0, b.z]
    const t1 = [b.x, hb, b.z]
    const t0 = [a.x, ha, a.z]

    tris.push(
      { p: [b0, b1, t1], n, uv: [[u0, 0], [u1, 0], [u1, hb]] },
      { p: [b0, t1, t0], n, uv: [[u0, 0], [u1, hb], [u0, ha]] }
    )
  }

  return tris
}
