import { groupInviteToken } from './groupInviteLinks';

const KEY = 'pinwork:pendingGroupInvite';
const valid = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

// Serialize storage writes so closing an older dialog cannot erase a newer link.
export function pendingGroupInvite({ storage, onChange, readInstallToken, acknowledgeInstallToken }) {
  let current = null, revision = 0, disposed = false, writes = Promise.resolve();
  const persist = token => {
    const next = writes.catch(() => {}).then(() => token ? storage.setItem(KEY, token) : storage.removeItem(KEY));
    writes = next;
    return next;
  };
  const apply = token => {
    current = token;
    revision++;
    if (!disposed) onChange(token);
    return persist(token);
  };
  return {
    receive(url) {
      const token = groupInviteToken(url);
      if (!disposed && token) apply(token).catch(() => {});
    },
    async restore(initialUrl) {
      const start = revision;
      const url = await initialUrl.catch(() => null);
      if (disposed || revision !== start) return;
      const initialToken = groupInviteToken(url);
      if (initialToken) { await apply(initialToken); return; }
      const saved = await storage.getItem(KEY);
      if (disposed || revision !== start) return;
      if (valid(saved)) { await apply(saved); return; }
      const installed = await readInstallToken?.();
      if (disposed || revision !== start || !valid(installed)) return;
      await apply(installed);
      await acknowledgeInstallToken?.();
    },
    async clear(expected) {
      if (disposed || current !== expected) return false;
      await apply(null);
      // Suppress any older Play referrer after an explicit join/dismissal.
      await acknowledgeInstallToken?.();
      return true;
    },
    dispose() { disposed = true; },
  };
}
