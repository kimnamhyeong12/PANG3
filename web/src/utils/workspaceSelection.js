const storageKey = (userId) => `pang3.groupId.${userId}`;

export function readWorkspace(storage, userId) {
  try { return storage.getItem(storageKey(userId)); } catch { return null; }
}

export function saveWorkspace(storage, userId, groupId) {
  if (userId == null) return;
  try {
    if (groupId == null) storage.removeItem(storageKey(userId));
    else storage.setItem(storageKey(userId), String(groupId));
  } catch { /* Selection still works when browser storage is unavailable. */ }
}

export function chooseWorkspace(groups, savedId) {
  return groups.find(group => savedId != null && String(group.groupId) === String(savedId))?.groupId
    ?? groups.find(group => group.personal)?.groupId
    ?? groups[0]?.groupId
    ?? null;
}
