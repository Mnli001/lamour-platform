// Loading screen: the couple's names, one line of what is happening, a thin progress line, and a gentle fade into the
// world. One element, no animation loop (a single CSS shimmer that stops under reduced motion).
import { ensureTokens } from './tokens.js';

const CSS = `
.eng-loading{position:fixed;inset:0;z-index:20;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,#2a1420,#0e070b 72%);transition:opacity .9s ease}
.eng-loading.done{opacity:0;pointer-events:none}
.eng-loading .box{display:grid;gap:14px;justify-items:center;text-align:center;padding:24px}
.eng-loading h1{margin:0;font:600 calc(28px*var(--eng-scale))/1.2 var(--eng-serif);letter-spacing:.06em;color:var(--eng-gold-soft)}
.eng-loading p{margin:0;color:var(--eng-ink-soft);min-height:1.4em}
.eng-loading .line{width:min(260px,60vw);height:2px;background:rgba(255,244,230,.12);border-radius:2px;overflow:hidden}
.eng-loading .line i{display:block;height:100%;width:30%;background:var(--eng-gold-soft);transition:width .4s ease}
.eng-loading .line.wait i{width:30%;animation:engShim 1.6s ease-in-out infinite}
@keyframes engShim{0%{transform:translateX(-100%)}100%{transform:translateX(330%)}}
`;
/**
 * @param {{ title?:string, host?:HTMLElement|null }} [o] host: a page-provided loading element (3d.html) is used as is.
 * @returns {{ set:(text:string, progress?:number)=>void, done:()=>void, el:HTMLElement }}
 */
export function createLoading(o = {}) {
    if (o.host) return { el: o.host, set: t => { o.host.textContent = t; }, done: () => { o.host.style.display = 'none'; } };
    ensureTokens();
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = document.createElement('div'); el.className = 'eng-ui eng-loading'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    const box = document.createElement('div'); box.className = 'box';
    const h = document.createElement('h1'); h.textContent = o.title || 'L’AMOUR';
    const p = document.createElement('p'); const line = document.createElement('div'); line.className = 'line wait'; const bar = document.createElement('i'); line.append(bar);
    box.append(h, p, line); el.append(box); document.body.append(el);
    return {
        el,
        set(text, progress) { p.textContent = text; if (Number.isFinite(progress)) { line.classList.remove('wait'); bar.style.width = `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`; } },
        done() { el.classList.add('done'); setTimeout(() => { el.remove(); st.remove(); }, 1000); },
    };
}
