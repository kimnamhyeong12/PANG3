import { usablePhotoCoordinates } from './photoImport';

export function mergeRegistrationPhotos(previous, incoming, maximum = 20) {
  const merged = new Map(previous.map(item => [item.sourceId, item]));
  for (const item of incoming) {
    if (!merged.has(item.sourceId) && merged.size < maximum) {
      const name = String(item.name || '').trim() || suggestedPhotoName(item.address, [...merged.values()]);
      merged.set(item.sourceId, { ...item, name });
    }
  }
  return [...merged.values()];
}

// An address is a suggested label, never a visit identity or a merge key.
export function suggestedPhotoName(address, items) {
  const base = String(address || '').trim().slice(0, 245) || '사진 방문지';
  const used = new Set(items.map(item => String(item.name || '').trim()));
  let name = base, number = 2;
  while (used.has(name)) name = `${base} (${number++})`;
  return name;
}

export function fillMissingPhotoNames(items) {
  const named = [];
  for (const item of items) {
    const name = String(item.name || '').trim() || suggestedPhotoName(item.address, [...items.filter(other => other !== item), ...named]);
    named.push({ ...item, name });
  }
  return named;
}

export function registrationProblem(items) {
  if (!items.length) return '사진을 선택해 주세요.';
  if (items.some(item => !item.uri)) return '읽을 수 없는 사진을 제외해 주세요.';
  if (items.some(item => !item.name.trim())) return '방문지명을 입력해 주세요.';
  if (items.some(item => !usablePhotoCoordinates(item.lat, item.lng))) return 'location-required';
  return '';
}

export async function photoAddress(lat, lng, { fetchImpl, signal }) {
  if (!usablePhotoCoordinates(lat, lng)) return '';
  const response = await fetchImpl(`https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}`, {
    signal, headers: { },
  });
  if (!response.ok) throw new Error('주소를 확인하지 못했습니다.');
  const data = await response.json();
  return data.documents?.[0]?.road_address?.address_name || data.documents?.[0]?.address?.address_name || '';
}

/** One atomic server transaction for the selected visits, including rollback file cleanup. */
export async function registerPhotoBatch({ items, context, buildForm, fetchImpl, onProgress }) {
  const problem = registrationProblem(items);
  if (problem || items.length > 10) throw new Error(problem || '사진 방문지는 최대 10개까지 선택해 주세요.');
  const result = { savedCount: 0, processedCount: 0, unknownCount: 0, pendingCount: items.length, failures: [], locations: [] };
  const uploads = [];
  let sent = false, definite = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const body = new FormData();
    body.append('createdByUserId', String(context.createdByUserId));
    if (context.groupId != null) body.append('groupId', String(context.groupId));
    body.append('items', JSON.stringify(items.map(item => ({ name: item.name.trim(), lat: Number(item.lat),
      lng: Number(item.lng), roadAddress: item.address || '', task: item.task || '' }))));
    for (const item of items) {
      const upload = await buildForm(item, context); uploads.push(upload);
      body.append('photos', upload.file);
    }
    sent = true;
    const response = await fetchImpl(`${context.url}/batch`, { method: 'POST', body, signal: controller.signal });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      definite = [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(response.status);
      throw new Error(data?.message || `사진 등록 실패 (HTTP ${response.status})`);
    }
    if (data?.savedCount !== items.length || !Array.isArray(data.locations) || data.locations.length !== items.length ||
        data.locations.some(row => !Number.isSafeInteger(row.taskId) || row.taskId <= 0 || !Number.isSafeInteger(row.progressId) || row.progressId <= 0))
      throw new Error('사진 등록 결과를 확인하지 못했습니다. 지도에서 확인해 주세요.');
    result.savedCount = items.length; result.processedCount = items.length; result.pendingCount = 0;
    result.locations = data.locations.map((row, i) => ({ ...row, detailAddress: items[i].name }));
  } catch (error) {
    const unknown = sent && !definite;
    result.unknownCount = unknown ? items.length : 0;
    result.processedCount = unknown ? 0 : items.length; result.pendingCount = 0;
    result.failures = items.map(item => ({ fileName: item.fileName, reason: error.message || '사진 등록 실패', unknown }));
  } finally {
    clearTimeout(timer);
    for (const upload of uploads) try { await upload.cleanup?.(); } catch {}
  }
  onProgress?.(result);
  return result;
}
