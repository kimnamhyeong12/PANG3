import { Link } from 'react-router-dom';
import { SUPPORT_FAQ } from '../../../frontend/constants/support.js';

const general = [
  { id: 'solo', question: '혼자서도 사용할 수 있나요?', answer: '개인 업무공간에서 혼자 사용할 수 있어요. 팀원과 함께 사용하려면 그룹을 만들고 초대 링크를 공유하세요.' },
  { id: 'platform', question: '앱과 웹은 어떻게 다른가요?', answer: '앱에서는 방문지를 등록하고 길 안내를 받으며 현장 보고서를 바로 작성할 수 있어요. 웹에서도 같은 계정으로 업무 현황과 보고서를 확인하고 내려받을 수 있어요.' },
  { id: 'limit', question: '무료로 이용할 수 있나요?', answer: '현재 핀워크는 구독 없이 무료로 이용할 수 있어요. 방문지는 하루 최대 10곳을 등록할 수 있어요. 지도·검색·길 안내는 전체 이용량 한도에 도달하면 잠시 제한되며, 다시 이용할 수 있는 시간을 안내해요.' },
  { id: 'format', question: '보고서는 어떤 파일로 받을 수 있나요?', answer: 'HWPX 파일로 내려받을 수 있어요. 웹에서는 브라우저로 열어볼 수 있는 HTML 통합보고서도 받을 수 있어요. 보고서 샘플에서 파일 형식을 직접 확인해 보세요.' },
];

export default function LandingSupport({ tab, onTab }) {
  const questions = tab === 'troubleshooting' ? SUPPORT_FAQ : general;
  return <section className="pw-support pw-container" id="customer-support" aria-labelledby="pw-support-heading">
    <h2 id="pw-support-heading">이용 도움말</h2>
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
