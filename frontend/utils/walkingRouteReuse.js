import { hasVisitCoordinates, isVisitComplete, visitDistance } from './visitOrder';

const keyOf = row => String(row?.id ?? row?.taskId ?? `${row?.lat},${row?.lng},${row?.detailAddress}`);
const point = value => ({ lat: Number(value.lat), lng: Number(value.lng) });
const samePoint = (a, b) => hasVisitCoordinates(a) && hasVisitCoordinates(b) && Number(a.lat) === Number(b.lat) && Number(a.lng) === Number(b.lng);
const members = rows => JSON.stringify(rows.map(row => [keyOf(row), Number(row.lat), Number(row.lng)])
  .sort((a, b) => a[0].localeCompare(b[0])));

// Active-map memory only. Never persist provider route geometry to device storage.
export function createWalkingRouteCache(plan, scope, rows, day) {
  return { scope, day, members: members(rows), legs: Array.isArray(plan?.legs) ? plan.legs.slice(0, 11) : [] };
}

export function reuseWalkingRoute(cache, scope, rows, day, start, target) {
  if (!cache || cache.scope !== scope || cache.day !== day || cache.members !== members(rows)
    || !hasVisitCoordinates(start) || !hasVisitCoordinates(target) || isVisitComplete(target)) return null;
  const returning = target.isReturnLocation === true;
  const options = cache.legs.filter(leg => Boolean(leg.isReturnLocation) === returning
    && (returning || String(leg.destinationKey) === keyOf(target)) && samePoint(leg.to, target)
    && visitDistance(start, leg.from) <= 30);
  options.sort((a, b) => visitDistance(start, a.from) - visitDistance(start, b.from));
  const leg = options.find(row => Number.isFinite(row.totalDuration) && row.totalDuration >= 0
    && Number.isFinite(row.totalDistance) && row.totalDistance >= 0 && Array.isArray(row.path)
    && row.path.length >= (row.totalDistance === 0 ? 1 : 2)
    && row.path.every(p => hasVisitCoordinates({ lat: p.latitude ?? p.lat, lng: p.longitude ?? p.lng })));
  if (!leg) return null;
  return { segment: { ...leg, mode: 'walk', fromName: '현재 위치', toName: target.detailAddress || target.name || '목적지' },
    totalDuration: leg.totalDuration };
}

export function rememberWalkingRoute(cache, scope, rows, day, start, target, result) {
  const next = cache?.scope === scope && cache?.day === day && cache?.members === members(rows)
    ? { ...cache, legs: [...cache.legs] } : createWalkingRouteCache(null, scope, rows, day);
  const leg = { ...result.segment, from: point(start), to: point(target), destinationKey: keyOf(target),
    isReturnLocation: target.isReturnLocation === true, mode: 'walk' };
  next.legs = next.legs.filter(row => !(String(row.destinationKey) === keyOf(target)
    && Boolean(row.isReturnLocation) === Boolean(leg.isReturnLocation) && samePoint(row.from, start)));
  next.legs.push(leg);
  next.legs = next.legs.slice(-32);
  return next;
}
