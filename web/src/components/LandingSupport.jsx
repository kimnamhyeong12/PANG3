import { Link } from 'react-router-dom';
import { SUPPORT_FAQ } from '../../../frontend/constants/support.js';

const general = [
  { id: 'solo', question: '혼자서도 사용할 수 있나요?', answer: '개인 업무공간에서 혼자 사용할 수 있어요. 팀원과 함께 사용하려면 그룹을 만들고 초대 링크를 공유하세요.' },
  { id: 'platform', question: '앱과 웹은 어떻게 다른가요?', answer: '앱은 현장에서 방문지를 등록하고 길 안내를 받거나 사진과 메모를 기록할 때 사용해요. 웹에서는 업무 현황과 팀의 기록을 확인하고 보고서를 내려받을 수 있어요.' },
  { id: 'limit', question: '방문지는 몇 개까지 등록할 수 있나요?', answer: '하루 방문지는 최대 10곳까지 등록할 수 있어요. 직접 등록하거나 사진과 엑셀에서 가져오는 방문지도 같은 한도에 포함돼요.' },
  { id: 'format', question: '보고서는 어떤 파일로 받을 수 있나요?', answer: 'HWPX 파일로 내려받을 수 있어요. 웹에서는 브라우저로 열어볼 수 있는 HTML 통합보고서도 받을 수 있어요. 보고서 샘플에서 파일 형식을 직접 확인해 보세요.' },
];

export default function LandingSupport({ tab, onTab }) {
  const questions = tab === 'troubleshooting' ? SUPPORT_FAQ : general;
  return <section className="pw-support pw-container" id="customer-support" aria-labelledby="pw-support-heading">
    <h2 id="pw-support-heading">고객지원</h2>
    <div className="pw-support-body" id="faq"><div className="pw-support-tabs" role="tablist" aria-label="고객지원 항목" onKeyDown={event => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      const next = event.key === 'Home' ? 'general' : event.key === 'End' ? 'troubleshooting' : tab === 'general' ? 'troubleshooting' : 'general';
      event.preventDefault(); onTab(next); requestAnimationFrame(() => document.getElementById(`pw-support-tab-${next}`)?.focus());
    }}>{[['general', '자주 묻는 질문'], ['troubleshooting', '앱 문제 해결']].map(([id, label]) => <button key={id} type="button" role="tab" tabIndex={tab === id ? 0 : -1} id={`pw-support-tab-${id}`} aria-selected={tab === id} aria-controls="pw-support-panel" onClick={() => onTab(id)}>{label}</button>)}</div>
      <div className="pw-support-panel" id="pw-support-panel" role="tabpanel" aria-labelledby={`pw-support-tab-${tab}`}>{questions.map(item => <details key={item.id}><summary>{item.question}<span aria-hidden="true">+</span></summary><p>{item.answer}</p></details>)}</div>
      <div id="contact" className="pw-contact"><div><h3>문의하기</h3><p>로그인 후 문의를 남기고 답변을 확인할 수 있어요.</p></div><Link to="/support">고객센터 문의하기 <span aria-hidden="true">↗</span></Link></div>
    </div>
  </section>;
}
