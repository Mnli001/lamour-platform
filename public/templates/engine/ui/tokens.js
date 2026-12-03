// L'AMOUR engine UI: one visual system for the HUD and every activity overlay.
// Design tokens (CSS custom properties), a few shared components, and the framework rules that used to be repeated in
// each activity (hidden elements, touch controls under overlays, cinematic quiet, reduced motion, low-effects mode).
// Injected once; everything engine-made carries the class `eng-ui` on its root.

export const TOKENS = `
:root{
  --eng-ink:#fff4e6; --eng-ink-soft:rgba(255,244,230,.72); --eng-ink-faint:rgba(255,244,230,.45);
  --eng-surface:rgba(20,10,15,.62); --eng-surface-strong:rgba(20,10,15,.84); --eng-line:rgba(240,207,150,.28);
  --eng-accent:#e8b4a0; --eng-gold:#d8ad62; --eng-gold-soft:#f6dfae; --eng-rose:#c25b6e; --eng-paper:#fbf6ec; --eng-paper-ink:#3b2128;
  --eng-ok:#9fd3a6; --eng-warn:#f2c46b; --eng-off:#a89aa0;
  --eng-radius:14px; --eng-radius-pill:999px; --eng-gap:8px; --eng-tap:44px;
  --eng-font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; --eng-serif:"Cormorant Garamond",Georgia,"Times New Roman",serif;
  --eng-scale:1; --eng-blur:blur(10px); --eng-ease:cubic-bezier(.2,.8,.2,1);
  --eng-safe-t:env(safe-area-inset-top,0px); --eng-safe-b:env(safe-area-inset-bottom,0px); --eng-safe-l:env(safe-area-inset-left,0px); --eng-safe-r:env(safe-area-inset-right,0px);
}
.eng-ui{font:calc(14px*var(--eng-scale))/1.4 var(--eng-font);color:var(--eng-ink);-webkit-tap-highlight-color:transparent}
.eng-ui[hidden],.eng-ui [hidden]{display:none!important}
.eng-surface{background:var(--eng-surface);border:1px solid var(--eng-line);border-radius:var(--eng-radius);backdrop-filter:var(--eng-blur);-webkit-backdrop-filter:var(--eng-blur)}
.eng-btn{min-height:var(--eng-tap);min-width:var(--eng-tap);display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 14px;
  border-radius:var(--eng-radius-pill);border:1px solid var(--eng-line);background:var(--eng-surface-strong);color:var(--eng-ink);
  font:600 calc(14px*var(--eng-scale)) var(--eng-font);cursor:pointer;touch-action:manipulation;transition:background .2s,opacity .2s}
.eng-btn:hover{background:rgba(60,28,40,.9)}
.eng-btn:disabled{opacity:.42;cursor:default}
.eng-btn--primary{background:linear-gradient(180deg,var(--eng-gold-soft),var(--eng-gold));color:#2a1218;border-color:transparent}
.eng-btn--icon{padding:0;width:var(--eng-tap);font-size:calc(18px*var(--eng-scale))}
.eng-btn--quiet{background:transparent;border-color:transparent}
.eng-btn:focus-visible,.eng-field:focus-visible,.eng-ui input:focus-visible,.eng-ui select:focus-visible{outline:2px solid var(--eng-gold-soft);outline-offset:2px}
.eng-field{min-height:var(--eng-tap);box-sizing:border-box;border-radius:var(--eng-radius);border:1px solid var(--eng-line);background:rgba(0,0,0,.35);color:var(--eng-ink);padding:0 12px;font:calc(15px*var(--eng-scale)) var(--eng-font)}
.eng-ui input[type=range]{accent-color:var(--eng-gold);min-height:32px}
.eng-chip{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:var(--eng-radius-pill);border:1px solid var(--eng-line);background:rgba(255,255,255,.06);color:var(--eng-ink);font:500 calc(13px*var(--eng-scale)) var(--eng-font);cursor:pointer}
.eng-sheet{position:fixed;z-index:9;box-sizing:border-box;padding:16px;max-height:min(80vh,640px);overflow:auto}
.eng-sheet h2{margin:0 0 10px;font:600 calc(19px*var(--eng-scale))/1.2 var(--eng-serif);letter-spacing:.04em;color:var(--eng-gold-soft)}
.eng-row{display:flex;gap:var(--eng-gap);align-items:center;flex-wrap:wrap}
.eng-dim{color:var(--eng-ink-soft)}
/* framework rules (were repeated per activity) */
body.eng-activity-ui .tc-btns,body.eng-activity-ui .tc-hint,body.eng-activity-ui .eng-hud-world{display:none!important}
body.eng-cinematic .eng-hud{opacity:0;pointer-events:none}
.eng-hud{transition:opacity .5s ease}
body.eng-lowfx{--eng-blur:none}
body.eng-lowfx .eng-surface{background:var(--eng-surface-strong)}
@media (prefers-reduced-motion:reduce){.eng-ui *,.eng-ui{transition-duration:.01ms!important;animation-duration:.01ms!important}}
body.eng-reduced .eng-ui *,body.eng-reduced .eng-ui{transition-duration:.01ms!important;animation-duration:.01ms!important}
`;

let injected = null;
/** Insert the tokens and shared components once per document. */
export function ensureTokens(doc = document) {
    if (injected && injected.isConnected) return injected;
    injected = doc.createElement('style'); injected.id = 'eng-tokens'; injected.textContent = TOKENS; doc.head.prepend(injected);
    return injected;
}
