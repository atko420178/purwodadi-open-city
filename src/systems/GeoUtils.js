// Utilitas geografis: akses tag/koordinat GeoJSON dan proyeksi lon/lat -> meter.
// Satu-satunya tempat proyeksi didefinisikan, agar bangunan dan jalan selalu selaras.

const METERS_PER_DEGREE = 111320

export function getTags(feature) {
  return feature.properties?.tags || feature.properties || {}
}

export function getCoordinates(geometry) {
  if (!geometry) return []

  switch (geometry.type) {
    case 'Polygon':
      return geometry.coordinates.flat()
    case 'MultiPolygon':
      return geometry.coordinates.flat(2)
    case 'LineString':
      return geometry.coordinates
    case 'MultiLineString':
      return geometry.coordinates.flat()
    default:
      return []
  }
}

export function collectBounds(features) {
  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity

  for (const feature of features) {
    for (const [lon, lat] of getCoordinates(feature.geometry)) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue

      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
    }
  }

  if (!Number.isFinite(minLon)) {
    throw new Error('Tidak ditemukan koordinat GeoJSON yang valid.')
  }

  return { minLon, maxLon, minLat, maxLat }
}

/**
 * Proyeksi equirectangular lokal berpusat di tengah bounding box seluruh data.
 * x = timur (+), z = selatan (+). Koordinat OSM asli tidak diubah.
 */
export function createProjection(features) {
  const bounds = collectBounds(features)
  const centerLat = (bounds.minLat + bounds.maxLat) / 2
  const centerLon = (bounds.minLon + bounds.maxLon) / 2
  const scaleX = METERS_PER_DEGREE * Math.cos(centerLat * Math.PI / 180)
  const scaleY = METERS_PER_DEGREE

  return {
    bounds,
    centerLon,
    centerLat,
    scaleX,
    scaleY,
    width: (bounds.maxLon - bounds.minLon) * scaleX,
    depth: (bounds.maxLat - bounds.minLat) * scaleY,
    project([lon, lat]) {
      return {
        x: (lon - centerLon) * scaleX,
        z: -(lat - centerLat) * scaleY
      }
    }
  }
}

export function hashString(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0
  return h
}
