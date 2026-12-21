import { useState } from 'react';
import topics from '../lib/landingGuideSteps.json';
import GuideScreen from './GuideScreen.jsx';

export default function LandingGuide({ page, onPage }) {
  const topic = topics[page];
  const [flowIndex, setFlowIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const flow = topic.flows[flowIndex], step = flow.steps[stepIndex];
  const move = index => setStepIndex(index);
  return <section className="pw-guide pw-container" id="usage-guide" aria-labelledby="pw-guide-heading">
    <h2 id="pw-guide-heading">사용 가이드</h2>
    <div className="pw-guide-tabs" role="tablist" aria-label="사용 가이드 항목" onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? (page + 1) % topics.length : event.key === 'ArrowLeft' ? (page + topics.length - 1) % topics.length : event.key === 'Home' ? 0 : event.key === 'End' ? topics.length - 1 : null;
      if (next === null) return;
      event.preventDefault(); onPage(next); requestAnimationFrame(() => document.getElementById(`pw-guide-tab-${next}`)?.focus());
    }}>{topics.map((item, index) => <button key={item.label} type="button" id={`pw-guide-tab-${index}`} role="tab" tabIndex={page === index ? 0 : -1} aria-selected={page === index} aria-controls="pw-guide-panel" onClick={() => onPage(index)}>{item.label}</button>)}</div>
    <div className="pw-step-guide" id="pw-guide-panel" role="tabpanel" aria-labelledby={`pw-guide-tab-${page}`}>
      <header className="pw-guide-heading"><h3>{topic.title}</h3></header>
      {topic.flows.length > 1 && <div className="pw-guide-flows" role="group" aria-label="진행 방법">{topic.flows.map((item, index) => <button type="button" key={item.id} aria-pressed={flowIndex === index} onClick={() => { setFlowIndex(index); setStepIndex(0); }}>{item.label}</button>)}</div>}
      <div className="pw-step-layout">
        <ol className="pw-guide-step-list" aria-label="안내 순서">{flow.steps.map((item, index) => <li key={item.view}><button type="button" aria-label={`단계 ${index + 1}: ${item.title}`} aria-current={stepIndex === index ? 'step' : undefined} onClick={() => move(index)}><span>{index + 1}</span>{item.title}</button></li>)}</ol>
        <div className="pw-guide-current">
          <div className="pw-guide-step-copy" aria-live="polite"><span>{stepIndex + 1} / {flow.steps.length}</span><h4>{step.title}</h4><p>{step.description}</p></div>
          <GuideScreen step={step}/>
          <div className="pw-guide-step-controls"><div><button type="button" disabled={stepIndex === 0} onClick={() => move(stepIndex - 1)}>이전</button><button type="button" disabled={stepIndex === flow.steps.length - 1} onClick={() => move(stepIndex + 1)}>다음 단계 <span aria-hidden="true">→</span></button></div></div>
        </div>
      </div>
    </div>
  </section>;
}
