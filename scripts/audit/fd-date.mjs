// node audit-v3.mjs --raw --script scripts/audit/fd-date.mjs --mobile --size 390x844 [--save-card]
import { enterFree, until } from './fd-common.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export default async function (c) {
  const {ev, wait, arg, OUT} = c;
  const tap = async sel => { await c.tap(sel); await wait(400); };
  await enterFree(c, arg('role','him'));
  const stops = [];
  for (const key of ['cocoa','roses','lantern']) {
    await tap('#date-next');
    await until(ev,wait,'A.WinterDate.walking()');
    await tap('#date-next');
    await until(ev,wait,'!A.WinterDate.walking() && A.WinterDate.nearby()');
    await wait(1000);
    await tap('#date-next');
    if (key==='cocoa') {
      await until(ev,wait,'A.WinterDate.index===1',30000);
      await wait(1800);
    } else if (key==='roses') {
      await wait(1000);
      await tap('#sf-shutter');
      await until(ev,wait,'A.WinterDate.index===2',30000);
      await tap('#sf-continue');
      await wait(900);
    } else {
      await tap('#ln-in');
      await c.cdp('Input.insertText',{text:'Хоёулаа энэ өвөл ууланд гаръя.'});
      await tap('#ln-go');
      await until(ev,wait,"document.querySelector('#wg .date-photo')?.naturalWidth>0",30000);
    }
    stops.push(key);
  }
  // Capture the actual PNG link instead of writing to the player's Downloads.
  await ev('window.__originalClick=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){window.__png=this.href};');
  let card;
  try {
    await tap('#wg-dl');
    card = await ev(`const img=new Image(); img.src=window.__png; await img.decode();
      return {png:img.src.startsWith('data:image/png;'),width:img.width,height:img.height,
        wish:document.querySelector('#wg').textContent.includes('Хоёулаа энэ өвөл ууланд гаръя.')};`);
    if (arg('save-card')) {
      const url=await ev('return window.__png');
      writeFileSync(join(OUT,'card.png'), Buffer.from(url.split(',')[1],'base64'));
    }
  } finally {
    await ev('HTMLAnchorElement.prototype.click=window.__originalClick;delete window.__png;delete window.__originalClick;');
  }
  await tap('#wg-x');
  return {status:card.png && card.width===1080 && card.height===1920 && card.wish?'PASS':'FAIL',stops,card};
}
