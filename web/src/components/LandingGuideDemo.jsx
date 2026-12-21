import { IconLogo } from './Icons.jsx';
import '../styles/landingGuideDemo.css';

// Read-only examples follow LoginPage, ExcelRegistration, PhotoRegistration,
// GroupsPage and the map workspace. No authentication or business requests run here.
export default function LandingGuideDemo({ view, number }) {
  const target = (name) => name ? ' pgd-target' : '';
  const action = (label, active = false) => <span className={`pgd-action${target(active)}`}>{active && <i>{number}</i>}{label}</span>;
  const field = (label, value, active = false) => <div className={`pgd-field${target(active)}`}><small>{label}</small><span>{active && <i>{number}</i>}{value}</span></div>;
  const visits = ['중앙로 시설 점검', '중앙공원 안전 점검', '강변길 표지판 점검'];
  let body;
  if (view.startsWith('start-') && view !== 'start-dashboard') {
    const register = view === 'start-register';
    body = <div className="pgd-auth"><strong>{register ? '회원가입' : '로그인'}</strong>{field('아이디', 'pinwork_member')}{register && action('중복 확인', true)}{register && field('이름', '김현장')}{field('비밀번호', '••••••••')}{register && field('비밀번호 확인', '••••••••')}{action(register ? '회원가입' : '로그인')}<div className="pgd-inline"><span>비밀번호 찾기</span>{action('회원가입', !register)}</div><div className="pgd-divider">간편 로그인</div><div className="pgd-inline"><span className="pgd-provider">Google로 계속하기</span><span className="pgd-provider pgd-kakao">카카오로 계속하기</span></div></div>;
  } else if (view === 'start-dashboard') {
    body = <div className="pgd-workspace"><aside><b>내 개인 업무</b>{action('대시보드')}{action('지도', true)}{action('보고서')}<span>설정</span></aside><div><div className="pgd-stats">{[['전체 방문지', '3'], ['작업 중', '1'], ['작업 완료', '1']].map(([name, value]) => <div key={name}><small>{name}</small><b>{value}</b></div>)}</div><h4>업무 목록</h4>{visits.map((name, i) => <div className="pgd-row" key={name}><span>{name}</span><em>{['작업 전', '작업 중', '작업 완료'][i]}</em></div>)}</div></div>;
  } else if (view.startsWith('visit-excel')) {
    body = <div className="pgd-panel"><h4>엑셀 등록</h4><div className="pgd-inline">{action('엑셀 파일 선택', view.endsWith('file'))}<span>오늘의 방문지.xlsx</span></div>{view.endsWith('columns') && <div className="pgd-columns">{field('방문지명 열', '방문지명', true)}{field('도로명주소 열', '도로명주소')}{field('위도 / 경도', '위도 · 경도')}</div>}<div className={target(view.endsWith('selection'))}><div className="pgd-row pgd-table-head"><span>선택</span><span>방문지명</span><span>등록 상태</span></div>{visits.map((name, i) => <div className="pgd-row" key={name}><span className={i !== 1 ? 'pgd-check checked' : 'pgd-check'}>{i !== 1 ? '✓' : ''}</span><span>{name}</span><em>등록 가능</em></div>)}</div>{action('선택한 2곳 등록', view.endsWith('selection'))}</div>;
  } else if (view.startsWith('visit-photo')) {
    body = <div className="pgd-panel"><h4>사진으로 등록</h4>{action('사진 선택', view.endsWith('select'))}<div className="pgd-photo-upload"><span className="pgd-photo-scene"/><div>{field('방문지 이름', '중앙로 시설 점검', view.endsWith('confirm'))}<span className="pgd-location">✓ 촬영 위치 확인됨 · 확인·변경</span></div></div><div className="pgd-chips"><span>시설 점검</span><span>보수</span><span>기타</span></div>{action('방문지 1곳 등록', view.endsWith('confirm'))}</div>;
  } else if (view === 'visit-confirm') {
    body = <div className="pgd-panel"><h4>방문지 등록</h4>{field('방문지 이름', '중앙로 시설 점검')}{field('주소', '부산광역시 사하구 · 예제 주소')}{field('업무유형', '시설 점검')}{action('등록', true)}</div>;
  } else if (view === 'visit-search-result') {
    body = <div className="pgd-panel"><h4>주소 또는 방문지 검색</h4>{field('검색어', '중앙공원')}<div className="pgd-row"><div><b>중앙공원</b><small>부산광역시 · 예제 위치</small></div>{action('추가', true)}</div></div>;
  } else if (view === 'visit-search-open' || view.startsWith('route-')) {
    const route = view.startsWith('route-');
    body = <div className="pgd-map"><div className="pgd-map-roads" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div><div className="pgd-map-panel"><h4>{route ? '오늘의 방문지' : '방문지 추가'}</h4>{route ? <><div className="pgd-inline">{action('차량', view.endsWith('mode'))}{action('도보', view.endsWith('mode'))}</div>{visits.map((name, i) => <div className={`pgd-row${target(view.endsWith('start') && i === 0)}`} key={name}><span className="pgd-pin">{i + 1}</span><span>{name}</span></div>)}{action('경로최적화', view.endsWith('optimize'))}{action('길안내 시작', view.endsWith('start'))}</> : <>{action('주소 또는 장소 검색', true)}{action('사진 등록')}{action('엑셀 등록')}</>}</div></div>;
  } else if (view === 'record-open' || view === 'report-download' || view === 'report-format') {
    body = <div className="pgd-panel"><h4>보고서</h4><div className="pgd-report-card"><div><span className="pgd-badge">작업 완료</span><h4>중앙로 시설 점검</h4><small>작성자 김현장 · 내 개인 업무</small></div><div className="pgd-inline">{action('편집', view === 'record-open')}{action('다운로드', view === 'report-download')}</div></div>{view === 'report-format' && <div className="pgd-download-menu">{action('HWPX', true)}{action('HTML')}</div>}</div>;
  } else if (view.startsWith('record-')) {
    body = <div className="pgd-panel"><h4>보고서 편집</h4>{field('보고서 이름', '중앙로 시설 점검') }<div className={`pgd-stage-photos${target(view === 'record-edit')}`}>{['작업 전', '작업 중', '작업 후'].map((label, i) => <div key={label}><span className={`pgd-photo-scene pgd-scene-${i}`}/><strong>{label}</strong><small>{i === 2 ? '보수 완료 확인' : '현장 상태 확인'}</small></div>)}</div>{field('현장 메모', '시설물 점검과 보수를 완료했습니다.')}{action('저장', view === 'record-save')}</div>;
  } else if (view === 'group-create') {
    body = <div className="pgd-panel"><div className="pgd-row"><h4>그룹 목록</h4>{action('그룹 만들기', true)}</div><div className="pgd-row"><b>현장팀</b><span>멤버 3명</span></div><div className="pgd-row"><b>내 개인 업무</b><span>개인 업무공간</span></div></div>;
  } else if (view === 'group-invite-copy') {
    body = <div className="pgd-panel"><h4>팀원 초대</h4><p>초대 링크를 공유해 팀원을 초대하세요.</p>{field('초대 링크', 'pinwork.co.kr/join/…')}{action('링크 복사', true)}</div>;
  } else {
    body = <div className="pgd-panel"><div className="pgd-row"><h4>현장팀</h4>{action('그룹 관리', view === 'group-manage')}</div><div className="pgd-row"><h4>팀원 관리</h4>{action('팀원 초대', view === 'group-invite')}</div>{['김현장', '박담당', '이담당'].map((name, i) => <div className="pgd-row" key={name}><span>{name}</span><span>{i ? '팀원' : '그룹장'}</span></div>)}</div>;
  }
  return <div className="pgd" data-view={view} role="img" aria-label="실제 화면 코드를 바탕으로 구성한 사용 예시"><div className="pgd-bar"><span><IconLogo size={16}/>핀워크</span><small>사용 가이드 · 예제 화면</small></div>{body}</div>;
}
