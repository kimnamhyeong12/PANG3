export function dashboardTasksPath(userId, groupId) {
  if (!Number.isSafeInteger(Number(userId)) || Number(userId) <= 0 || !Number.isSafeInteger(Number(groupId)) || Number(groupId) <= 0) return null;
  return `/api/locations/group/${encodeURIComponent(groupId)}?userId=${encodeURIComponent(userId)}`;
}
