// node audit-v3.mjs --raw --script scripts/audit/fd-story.mjs --mobile --size 390x844 --slug v3-full12
// Use --capture dinner (or gallery, embrace, waltz, finale) for a single reference frame.
import { until } from './fd-common.mjs';

export default async function ({ev,wait,tap,arg,shot,cdp,W,H}) {
  const errors = [], stages = [], gallery = new Set();
  const check = (ok, msg) => { if (!ok) errors.push(msg); };
  const capture = async id => { if (arg('capture') === id) await shot(id); };
  const next = async () => { await wait(375); await tap('#btn-tour-next'); };
  const state = () => ev('return [A.Tour.idx,A.Tour.stage]');
  await tap('#btn-enter-tour');
  await tap('#ic-skip');
  await until(ev, wait, 'A.Tour.on');
  const steps = await ev('return A.Tour.steps');
  const highlights = steps.filter(s => s.stage === 'exhibit');
  check(highlights.length<=3, 'too many highlights');
  await wait(550);
  if (highlights.length && await ev("return !document.querySelector('#i-back').hidden")) {
    const title = () => ev("return document.querySelector('#i-title').textContent");
    const initial = await title();
    await tap('#i-back');
    await wait(180);
    for (let i=0; i<16; i++) {
      const item = await ev("return document.querySelector('#i-cat').textContent");
      if (gallery.has(item)) break;
      gallery.add(item);
      await tap('#i-next');
      await wait(100);
    }
    await tap('#i-back');
    check(await title() === initial, 'gallery lost story position');
  }
  if (arg('slug','v3-full12')==='v3-full12') check(highlights.length===3 && gallery.size===15,'full story missing items');
  await capture('gallery');
  await tap('#btn-tour-pause');
  check(await ev('return A.Tour.paused'), 'pause');
  await tap('#btn-tour-pause');
  check(await ev('return !A.Tour.paused'), 'resume');
  let samples=0, overlaps=0;
  for (let i=0; i<steps.length; i++) {
    const [idx,stage] = await state();
    stages.push(stage);
    check(idx===i,'missed step '+i);
    if (stage==='dinner') {
      await wait(510);
      await capture('dinner');
      const result = await ev(`
        const start=performance.now();
        let samples=0, overlaps=0;
        function box(sel){
          const e=document.querySelector(sel);
          if(!e||!e.offsetWidth||+getComputedStyle(e).opacity<.15)return null;
          return e.getBoundingClientRect();
        }
        const collide=(a,b)=>a&&b&&Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
        while(performance.now()-start<4000) {
          const title=box('#story-card');
          if(title)samples++;
          if(collide(title,box('#toast .toast-item'))||collide(title,box('#dn-card'))||
             collide(box('#dn-bar button'),box('#tour-hud')))overlaps++;
          await new Promise(r=>setTimeout(r,100));
        }
        return {samples,overlaps};`);
      ({samples, overlaps} = result);
      check(samples>0 && !overlaps,'dinner overlays');
    } else if (stage==='letter') {
      await wait(420);
      if(await ev("return !!document.querySelector('#letter-reveal').offsetWidth")) await tap('#letter-reveal');
      for(let j=0;j<8;j++){
        if(await ev("return document.querySelector('#l-close').getBoundingClientRect().bottom<innerHeight-10"))break;
        await cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x:W/2,y:H*.55,deltaX:0,deltaY:H*.6});
        await wait(300);
      }
      await tap('#l-close');
      continue;
    } else if (stage==='finale') {
      await wait(1600);
      await capture('finale');
      await ev('window.__orig=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.__card=this.href}');
      try {
        await tap('#ending-save');
        await until(ev,wait,'window.__card',5000);
        check(await ev(`const img=new Image(); img.src=window.__card; await img.decode();
          return img.src.startsWith('data:image/png;') && img.width===1080 && img.height===1920`),'story card');
      } finally {
        await ev('HTMLAnchorElement.prototype.click=window.__orig;delete window.__orig;delete window.__card');
      }
      await tap('#ending-free');
      check(await ev('return !A.Tour.on'),'exit');
      break;
    } else if (stage!=='exhibit') {
      await wait(1600);
      await capture(stage);
    }
    await next();
  }
  check(stages.at(-1)==='finale','missing finale');
  return {status: errors.length?'FAIL':'PASS',why:errors.join(', '),stages,highlights,gallery:gallery.size,samples,overlaps};
}
