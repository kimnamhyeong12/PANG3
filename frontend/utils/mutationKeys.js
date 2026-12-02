// Keep an operation key while its result is unknown. Acknowledged success ends the operation.
// No address/content-based de-duplication is performed by the server.
const pending = new Map();
export function newMutationKey() {
  return globalThis.crypto?.randomUUID?.() || `m.${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}.${Math.random().toString(36).slice(2)}`;
}
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}
export function prepareMutation(url, options = {}) {
  const path = new URL(String(url), 'https://local').pathname;
  if (options.method !== 'POST' || !(/^\/api\/(locations(?:\/bulk|\/batch|\/photos(?:\/batch)?)?|tasks|task-progress)$/.test(path) || /^\/api\/projects\/\d+\/places\/register$/.test(path))) return null;
  let fields;
  if (typeof options.body === 'string') {
    try { fields = JSON.parse(options.body); } catch { return null; }
    if (path === '/api/task-progress' && fields.progressId) return null;
  } else if (options.body && (options.body._parts || options.body.entries)) {
    const parts = options.body._parts || [...options.body.entries()];
    if (path === '/api/task-progress' && parts.some(([key, value]) => key === 'progressId' && value)) return null;
    fields = parts.filter(([key]) => key !== 'mapImage').map(([key, value]) => [key, typeof value === 'object' && value !== null
      ? { uri: value.uri, name: value.name, type: value.type, size: value.size, lastModified: value.lastModified } : value]);
  } else return null;
  const fingerprint = path + ':' + JSON.stringify(stable(fields));
  const explicit = options.headers?.['Idempotency-Key'] || (!Array.isArray(fields) && fields.requestKey);
  if (!pending.has(fingerprint)) {
    if (pending.size >= 256) throw new Error('결과를 확인하지 못한 저장 요청이 많습니다. 기존 저장 결과를 먼저 확인해 주세요.');
    pending.set(fingerprint, explicit || newMutationKey());
  }
  return { fingerprint, key: explicit || pending.get(fingerprint) };
}
export function finishMutation(ticket, data) {
  if (ticket && data && typeof data === 'object' && pending.get(ticket.fingerprint) === ticket.key) pending.delete(ticket.fingerprint);
}
