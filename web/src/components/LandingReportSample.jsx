import { useEffect, useRef, useState } from 'react';
import { IconDownload } from './Icons.jsx';

export default function LandingReportSample() {
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = previous; };
  }, [open]);
  return <>
    <section className="pw-sample pw-container" id="report-sample" aria-labelledby="pw-sample-heading">
      <div className="pw-sample-copy"><span className="pw-section-label">결과물 미리보기</span><h2 id="pw-sample-heading">보고서 샘플</h2><p>예제 데이터로 생성한 통합보고서입니다.</p>
        <button className="pw-button" onClick={() => setOpen(true)}>샘플 크게 보기 <span aria-hidden="true">↗</span></button>
        <a href="/samples/pinwork-report.hwpx" download="핀워크_보고서_샘플.hwpx" className="pw-sample-download"><IconDownload size={16} /> HWPX 샘플 다운로드</a>
      </div>
      <button className="pw-sample-thumbnail" onClick={() => setOpen(true)} aria-label="보고서 샘플 크게 보기"><img src="/samples/report-preview.png" alt="핀워크에서 생성한 시설물 점검 보고서 샘플" width="920" height="873" loading="lazy" /></button>
    </section>
    <dialog ref={dialog} className="pw-sample-dialog" aria-labelledby="pw-dialog-heading" onCancel={() => setOpen(false)} onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setOpen(false); } }}>
      <header><div><h2 id="pw-dialog-heading">보고서 샘플</h2><p>예제 데이터 · 실제 보고서 생성 결과</p></div><button type="button" aria-label="보고서 샘플 닫기" onClick={() => setOpen(false)}>×</button></header>
      {open && <iframe src="/samples/pinwork-report.html" title="핀워크 보고서 샘플" sandbox="allow-scripts" />}
      <footer><a href="/samples/pinwork-report.hwpx" download="핀워크_보고서_샘플.hwpx"><IconDownload size={16} /> HWPX 받기</a><a href="/samples/pinwork-report.html" download="핀워크_보고서_샘플.html"><IconDownload size={16} /> HTML 받기</a></footer>
    </dialog>
  </>;
}
