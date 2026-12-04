import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconChevronDown, IconLogo } from './Icons.jsx';

const groups = [
  { id: 'service', label: '서비스 소개', href: '#features', items: [
    { label: '방문지 관리', href: '#feature-register' }, { label: '경로최적화·길 안내', href: '#feature-route' },
    { label: '현장 기록', href: '#feature-record' }, { label: '보고서 관리', href: '#feature-report' },
    { label: '그룹·업무 이관', href: '#usage-guide', guide: 4 },
  ] },
  { id: 'guide', label: '사용 가이드', href: '#usage-guide', items: [
    { label: '처음 시작하기', href: '#usage-guide', guide: 0 }, { label: '방문지 등록·사진·엑셀 가져오기', href: '#usage-guide', guide: 1 },
    { label: '경로최적화와 길 안내', href: '#usage-guide', guide: 2 }, { label: '작업 사진과 메모', href: '#usage-guide', guide: 3 },
    { label: '그룹 초대와 보고서 만들기', href: '#usage-guide', guide: 4 },
  ] },
  { id: 'report', label: '보고서 샘플', href: '#report-sample', items: [
    { label: '보고서 미리보기', href: '#report-sample' },
    { label: 'HWPX 샘플 받기', href: '/samples/pinwork-report.hwpx', download: '핀워크_보고서_샘플.hwpx' },
    { label: 'HTML 샘플 받기', href: '/samples/pinwork-report.html', download: '핀워크_보고서_샘플.html' },
  ] },
  { id: 'support', label: '고객지원', href: '#customer-support', items: [
    { label: '자주 묻는 질문', href: '#faq', support: 'general' },
    { label: '앱 문제 해결', href: '#faq', support: 'troubleshooting' },
    { label: '문의하기', href: '#contact' },
  ] },
];

export default function LandingNavigation() {
  const [open, setOpen] = useState(null);
  const [mobile, setMobile] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    const outside = event => { if (!root.current.contains(event.target)) { setOpen(null); setMobile(false); } };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  const close = () => { setOpen(null); setMobile(false); };
  return <header className="pw-nav" ref={root} onKeyDown={event => {
    if (event.key === 'Escape' && (open || mobile)) {
      event.preventDefault();
      if (mobile) root.current.querySelector('.pw-mobile-toggle')?.focus();
      else if (open) root.current.querySelector(`#pw-menu-toggle-${open}`)?.focus();
      setOpen(null); setMobile(false);
    }
  }}><div className="pw-container pw-nav-inner">
    <Link to="/" className="pw-wordmark" aria-label="핀워크 홈"><span className="pw-logo-mark"><IconLogo size={23} /></span>핀워크<span className="pw-wordmark-dot">.</span></Link>
    <nav id="pw-main-navigation" aria-label="메인 메뉴" className={mobile ? 'pw-navigation is-mobile-open' : 'pw-navigation'}>
      {groups.map(group => <div className="pw-navigation-group" key={group.id} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}>
        <div className="pw-navigation-trigger"><a href={group.href} onClick={close}>{group.label}</a><button id={`pw-menu-toggle-${group.id}`} type="button" aria-label={`${group.label} 하위 메뉴`} aria-expanded={open === group.id} aria-controls={`pw-menu-${group.id}`} onClick={() => setOpen(value => value === group.id ? null : group.id)}><IconChevronDown size={13} /></button></div>
        <div className="pw-navigation-dropdown" id={`pw-menu-${group.id}`} hidden={open !== group.id}>
          {group.items.map(item => <a key={item.label} href={item.href} download={item.download} data-guide={item.guide} data-support={item.support} onClick={close}>{item.label}</a>)}
        </div>
      </div>)}
    </nav>
    <div className="pw-nav-actions"><Link to="/login" className="pw-button pw-button-small">로그인 / 회원가입 <span aria-hidden="true">↗</span></Link><button className="pw-mobile-toggle" type="button" aria-label={mobile ? '메인 메뉴 닫기' : '메인 메뉴 열기'} aria-expanded={mobile} aria-controls="pw-main-navigation" onClick={() => { setMobile(value => !value); setOpen(null); }}><span aria-hidden="true">{mobile ? '×' : '☰'}</span></button></div>
  </div></header>;
}
