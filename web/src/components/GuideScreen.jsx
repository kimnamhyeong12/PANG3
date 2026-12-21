import { useEffect, useRef, useState } from 'react';

export default function GuideScreen({ step }) {
  const observer = useRef(null);
  const [height, setHeight] = useState(step.height);
  useEffect(() => () => observer.current?.disconnect(), []);
  function loaded(event) {
    observer.current?.disconnect();
    const document = event.currentTarget.contentDocument;
    if (!document?.body) return;
    const resize = () => setHeight(Math.ceil(document.body.scrollHeight));
    observer.current = new ResizeObserver(resize);
    observer.current.observe(document.body);
    resize();
  }
  return <div className="pw-guide-frame-wrap" style={{ maxWidth: step.width }}><iframe
    key={step.document} className="pw-guide-frame" title={step.title} src={step.document}
    sandbox="allow-same-origin" tabIndex={-1} onLoad={loaded} style={{ height }}/></div>;
}
