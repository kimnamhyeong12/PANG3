import { useEffect, useRef, useState } from 'react';
import { IconDownload, IconReport, IconMap, IconDashboard } from './Icons.jsx';
import '../styles/landingArtwork.css';

const CameraIcon = ({ size }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 6l2-3h4l2 3h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" /><circle cx="12" cy="13" r="4" /></svg>;

function RegisterArtwork() {
  return <div className="lfa-register">
    <div className="lfa-import-methods">{[[IconMap, '지도'], [IconDashboard, '엑셀'], [CameraIcon, '사진']].map(([Icon, label], i) => <div className={`lfa-import-method lfa-import-method-${i}`} key={label}><Icon size={17} /><span>{label}</span></div>)}</div>
    <div className="lfa-import-connector" aria-hidden="true"><span /><span /><span /></div>
    <div className="lfa-visit-list"><div><b>오늘의 방문지</b><span>3개</span></div>{['중앙로 시설 점검', '해안로 정기 점검', '공원 안전 점검'].map((name, i) => <div className={`lfa-import-row lfa-import-row-${i}`} key={name}><span>{i + 1}</span><b>{name}</b><span>✓</span></div>)}</div>
  </div>;
}

function RouteArtwork() {
  return <div className="lfa-map">
    <svg viewBox="0 0 320 210" aria-hidden="true">
      <rect width="320" height="210" fill="#eaf0ec" />
      <rect x="61" y="115" width="37" height="69" rx="9" fill="#d2e2d4" />
      <rect x="143" y="65" width="68" height="59" rx="9" fill="#e0e6e5" />
      <rect x="258" y="65" width="45" height="73" rx="9" fill="#d2e2d4" />
      <path d="M40 0V210M120 0V210M235 0V210M0 45H320M0 95H320M0 160H320" fill="none" stroke="#fff" strokeWidth="13" />
      <path d="M40 165V95H120V45H235V160H280" className="lfa-route-track" />
      <path d="M40 165V95H120V45H235V160H280" className="lfa-route-draw" pathLength="1" />
      <circle cx="40" cy="165" r="10" fill="#fff" /><circle cx="40" cy="165" r="5" fill="#2764e7" />
      {[[120, 95], [235, 45], [280, 160]].map(([x, y], i) => <g key={i} className={`lfa-stop lfa-stop-${i + 1}`} style={{ transformOrigin: `${x}px ${y}px` }}><circle cx={x} cy={y} r="14" fill="#fff" /><circle cx={x} cy={y} r="11" fill="#2764e7" /><text x={x} y={y + 4} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700">{i + 1}</text></g>)}
      <text x="40" y="190" textAnchor="middle" fill="#60758c" fontSize="10">출발</text>
    </svg>
    <div className="lfa-map-result"><span>✓</span> 추천 경로 · 방문지는 직접 선택</div>
  </div>;
}

function RecordArtwork() {
  return <div className="lfa-record">
    <div className="lfa-photo-row">{['전', '중', '후'].map((stage, i) => <div className={`lfa-shot lfa-shot-${i}`} key={stage}>
      <div className="lfa-site"><span className="lfa-site-sky" /><span className="lfa-site-building" /><span className="lfa-site-ground" /><span className="lfa-site-rail" />
        {i === 2 && <svg viewBox="0 0 90 90" aria-hidden="true"><path d="M19 56C15 35 66 30 72 49S27 78 19 56" pathLength="1" /></svg>}
      </div><span>작업 {stage}</span>
    </div>)}</div>
    <div className="lfa-memo"><span>작업 메모</span><div><span>시설물 보수와 현장 정리를 완료했습니다.</span></div></div>
    <span className="lfa-saved">✓ 기록 저장</span>
  </div>;
}

function ReportArtwork() {
  return <div className="lfa-report">
    <div className="lfa-source-list"><span>현장 기록</span>{['중앙로 시설 점검', '해안로 정기 점검', '공원 안전 점검'].map((name, i) => <div key={name} className={`lfa-source lfa-source-${i}`}><span>✓</span>{name}</div>)}</div>
    <span className="lfa-merge-arrow" aria-hidden="true">→</span>
    <div className="lfa-document"><IconReport size={24} /><b>통합보고서</b><div className="lfa-document-photos"><i /><i /><i /></div><span className="lfa-document-line" /><span className="lfa-document-line" /><div className="lfa-document-download"><IconDownload size={13} /> 다운로드</div></div>
  </div>;
}

const labels = {
  register: '지도·엑셀·사진에서 가져온 세 곳이 오늘의 방문지 목록에 추가되는 예시',
  route: '출발점에서 1번·2번·3번 방문지까지 도로를 따라 경로가 이어지는 예시',
  record: '작업 전·중·후 사진에 표시를 하고 작업 메모를 저장하는 예시',
  report: '세 곳의 현장 기록을 통합보고서로 모아 내려받는 예시',
};

export default function LandingFeatureArtwork({ type }) {
  const root = useRef(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setPlaying(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setPlaying(true); observer.disconnect(); }
    }, { threshold: 0.35 });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return <div className="lfa" ref={root}>
    <div className={`lfa-scene ${playing ? 'lfa-playing' : ''}`} role="img" aria-label={labels[type]}>
      {type === 'register' ? <RegisterArtwork /> : type === 'route' ? <RouteArtwork /> : type === 'record' ? <RecordArtwork /> : <ReportArtwork />}
    </div>
  </div>;
}
