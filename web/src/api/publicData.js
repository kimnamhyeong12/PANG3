import { api } from './client.js';

// SgisBoundaryController GET /api/sgis/boundaries?admCode= (기본 21100 = 부산 사하구)
// → GeoJSON FeatureCollection (WGS84), feature.properties: { adm_cd, adm_nm, addr_en, x, y }
export function fetchBoundaries(admCode) {
  return api.get('/api/sgis/boundaries', { admCode });
}


export function fetchRegionBoundaries(sido, sigungu, legacyCode) {
  if (sido && sigungu) return api.get('/api/sgis/boundaries/by-region', { sido, sigungu });
  if (/^\d{5}$/.test(String(legacyCode || ''))) return fetchBoundaries(legacyCode);
  return Promise.resolve({ type: 'FeatureCollection', features: [] });
}
