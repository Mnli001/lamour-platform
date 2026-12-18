// Diagnosis only: reach the cocoa stop with real taps, then evaluate --pexpr (JS using A=__AUDIT) and return its value.
import { until, enterFree } from './fd-common.mjs';
export default async function (c) {
  const { ev, wait, tap, arg } = c;
  await enterFree(c);
  await until(ev, wait, `!document.getElementById('date-guide').hidden && document.getElementById('date-next').getBoundingClientRect().width > 0`, 20000);
  await tap('#date-next'); await until(ev, wait, `window.__AUDIT.WinterDate.walking()`, 8000);
  await until(ev, wait, `document.getElementById('date-next').getBoundingClientRect().width > 0`, 6000); await tap('#date-next');
  await until(ev, wait, `!window.__AUDIT.WinterDate.walking() && window.__AUDIT.WinterDate.nearby()`, 10000); await wait(1200);
  return { status: 'PASS', value: await ev(String(arg('pexpr'))) };
}
