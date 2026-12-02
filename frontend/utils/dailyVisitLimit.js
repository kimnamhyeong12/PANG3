export const DAILY_VISIT_LIMIT = 10;

export function assertVisitCapacity(count, additional) {
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(additional) || additional < 0)
    throw new Error('방문지 개수를 확인하지 못했습니다. 다시 시도해 주세요.');
  const remaining = Math.max(0, DAILY_VISIT_LIMIT - count);
  if (additional > remaining) throw new Error(`하루 방문지는 최대 10개입니다. 현재 ${count}개가 있어 최대 ${remaining}개까지 추가할 수 있습니다.`);
}

export async function ensureDailyVisitCapacity(baseUrl, additional, fetchImpl) {
  const response = await fetchImpl(`${String(baseUrl).replace(/\/+$/, '')}/api/locations/daily-capacity`);
  const data = await response.json();
  if (!response.ok || data?.limit !== DAILY_VISIT_LIMIT || !Number.isInteger(data.count))
    throw new Error(data?.message || '오늘 방문지 개수를 확인하지 못했습니다. 다시 시도해 주세요.');
  assertVisitCapacity(data.count, additional);
  return data;
}
