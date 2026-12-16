import { useState } from 'react';

const stops = [
  { name: '중앙로 가로등 점검', status: '작업 완료', x: 160, y: 352 },
  { name: '중앙공원 시설 점검', status: '작업 중', x: 305, y: 192 },
  { name: '강변길 표지판 점검', status: '작업 전', x: 509, y: 203 },
];

export default function LandingRoute() {
  const [selected, select] = useState(1);
  return <div className="pw-route" role="group" aria-label="방문 경로 예시">
    <div className="pw-route-map" />
    {stops.map(({ x, y, name }, index) => (
      <button key={name} type="button" className="pw-route-pin"
        style={{ left: x / 640 * 100 + '%', top: y / 500 * 100 + '%' }}
        aria-label={`${index + 1}번 방문지 ${name}`} aria-pressed={selected === index}
        onClick={() => select(index)}>
        <span>{index + 1}</span>
      </button>
    ))}
    <div className="pw-route-summary">
      <div aria-live="polite">
        <small>오늘의 방문지 · {selected + 1} / 3</small>
        <strong>{stops[selected].name}</strong>
      </div>
      <span data-stop={selected}>{stops[selected].status}</span>
    </div>
  </div>;
}
