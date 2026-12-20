// Pure geometry helpers for the North Dallas explorer.
// Classic script (no modules) so it works on GitHub Pages and in scripts/qa-dashboard.mjs via node:vm.
// Coordinates: GeoJSON order [lng, lat]; points passed in as Leaflet order [lat, lng].
(function (root) {
  'use strict';

  // Study area used to reject geocoder hits outside North Dallas.
  const STUDY_BOUNDS = { minLat: 32.8, maxLat: 33.7, minLng: -97.4, maxLng: -96.35 };

  function inStudyArea(ll) {
    if (!Array.isArray(ll)) return false;
    const [lat, lng] = ll;
    return Number.isFinite(lat) && Number.isFinite(lng) &&
      lat > STUDY_BOUNDS.minLat && lat < STUDY_BOUNDS.maxLat &&
      lng > STUDY_BOUNDS.minLng && lng < STUDY_BOUNDS.maxLng;
  }

  // Ray casting on one linear ring.
  function ringContains(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // Outer ring minus holes.
  function polygonContains(rings, x, y) {
    if (!Array.isArray(rings) || !rings.length || !ringContains(rings[0], x, y)) return false;
    for (let k = 1; k < rings.length; k++) if (ringContains(rings[k], x, y)) return false;
    return true;
  }

  function geometryContains(geometry, ll) {
    if (!geometry || !Array.isArray(ll)) return false;
    const lat = ll[0], lng = ll[1];
    switch (geometry.type) {
      case 'Polygon': return polygonContains(geometry.coordinates, lng, lat);
      case 'MultiPolygon': return geometry.coordinates.some(p => polygonContains(p, lng, lat));
      case 'GeometryCollection': return (geometry.geometries || []).some(g => geometryContains(g, ll));
      default: return false;
    }
  }

  // Plano splits high school into 9–10 ("high") and 11–12 ("senior").
  function zoneLevel(gradeLevel) {
    return gradeLevel === 'senior' ? 'high' : gradeLevel;
  }

  root.GeoUtils = Object.freeze({ STUDY_BOUNDS, inStudyArea, ringContains, polygonContains, geometryContains, zoneLevel });
})(typeof window !== 'undefined' ? window : globalThis);
