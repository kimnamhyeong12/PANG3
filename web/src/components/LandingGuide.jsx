import { useEffect, useRef, useState } from 'react';
import topics from '../lib/landingGuideSteps.json';

function Screenshot({ step, number }) {
  const { hotspot } = step;
  return <span className="pw-guide-shot" style={{ aspectRatio: `${step.imageWidth} / ${step.imageHeight}`, '--guide-ratio': step.imageWidth / step.imageHeight }}>
    <img src={step.image} width={step.imageWidth} height={step.imageHeight} alt={`${step.title} — 실제 웹 화면`} />
    <span className="pw-guide-hotspot" aria-hidden="true" style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%`, width: `${hotspot.width}%`, height: `${hotspot.height}%` }}><span>{number}</span></span>
  </span>;
}

export default function LandingGuide({ page, onPage }) {
  const topic = topics[page];
  const [flowIndex, setFlowIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef(null), pan = useRef(null);
  const flow = topic.flows[flowIndex], step = flow.steps[stepIndex];
  useEffect(() => {
    if (!zoom) return;
    dialog.current.showModal();
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const animation = requestAnimationFrame(() => {
      const { hotspot } = step;
      pan.current?.scrollTo({ left: Math.max(0, (hotspot.x + hotspot.width / 2) / 100 * step.imageWidth - pan.current.clientWidth / 2), top: Math.max(0, (hotspot.y + hotspot.height / 2) / 100 * step.imageHeight - pan.current.clientHeight / 2) });
    });
    return () => { cancelAnimationFrame(animation); document.documentElement.style.overflow = previous; };
  }, [zoom, step]);
  const closeZoom = () => { dialog.current.close(); setZoom(false); };
  const move = index => { setStepIndex(index); if (zoom) closeZoom(); };
  return <section className="pw-guide pw-container" id="usage-guide" aria-labelledby="pw-guide-heading">
    <h2 id="pw-guide-heading">사용 가이드</h2>
    <div className="pw-guide-tabs" role="tablist" aria-label="사용 가이드 항목" onKeyDown={event => {
      const next = event.key === 'ArrowRight' ? (page + 1) % topics.length : event.key === 'ArrowLeft' ? (page + topics.length - 1) % topics.length : event.key === 'Home' ? 0 : event.key === 'End' ? topics.length - 1 : null;
      if (next === null) return;
      event.preventDefault(); onPage(next); requestAnimationFrame(() => document.getElementById(`pw-guide-tab-${next}`)?.focus());
    }}>{topics.map((item, index) => <button key={item.label} type="button" id={`pw-guide-tab-${index}`} role="tab" tabIndex={page === index ? 0 : -1} aria-selected={page === index} aria-controls="pw-guide-panel" onClick={() => onPage(index)}>{item.label}</button>)}</div>
    <div className="pw-step-guide" id="pw-guide-panel" role="tabpanel" aria-labelledby={`pw-guide-tab-${page}`}>
      <header className="pw-guide-heading"><h3>{topic.title}</h3><span>웹 화면 기준</span></header>
      {topic.flows.length > 1 && <div className="pw-guide-flows" role="group" aria-label="진행 방법">{topic.flows.map((item, index) => <button type="button" key={item.id} aria-pressed={flowIndex === index} onClick={() => { setFlowIndex(index); setStepIndex(0); }}>{item.label}</button>)}</div>}
      <div className="pw-step-layout">
        <ol className="pw-guide-step-list" aria-label="안내 순서">{flow.steps.map((item, index) => <li key={item.image}><button type="button" aria-label={`단계 ${index + 1}: ${item.title}`} aria-current={stepIndex === index ? 'step' : undefined} onClick={() => move(index)}><span>{index + 1}</span>{item.title}</button></li>)}</ol>
        <div className="pw-guide-current">
          <div className="pw-guide-step-copy" aria-live="polite"><span>{stepIndex + 1} / {flow.steps.length}</span><h4>{step.title}</h4><p>{step.description}</p></div>
          <button className="pw-guide-image-button" type="button" onClick={() => setZoom(true)} aria-label="현재 단계 화면 크게 보기"><Screenshot step={step} number={stepIndex + 1} /></button>
          <div className="pw-guide-step-controls"><span>표시된 번호가 누를 위치예요.</span><div><button type="button" disabled={stepIndex === 0} onClick={() => move(stepIndex - 1)}>이전</button><button type="button" disabled={stepIndex === flow.steps.length - 1} onClick={() => move(stepIndex + 1)}>다음 단계 <span aria-hidden="true">→</span></button></div></div>
        </div>
      </div>
    </div>
    <dialog ref={dialog} className="pw-guide-zoom" aria-labelledby="pw-guide-zoom-title" onCancel={() => setZoom(false)} onClose={() => setZoom(false)}>
      <header><div><h3 id="pw-guide-zoom-title">{step.title}</h3><p>{step.description}</p></div><button type="button" aria-label="가이드 확대 화면 닫기" onClick={closeZoom}>×</button></header>
      <div className="pw-guide-zoom-pan" ref={pan}><div className="pw-guide-zoom-canvas" style={{ width: step.imageWidth }}><Screenshot step={step} number={stepIndex + 1} /></div></div>
    </dialog>
  </section>;
}
