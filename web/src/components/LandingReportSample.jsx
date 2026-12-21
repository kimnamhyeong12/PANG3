import { IconDownload } from './Icons.jsx';
import preview from '../lib/reportSamplePreview.json';

export default function LandingReportSample() {
  return <section className="pw-sample pw-sample-inline pw-container" id="report-sample" aria-labelledby="pw-sample-heading">
    <header className="pw-sample-intro"><div><span className="pw-section-label">HWPX 원본 미리보기</span><h2 id="pw-sample-heading">현장에서 작성한 보고서,<br/>이렇게 받아보세요.</h2><p>위치도와 작업 전·중·후 사진을 담은 보고서 예시입니다.</p></div><a href="/samples/pinwork-report.hwpx" download="핀워크_보고서_샘플.hwpx" className="pw-button"><IconDownload size={17}/> HWPX 샘플 다운로드</a></header>
    <div className="pw-hwpx-pages" aria-label="HWPX 보고서 샘플 미리보기">{preview.pages.map((page, index) => <figure key={page.src}><img src={page.src} width={page.width} height={page.height} alt={`HWPX 보고서 샘플 ${index + 1}쪽 · 위치도와 작업 사진, 작성 내용`} loading="lazy"/><figcaption>{index + 1} / {preview.pages.length}쪽</figcaption></figure>)}</div>
  </section>;
}
