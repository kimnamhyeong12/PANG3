import { guideMarkup, guideSlides, guideStyles } from './artwork';

// The native shell owns safe areas, persistence and dismissal. This document
// only animates local illustrations and sends page/finish events to the shell.
export function createGuideDocument(reducedMotion = false) {
  return `<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<style>
${guideStyles}
html{color-scheme:light}html,body{margin:0;background:#fff}body{overscroll-behavior:none}
#pw-first-look .pw-phone{max-width:none;min-height:100vh;border:0;border-radius:0;box-shadow:none;overflow:visible}
#pw-first-look .pw-onboarding{min-height:100vh;display:flex;flex-direction:column;padding:8px 24px 16px;max-width:480px;margin:auto}
#pw-first-look .pw-header{flex-shrink:0}
#pw-first-look .pw-swipe{flex:1;display:flex;flex-direction:column;justify-content:center}
#pw-first-look .pw-art{width:100%;max-width:360px;height:clamp(228px,38vh,295px);aspect-ratio:auto;margin:12px auto 0;flex-shrink:0}
#pw-first-look .pw-copy{min-height:0;padding-top:22px;padding-bottom:12px}
#pw-first-look .pw-footer{flex-shrink:0;padding-top:0}
#pw-first-look .pw-dots{margin-bottom:4px}
#pw-first-look .pw-dots button{width:44px;height:44px}
#pw-first-look .pw-footnote{margin-top:12px}
#pw-first-look .pw-title{font-size:25px}
#pw-first-look .pw-demo-opt{min-height:44px}
@media(max-width:380px){#pw-first-look .pw-onboarding{padding-left:20px;padding-right:20px}#pw-first-look .pw-title{font-size:24px}#pw-first-look .pw-copy{padding-top:18px;min-height:0}#pw-first-look .pw-art{height:clamp(228px,36vh,270px)}}
@media(max-height:640px){#pw-first-look .pw-art{height:228px;margin-top:4px}#pw-first-look .pw-copy{padding-top:12px}#pw-first-look .pw-footnote{display:none}}
@media(max-height:640px) and (min-width:381px){#pw-first-look .pw-art{height:260px}}
${reducedMotion ? '#pw-first-look *,#pw-first-look *::before,#pw-first-look *::after{animation:none!important;transition:none!important}#pw-first-look .pw-tap-halo{display:none}' : ''}
</style></head><body><div id="pw-first-look"><main class="pw-phone">${guideMarkup}</main></div>
<script>
(() => {
  const root = document.getElementById('pw-first-look');
  const slides = ${JSON.stringify(guideSlides)};
  const panels = [...root.querySelectorAll('[data-scene]')];
  const dots = [...root.querySelectorAll('.pw-dots button')];
  let page = 0, timer = null, finished = false, touch = null;
  const reduced = ${JSON.stringify(reducedMotion)} || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function send(type, detail = {}) {
    window.ReactNativeWebView?.postMessage(JSON.stringify({channel:'pinwork-onboarding-v1',type,...detail}));
  }
  function animate() {
    clearTimeout(timer);
    const scene = panels[page];scene.classList.remove('is-playing');void scene.offsetWidth;scene.classList.add('is-playing');
    if (page === 2) {
      const numbers = [...scene.querySelectorAll('.pw-order-dot')];
      numbers.forEach((node,index) => node.textContent = String(reduced ? index+1 : [2,4,1,3][index]));
      if (!reduced) timer = setTimeout(() => numbers.forEach((node,index) => node.textContent = String(index+1)),1200);
    }
  }
  function go(next) {
    if (finished) return;
    page = Math.max(0,Math.min(4,next));clearTimeout(timer);
    panels.forEach((panel,index) => {panel.hidden = index !== page;panel.classList.remove('is-playing');});
    dots.forEach((dot,index) => {if(index===page)dot.setAttribute('aria-current','step');else dot.removeAttribute('aria-current');});
    const slide = slides[page];
    root.querySelector('.pw-title').innerHTML = slide.title;
    root.querySelector('.pw-description').innerHTML = slide.description;
    root.querySelector('.pw-kicker').textContent = slide.kicker;
    root.querySelector('.pw-art').setAttribute('aria-label',slide.art);
    root.querySelector('.pw-next span').textContent = page===4?'시작하기':'다음';
    root.querySelector('.pw-back').disabled = page===0;
    animate();window.scrollTo(0,0);send('page',{page});
  }
  function finish(reason) {if(finished)return;finished=true;clearTimeout(timer);send('finish',{reason});}
  window.pinworkGuideBack = () => page>0?go(page-1):finish('back');
  dots.forEach((dot,index) => dot.addEventListener('click',()=>go(index)));
  root.querySelector('.pw-next').addEventListener('click',()=>page===4?finish('complete'):go(page+1));
  root.querySelector('.pw-back').addEventListener('click',()=>go(page-1));
  root.querySelector('.pw-skip').addEventListener('click',()=>finish('skip'));
  root.querySelector('.pw-demo-opt').addEventListener('click',animate);
  const swipe = root.querySelector('.pw-swipe');
  swipe.addEventListener('pointerdown',event=>{if(event.target.closest('button'))return;touch={x:event.clientX,y:event.clientY};});
  swipe.addEventListener('pointerup',event=>{if(!touch)return;const dx=event.clientX-touch.x,dy=event.clientY-touch.y;touch=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3)go(page+(dx<0?1:-1));});
  swipe.addEventListener('pointercancel',()=>{touch=null;});
  root.addEventListener('keydown',event=>{if(event.ctrlKey||event.altKey||event.metaKey)return;if(event.key==='ArrowRight'){go(page+1);event.preventDefault();}if(event.key==='ArrowLeft'){go(page-1);event.preventDefault();}});
  go(0);send('ready');
})();
</script></body></html>`;
}
