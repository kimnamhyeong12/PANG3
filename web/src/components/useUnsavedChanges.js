import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

export default function useUnsavedChanges(dirty, busy = false) {
  const bypass = useRef(false);
  const blocker = useBlocker(() => !bypass.current && (dirty || busy));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const message = busy ? '저장 중입니다. 이동하면 저장 결과를 확인하지 못할 수 있어요. 이동할까요?'
      : '저장하지 않은 변경이 있어요. 저장하지 않고 이동할까요?';
    if (window.confirm(message)) blocker.proceed();
    else blocker.reset();
  }, [blocker, busy]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = event => { if (!bypass.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  return () => { bypass.current = true; };
}
