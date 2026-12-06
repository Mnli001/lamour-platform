// The game HUD: who you are with and for how long, where you are, what you can do, and the ways to talk.
// Quiet by default: small translucent pieces at the edges, sheets only when asked for, everything hidden during
// cinematic camera moments and under activities that bring their own interface (body classes from the session).
// No render loop of its own: update(dt) runs from the session's frame, throttled (status 1 Hz, minimap 6 Hz).
import { ensureTokens } from './tokens.js';
import { ROOM_NAMES_MN } from '../gameplay/doors.js';
import { loadSettings, saveSettings, sanitizeSettings, daysTogether, validChat, cleanChat, QUICK_LINES, COMPANION_REPLIES, mapTransform, tourStops, CHAT_MAX } from './state.js';

const CSS = `
.eng-hud{position:fixed;inset:0;z-index:6;pointer-events:none}
.eng-hud>*{pointer-events:auto}
.hud-couple{box-sizing:border-box;position:absolute;left:calc(12px + var(--eng-safe-l));top:calc(12px + var(--eng-safe-t));padding:8px 14px;max-width:46vw}
.hud-couple b{display:block;font:600 calc(16px*var(--eng-scale))/1.2 var(--eng-serif);letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hud-couple small{display:flex;align-items:center;gap:6px;color:var(--eng-ink-soft);font-size:calc(12px*var(--eng-scale));margin-top:2px}
.hud-dot{width:8px;height:8px;border-radius:50%;background:var(--eng-off);flex:none}
.hud-dot.on{background:var(--eng-ok)}.hud-dot.wait{background:var(--eng-warn)}
.hud-tools{position:absolute;right:calc(12px + var(--eng-safe-r));top:calc(12px + var(--eng-safe-t));display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.hud-tools .eng-row{gap:6px}
.hud-map{display:block;width:132px;height:132px;padding:0;border-radius:12px}
.hud-prompt{position:absolute;left:50%;bottom:calc(16% + var(--eng-safe-b));transform:translateX(-50%);padding:8px 16px;border-radius:var(--eng-radius-pill);max-width:min(560px,86vw);text-align:center;pointer-events:none}
.hud-bubble{position:fixed;z-index:6;transform:translate(-50%,-100%);max-width:min(260px,64vw);padding:7px 12px;border-radius:14px;background:var(--eng-paper);color:var(--eng-paper-ink);
  font:calc(14px*var(--eng-scale))/1.35 var(--eng-font);box-shadow:0 6px 18px rgba(0,0,0,.35);pointer-events:none;overflow-wrap:anywhere}
.hud-bubble::after{content:"";position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:var(--eng-paper)}
.hud-sheet{right:calc(12px + var(--eng-safe-r));top:calc(64px + var(--eng-safe-t));width:min(360px,calc(100vw - 24px))}
.hud-sheet .eng-btn{justify-content:flex-start}
.hud-list{display:grid;gap:6px}
.hud-chatlog{display:flex;flex-direction:column;gap:6px;max-height:34vh;overflow:auto;margin-bottom:10px}
.hud-msg{align-self:flex-start;max-width:85%;padding:6px 10px;border-radius:12px;background:rgba(255,255,255,.08);overflow-wrap:anywhere}
.hud-msg.me{align-self:flex-end;background:rgba(216,173,98,.22)}
.hud-msg small{display:block;color:var(--eng-ink-faint);font-size:11px}
.hud-chatrow{display:flex;gap:6px}.hud-chatrow input{flex:1;min-width:0}
.hud-quick{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.hud-set{display:grid;gap:12px}.hud-set label{display:grid;gap:4px;color:var(--eng-ink-soft);font-size:calc(13px*var(--eng-scale))}
.hud-seg{display:flex;gap:4px;flex-wrap:wrap}.hud-seg .eng-chip[aria-pressed=true]{background:var(--eng-gold-soft);color:#2a1218;border-color:transparent}
.hud-help dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0}.hud-help dt{font-weight:600;color:var(--eng-gold-soft)}.hud-help dd{margin:0;color:var(--eng-ink-soft)}
.hud-invite{position:absolute;left:50%;top:calc(16px + var(--eng-safe-t));transform:translateX(-50%);width:min(380px,calc(100vw - 24px));padding:14px 16px;text-align:center}
.hud-invite p{margin:0 0 10px}.hud-invite .eng-row{justify-content:center}
.hud-bar{height:3px;border-radius:2px;background:var(--eng-line);margin-top:10px;overflow:hidden}.hud-bar i{display:block;height:100%;background:var(--eng-gold-soft);transform-origin:left}
.hud-tour{position:fixed;z-index:7;left:50%;bottom:calc(26% + var(--eng-safe-b));transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:4px;max-width:calc(100vw - 24px)}
.hud-tour span{padding:0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw}
body.touch .hud-map{width:96px;height:96px}
body.touch .hud-prompt{bottom:calc(34% + var(--eng-safe-b))}
.hud-x{position:absolute;right:8px;top:8px}
@media (max-width:640px){.hud-sheet{left:12px;right:12px;width:auto;top:calc(60px + var(--eng-safe-t))}
  .hud-tools{flex-direction:row-reverse;align-items:flex-start}.hud-tools .eng-row{flex-direction:column}
  .hud-couple{max-width:calc(100vw - 24px - var(--eng-tap) - 96px - 20px)}}
`;
const LABEL = { hold_hands: 'гар хөтлөх', sit_together: 'хамт суух', kneel_kiss: 'гарыг чинь үнсэх', tiptoe_kiss: 'үнсэх' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (label, aria, cls = 'eng-btn') => { const b = el('button', cls, label); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); return b; };

