// Translate only supported provider lookups to the authenticated server relay.
export function kakaoLocalRequest(url, options, baseUrl) {
  const source = new URL(String(url));
  if (source.hostname !== 'dapi.kakao.com') return { url, options };
  if (source.protocol !== 'https:' || source.port || !/^\/v2\/local\/(search\/(address|keyword)|geo\/coord2(address|regioncode))\.json$/.test(source.pathname)) {
    throw new Error('지원하지 않는 지도 검색 요청입니다.');
  }
  const headers = Object.fromEntries(Object.entries(options.headers || {}).filter(([name]) => name.toLowerCase() !== 'authorization'));
  return { url: `${baseUrl}/api/maps/local/${source.pathname.slice('/v2/local/'.length)}${source.search}`, options: { ...options, headers } };
}
