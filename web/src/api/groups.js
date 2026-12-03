import { api } from './client.js';

// GroupController GET /api/groups/{groupId}/members?userId=
// → [{ groupMemberId, userId, loginId, name, workSido, workSigungu, role, joinedAt }]
export function fetchGroupMembers(groupId, userId) {
  return api.get(`/api/groups/${groupId}/members`, { userId });
}

// PATCH /api/groups/{groupId}/region { leaderUserId, regionSido, regionSigungu, regionAdmCode }
// 기존 클라이언트용 활동지역 변경. 서버가 그룹장 권한을 검사한다.
export function updateGroupRegion(groupId, { leaderUserId, regionSido, regionSigungu, regionAdmCode }) {
  return api.patch(`/api/groups/${groupId}/region`, { leaderUserId, regionSido, regionSigungu, regionAdmCode });
}