/**
 * @param {{ ctx:any, api:{ toggleHold:()=>void, pairShot:()=>void, photo:()=>void, runner:any, shared:any, input:any, audio:any, cam:any, tc?:any },
 *   gift?:any, media?:(i:number)=>any, map?:{rooms:{id:string,name?:string,min:[number,number],max:[number,number]}[]}, touch?:boolean,
 *   project:(p:{x:number,y:number,z:number})=>{x:number,y:number,on:boolean}, setQuality?:(q:string)=>void, storage?:Storage, now?:()=>number }} o
 */
export function createHud(o) {
    ensureTokens();
    const st = el('style'); st.textContent = CSS; document.head.appendChild(st);
    const { ctx, api } = o, g = o.gift || {}, now = o.now || (() => Date.now()), storage = o.storage === undefined ? globalThis.localStorage : o.storage;
    const root = el('div', 'eng-ui eng-hud'); root.setAttribute('aria-label', 'Тоглоомын самбар');
    // couple + partner status
    const couple = el('section', 'hud-couple eng-surface'); couple.setAttribute('aria-live', 'polite');
    const names = el('b', '', g.him && g.her ? `${g.him} ♥ ${g.her}` : 'L’AMOUR'); const sub = el('small');
    const dot = el('i', 'hud-dot'); const subText = el('span'); sub.append(dot, subText); couple.append(names, sub);
    // tools: icon buttons + minimap
    const tools = el('div', 'hud-tools eng-hud-world'); const row = el('div', 'eng-row');
    const bChat = btn('💬', 'Чат ба хэллэг', 'eng-btn eng-btn--icon'), bAct = btn('💞', 'Хосын үйлдэл ба камер', 'eng-btn eng-btn--icon'),
        bTour = btn('🧭', 'Хөтөчтэй аялал', 'eng-btn eng-btn--icon'), bWow = btn('✨', 'Дэнлүү, салют, уур амьсгал', 'eng-btn eng-btn--icon'), bSet = btn('⚙', 'Тохиргоо', 'eng-btn eng-btn--icon'), bHelp = btn('?', 'Удирдлагын тусламж', 'eng-btn eng-btn--icon');
    row.append(bChat, bAct, bTour, bWow, bSet, bHelp); bWow.hidden = !o.wonders;
    const map = el('canvas', 'hud-map eng-surface'); map.setAttribute('role', 'img'); map.setAttribute('aria-label', 'Газрын зураг');
    tools.append(row, map);
    const prompt = el('div', 'hud-prompt eng-surface'); prompt.setAttribute('role', 'status'); prompt.setAttribute('aria-live', 'polite'); prompt.hidden = true;
    const bubble = el('div', 'hud-bubble eng-ui'); bubble.hidden = true;
    root.append(couple, tools, prompt);
    document.body.append(root, bubble);

    // ------------------------------------------------------------------ settings
    let settings = loadSettings(storage);
    function apply() {
        document.documentElement.style.setProperty('--eng-scale', String(settings.textScale));
        const reduced = settings.motion === 'reduced' || (settings.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
        document.body.classList.toggle('eng-reduced', reduced); if (api.cam) api.cam.reducedMotion = reduced;
        document.body.classList.toggle('eng-lowfx', settings.quality === 'low');
        if (api.input) api.input.sensitivity = settings.sensitivity;
        api.audio?.setVolume(settings.volume); api.audio?.mute(settings.muted);
        map.hidden = !settings.minimap || !o.map?.rooms?.length;
        o.setQuality?.(settings.quality);
    }
    function set(k, v) { settings = sanitizeSettings({ ...settings, [k]: v }); saveSettings(storage, settings); apply(); }
    apply();

    // ------------------------------------------------------------------ sheets (one at a time)
    let sheet = null, sheetName = '', opener = null;
    function close() { if (!sheet) return false; sheet.remove(); sheet = null; sheetName = ''; opener?.focus?.({ preventScroll: true }); opener = null; return true; }
    function open(name, build, from) {
        if (sheetName === name) { close(); return; }
        close(); document.exitPointerLock?.();
        sheet = el('section', 'eng-ui eng-surface eng-sheet hud-sheet'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', name);
        sheetName = name; opener = from; build(sheet);
        const x = btn('✕', 'Хаах', 'eng-btn eng-btn--icon eng-btn--quiet hud-x'); x.addEventListener('click', close); sheet.append(x);
        document.body.append(sheet);
        (sheet.querySelector('input,button:not([disabled]):not(.hud-x)'))?.focus({ preventScroll: true });
    }
    // Esc closes a sheet before the game sees it (no accidental "back"); Enter opens the chat
    addEventListener('keydown', e => {
        if (e.code === 'Escape' && sheet) { e.stopImmediatePropagation(); e.preventDefault(); close(); return; }
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
        if (typing || e.repeat || document.body.classList.contains('eng-activity-ui')) return;
        if (e.code === 'Enter') { e.preventDefault(); openChat(bChat); }
        else if (e.code === 'Slash' && e.shiftKey) openHelp(bHelp);
        else if (e.code === 'KeyL' && o.wonders) openWonders(bWow);
    }, true);

    // ------------------------------------------------------------------ chat and quick lines
    const log = [];
    function pushLog(who, text) { log.push({ who, text, t: now() }); if (log.length > 30) log.shift(); if (sheetName === 'Чат') renderLog(); }
    let logEl = null;
    function renderLog() { if (!logEl) return; logEl.textContent = ''; for (const m of log) { const d = el('div', 'hud-msg' + (m.who === 'me' ? ' me' : '')); d.append(el('small', '', m.who === 'me' ? 'Би' : m.who === 'ai' ? 'AI хамтрагч' : partnerName()), document.createTextNode(m.text)); logEl.append(d); } logEl.scrollTop = logEl.scrollHeight; }
    function send(text) {
        const t = cleanChat(text); if (!t) return false;
        pushLog('me', t); say(t, 'me');
        if (ctx.remote()) ctx.net?.sendShared?.({ t: 'ch', text: t });
        else if (QUICK_LINES.includes(t) || Math.random() < 0.5) setTimeout(() => { const r = COMPANION_REPLIES[log.length % COMPANION_REPLIES.length]; pushLog('ai', r); say(r, 'partner'); }, 1100);
        return true;
    }
    function openChat(from) {
        open('Чат', s => {
            s.append(el('h2', '', ctx.remote() ? `${partnerName()}-тай чатлах` : 'AI хамтрагчтайгаа ярих'));
            logEl = el('div', 'hud-chatlog'); logEl.setAttribute('aria-live', 'polite'); s.append(logEl); renderLog();
            const q = el('div', 'hud-quick'); for (const line of QUICK_LINES) { const c = btn(line, null, 'eng-chip'); c.addEventListener('click', () => send(line)); q.append(c); } s.append(q);
            const r = el('form', 'hud-chatrow'); const inp = el('input', 'eng-field'); inp.maxLength = CHAT_MAX; inp.placeholder = 'Мессеж бичих…'; inp.setAttribute('aria-label', 'Мессеж');
            const b = btn('Илгээх', null, 'eng-btn eng-btn--primary'); b.type = 'submit'; r.append(inp, b); s.append(r);
            r.addEventListener('submit', e => { e.preventDefault(); if (send(inp.value)) inp.value = ''; inp.focus(); });
        }, from);
    }
    bChat.addEventListener('click', () => openChat(bChat));
    // speech bubble over whoever spoke last (text only)
    let bub = null;
    function say(text, who) { bub = { text, who, until: now() + Math.min(7000, 2500 + text.length * 60) }; bubble.textContent = text; }

    // ------------------------------------------------------------------ couple actions and camera
    function openActions(from) {
        open('Хосын үйлдэл', s => {
            const near = ctx.partnerClose(1.6);
            s.append(el('h2', '', 'Хамтдаа'));
            const list = el('div', 'hud-list');
            const item = (label, key, fn, dis = false, why = '') => { const b = btn(label + (key ? `  ·  ${key}` : ''), why || null); b.disabled = dis; b.addEventListener('click', () => { close(); fn(); }); list.append(b); };
            item(ctx.holding() ? '🤝 Гараа сулгах' : '🤝 Гар хөтлөх', 'H', () => api.toggleHold(), !near && !ctx.holding(), 'Хамтрагчдаа ойртоно уу');
            item('🫂 Тэврэх (хосын харагдац)', 'C', () => api.pairShot(), !near);
            s.append(list, el('h2', '', 'Камер'));
            const cam = el('div', 'hud-list'); s.append(cam);
            const b1 = btn('📷 Хосын зураг авах  ·  P'); b1.disabled = !near; b1.addEventListener('click', () => { close(); api.photo(); }); cam.append(b1);
            if (!near) s.append(el('p', 'eng-dim', 'Хамтрагчийнхаа хажууд очвол эдгээр нээгдэнэ.'));
        }, from);
    }
    bAct.addEventListener('click', () => openActions(bAct));

    // ------------------------------------------------------------------ guided tour of the memories
    const stops = tourStops(ctx.anchors, g, o.media);
    let tour = -1, tourBar = null;
    bTour.hidden = !stops.length;
    async function tourGo(i) {
        if (!stops.length) return;
        tour = (i + stops.length) % stops.length; const a = stops[tour];
        if (api.runner.active) api.runner.cancel('tour');
        try { await o.goTo?.(a); } catch (e) { console.warn('tour travel', e); }   // the stop may be in another room: go there first
        if (tour < 0) return;
        api.runner.start(a); renderTour();
    }
    function renderTour() {
        if (tour < 0) { tourBar?.remove(); tourBar = null; return; }
        if (!tourBar) {
            tourBar = el('nav', 'hud-tour eng-surface eng-hud-tour'); tourBar.setAttribute('aria-label', 'Хөтөчтэй аялал'); tourBar.style.top = '64px'; tourBar.style.bottom = 'auto';   // above the memory card, not over its title
            const p = btn('‹', 'Өмнөх дурсамж', 'eng-btn eng-btn--icon eng-btn--quiet'), t = el('span'), n = btn('›', 'Дараах дурсамж', 'eng-btn eng-btn--icon eng-btn--quiet'), x = btn('✕', 'Аяллыг дуусгах', 'eng-btn eng-btn--icon eng-btn--quiet');
            p.addEventListener('click', () => tourGo(tour - 1)); n.addEventListener('click', () => tourGo(tour + 1)); x.addEventListener('click', tourEnd);
            tourBar.append(p, t, n, x); tourBar.classList.add('eng-ui'); document.body.append(tourBar);   // outside the HUD: stays while a memory is inspected
        }
        const a = stops[tour]; tourBar.querySelector('span').textContent = `${tour + 1} / ${stops.length} · ${g.frames?.[a.slot]?.title || 'Дурсамж ' + (a.slot + 1)}`;
    }
    function tourEnd() { tour = -1; if (api.runner.active?.act.id === 'memory') api.runner.cancel('tour'); renderTour(); }
    bTour.addEventListener('click', () => (tour < 0 ? tourGo(0) : tourEnd()));

    // ------------------------------------------------------------------ wonders: lanterns, fireworks, the evening mood (render/wonders.js)
    function openWonders(from) {
        const W = o.wonders; if (!W) return;
        open('Гайхамшиг', s => {
            s.append(el('h2', '', '🏮 Хүслийн дэнлүү'));
            const f = el('form', 'hud-chatrow'), inp = el('input', 'eng-field'); inp.maxLength = 46; inp.placeholder = 'Хүслээ бичээд хөөргө…'; inp.setAttribute('aria-label', 'Дэнлүүн дээрх хүсэл');
            const go = btn('Хөөргөх', null, 'eng-btn eng-btn--primary'); go.type = 'submit'; f.append(inp, go); s.append(f);
            f.addEventListener('submit', e => { e.preventDefault(); close(); W.lantern(inp.value); });
            const list = el('div', 'hud-list'); const fw = btn('🎆 Салют буудуулах'); fw.addEventListener('click', () => { close(); W.fireworks(); }); list.append(fw); s.append(list);
            s.append(el('h2', '', 'Уур амьсгал'));
            const sg = el('div', 'hud-seg'); sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Уур амьсгал');
            for (const [k, A] of Object.entries(W.ATMOS)) { const c = btn(A.name, null, 'eng-chip'); c.setAttribute('aria-pressed', String(W.mood === k));
                c.addEventListener('click', () => { W.setMood(k); for (const x of sg.children) x.setAttribute('aria-pressed', String(x === c)); }); sg.append(c); }
            s.append(sg);
            if (ctx.remote()) s.append(el('p', 'eng-dim', 'Хамтрагч тань бүгдийг хамт харна.'));
        }, from);
    }
    bWow.addEventListener('click', () => openWonders(bWow));

    // ------------------------------------------------------------------ settings and help
    function seg(label, key, opts) {
        const l = el('label'); l.append(el('span', '', label)); const s = el('div', 'hud-seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', label);
        for (const [v, t] of opts) { const c = btn(t, null, 'eng-chip'); c.setAttribute('aria-pressed', String(settings[key] === v)); c.addEventListener('click', () => { set(key, v); for (const x of s.children) x.setAttribute('aria-pressed', String(x === c)); }); s.append(c); }
        l.append(s); return l;
    }
    function range(label, key, min, max, step) {
        const l = el('label'); l.append(el('span', '', label)); const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = settings[key];
        r.addEventListener('input', () => set(key, +r.value)); l.append(r); return l;
    }
    function openSettings(from) {
        open('Тохиргоо', s => {
            s.append(el('h2', '', 'Тохиргоо'));
            const f = el('div', 'hud-set');
            f.append(seg('Графикийн чанар', 'quality', [['auto', 'Автомат'], ['low', 'Бага'], ['medium', 'Дунд'], ['high', 'Өндөр']]),
                seg('Хөдөлгөөн', 'motion', [['system', 'Төхөөрөмжийн'], ['reduced', 'Багасгах'], ['full', 'Бүтэн']]),
                seg('Үсгийн хэмжээ', 'textScale', [[1, 'A'], [1.15, 'A+'], [1.3, 'A++']]),
                range('Харах мэдрэмж', 'sensitivity', 0.3, 2.5, 0.1), range('Дууны хэмжээ', 'volume', 0, 1, 0.05),
                seg('Дуу', 'muted', [[false, '🔊 Асаалттай'], [true, '🔇 Унтраах']]), seg('Газрын зураг', 'minimap', [[true, 'Харуулах'], [false, 'Нуух']]));
            s.append(f);
        }, from);
    }
    bSet.addEventListener('click', () => openSettings(bSet));
    function openHelp(from) {
        open('Тусламж', s => {
            s.append(el('h2', '', 'Удирдлага'));
            const rows = o.touch
                ? [['Зүүн тал', 'Хуруугаар чирч алхах'], ['Баруун тал', 'Чирч эргэн харах'], ['Ягаан товч', 'Ойрхон байгаа зүйлтэй харилцах'], ['💬 💞 🧭 ✨', 'Чат, хосын үйлдэл, аялал, дэнлүү ба салют'], ['Гүйх', 'Хурдан алхах']]
                : [['WASD / сум', 'Алхах'], ['Хулгана чирэх', 'Эргэн харах'], ['Ctrl', 'Хулгана түгжих / чөлөөлөх'], ['Shift', 'Гүйх'], ['E', 'Харилцах, зөвшөөрөх'], ['H', 'Гар хөтлөх'], ['C', 'Тэврэх'], ['P', 'Хосын зураг'], ['F', 'Бүжиглэх'], ['G', 'Үнсэх'], ['M', 'Газрын зураг'], ['N', 'Хөгжим'], ['T', 'Камер: ардаас / нүднээс'], ['V', 'Дуу хоолой'], ['J', 'Пянз'], ['L', 'Дэнлүү, салют, уур амьсгал'], ['Хулганы дугуй', 'Ойртох, холдох'], ['Enter', 'Чат'], ['Esc', 'Буцах, хаах'], ['?', 'Энэ тусламж']];
            const dl = el('dl'); for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v)); s.classList.add('hud-help'); s.append(dl);
        }, from);
    }
    bHelp.addEventListener('click', () => openHelp(bHelp));

    // ------------------------------------------------------------------ invitations and consent (SharedAction)
    let invite = null;
    function renderInvite() {
        const sa = api.shared, ph = sa?.phase;
        const want = ph === 'INCOMING' ? 'in' : ph === 'REQUESTED' ? 'out' : '';
        if (!want) { invite?.remove(); invite = null; return; }
        if (invite?.dataset.k !== want + sa.id) {
            invite?.remove(); invite = el('section', 'hud-invite eng-surface'); invite.dataset.k = want + sa.id; invite.setAttribute('role', 'alertdialog');
            const what = api.runner.byId?.get(sa.action)?.label || LABEL[sa.action] || sa.action;
            const p = el('p'); const r = el('div', 'eng-row');
            if (want === 'in') {
                p.textContent = `${partnerName()} урьж байна: ${what}`;
                const yes = btn('Зөвшөөрөх', null, 'eng-btn eng-btn--primary'), no = btn('Татгалзах');
                yes.addEventListener('click', () => { sa.accept(); api.audio?.play('ok'); }); no.addEventListener('click', () => sa.decline());
                r.append(yes, no);
            } else { p.textContent = `Хариу хүлээж байна: ${what}`; const c = btn('Цуцлах'); c.addEventListener('click', () => sa.cancel('cancel')); r.append(c); }
            const bar = el('div', 'hud-bar'); bar.append(el('i')); invite.append(p, r, bar); root.append(invite);
            if (want === 'in') r.firstChild.focus({ preventScroll: true });
        }
        const left = Math.max(0, 1 - (performance.now() - sa.since) / 25000); invite.querySelector('.hud-bar i').style.transform = `scaleX(${left})`;
    }

    // ------------------------------------------------------------------ status, minimap, bubble
    const partnerName = () => (ctx.role() === 'her' ? g.him : g.her) || 'Хамтрагч';
    let tStatus = 1, tMap = 1, mapT = null, mapDpr = 0;
    function status() {
        const d = daysTogether(g.start, now()), net = ctx.net, on = ctx.remote();
        const st_ = on ? ['on', `${partnerName()} хамт байна`] : net && net.status !== 'offline' && net.status !== 'closed' ? ['wait', 'Холбогдож байна…'] : ['', 'AI хамтрагч тань хамт'];
        dot.className = 'hud-dot ' + st_[0]; const rn = ROOM_NAMES_MN[o.roomOf?.(ctx.player.pos)];
        subText.textContent = (rn ? `📍 ${rn} · ` : '') + (d ? `${d} дахь өдөр · ` : '') + st_[1];
    }
    function drawMap() {
        if (map.hidden || !o.map?.rooms?.length) return;
        const size = map.clientWidth || 132, dpr = Math.min(2, devicePixelRatio || 1);
        if (mapDpr !== dpr * size) { map.width = map.height = Math.round(size * dpr); mapT = mapTransform(o.map.rooms, size); mapDpr = dpr * size; }
        const c = map.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
        const me = ctx.player.pos, here = o.roomOf?.(me);
        for (const r of o.map.rooms) {
            const [x0, z0] = mapT.toMap(r.min[0], r.min[1]), [x1, z1] = mapT.toMap(r.max[0], r.max[1]);
            c.fillStyle = r.id === here ? 'rgba(246,223,174,.28)' : 'rgba(255,244,230,.08)'; c.strokeStyle = 'rgba(240,207,150,.45)'; c.lineWidth = 1;
            c.fillRect(x0, z0, x1 - x0, z1 - z0); c.strokeRect(x0 + 0.5, z0 + 0.5, x1 - x0 - 1, z1 - z0 - 1);
        }
        for (const s of stops) { const [x, z] = mapT.toMap(s.position.x, s.position.z); c.fillStyle = 'rgba(216,173,98,.8)'; c.fillRect(x - 1.5, z - 1.5, 3, 3); }
        const p = ctx.companion.pos, [px, pz] = mapT.toMap(p.x, p.z); c.fillStyle = '#f2b5c0'; c.beginPath(); c.arc(px, pz, 3.5, 0, Math.PI * 2); c.fill();
        const [mx, mz] = mapT.toMap(me.x, me.z), y = ctx.player.yaw;
        c.save(); c.translate(mx, mz); c.rotate(-y + Math.PI); c.fillStyle = '#fff4e6';
        c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 4); c.lineTo(0, 2); c.lineTo(-4, 4); c.closePath(); c.fill(); c.restore();
    }
    function placeBubble() {
        if (!bub || now() > bub.until || document.body.classList.contains('eng-cinematic')) { bubble.hidden = true; if (bub && now() > bub.until) bub = null; return; }
        const p = bub.who === 'me' ? { x: ctx.player.pos.x, y: ctx.player.pos.y + 1.6, z: ctx.player.pos.z } : { x: ctx.companion.pos.x, y: ctx.companion.pos.y + 1.85, z: ctx.companion.pos.z };
        if (bub.who === 'me') { bubble.hidden = false; bubble.style.left = '50%'; bubble.style.top = 'calc(100% - 26%)'; return; }   // my own line: above the prompt
        const s = o.project(p); bubble.hidden = !s.on; if (s.on) { bubble.style.left = s.x + 'px'; bubble.style.top = s.y + 'px'; }
    }

    return {
        root, prompt, get settings() { return settings; }, get sheetOpen() { return sheetName || null; }, get tour() { return tour; }, get log() { return log.slice(); },
        /** Session frame: cheap work every frame, the rest throttled. */
        update(dt, text) {
            const show = !!text; if (prompt.hidden === show) prompt.hidden = !show; if (show && prompt.textContent !== text) prompt.textContent = text;
            tStatus += dt; if (tStatus >= 1) { tStatus = 0; status(); }
            tMap += dt; if (tMap >= 1 / 6) { tMap = 0; drawMap(); }
            renderInvite(); placeBubble();
        },
        /** Partner chat line (already passed validNet); text only. */
        onChat(d) { if (!validChat(d)) return false; const t = cleanChat(d.text); pushLog('partner', t); say(t, 'partner'); api.audio?.play('soft'); return true; },
        send, openChat: () => openChat(bChat), openSettings: () => openSettings(bSet), openActions: () => openActions(bAct), openHelp: () => openHelp(bHelp), openWonders: () => openWonders(bWow), closeSheet: close,
        tourStart: () => tourGo(0), tourNext: () => tourGo(tour + 1), tourEnd, setting: set,
        destroy() { close(); root.remove(); bubble.remove(); st.remove(); tourBar?.remove(); },
    };
}
