// Le Cœur dinner in the engine: the `dine` activity, its props, waiter, menu book and dining bar.
// restaurant.js is the host-authoritative state machine (pure logic); this file only shows it and feeds it input.
// Every visual is a replaceable asset: pass `assets` with factories (waiter, plate, glass, menu, bottle, cart) to use the
// final GLBs. Without them the placeholders below are used; their objects are named PLACEHOLDER_* so nobody mistakes
// them for final art.
import { Restaurant, STEP, SHARED_STEPS, DURATION, MENU_PAGES, MENU_ORDER } from './restaurant.js';
import { MENU, menuItem } from './restaurant-menu.js';
import { PS } from './state.js';
import { ensureTokens } from '../ui/tokens.js';
import { CAM } from '../core/camera.js';

/** Message types that belong to the restaurant (the net layer passes them through; Restaurant validates them). */
export const RESTAURANT_MSG = new Set(['rs', 'ro', 'rc', 'rx', 'rq', 'rd']);

/** Table layout, metres. Plates and glasses sit on the table between each diner and the centre. */
export const LAYOUT = Object.freeze({ tableTop: 0.76, plate: 0.30, glassSide: 0.22, glassIn: 0.12, waiterStand: 0.95, waiterHome: 4.5, seatedHead: 1.12 });

/** Waiter beats per shared step (seconds since the step started on this screen). From the 3d.html timeline. */
export const WAITER = Object.freeze({
    walk: 4.6,                                    // home <-> table
    menus: { him: 1.2, her: 3.2 },                // MENUS_DELIVERED: menu laid on the table
    collect: 3.4,                                 // ORDERS_RECORDED: menus taken away
    pour: { fetch: [4.6, 9.0], back: [9.0, 13.6], him: [13.6, 17.4], her: [17.4, 21.2], leave: [21.6, 26.2] },
    serve: { him: [5.4, 7.6], her: [7.8, 10.0], bon: 10.4, leave: [13.0, 17.6] },
});

const SAY = {
    hi: (g) => `Сайн байна уу, ${g.him}, ${g.her}! Та хоёрын ширээ бэлэн. Цэсээ тавья.`,
    menu: () => 'Яаралгүй сонгоорой, би энд хүлээж байя 🙂',
    ok: () => 'Маш сайхан сонголт байна. Тун удахгүй!',
    pour: () => 'Ундааг тань хийж өгье',
    serve: () => 'Хоол тань бэлэн боллоо',
    bon: () => 'Сайхан хооллоорой! 💕',
};
const TOAST = { declined: 'Хамтрагч татгалзлаа', timeout: 'Удаан хүлээсэн тул ширээнээс боссон', lost: 'Холболт тасарсан тул ширээнээс боссон', partner_left: 'Хамтрагч ширээнээс боссон' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const u01 = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const ease = u => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

/** The other seat of a pair (dinner table, portrait stations): nearest anchor of the same type within 3.5 m facing roughly the opposite way. */
export function pairSeat(anchors, a) {
    if (!a) return null;
    if (a.pair) return anchors.find(b => b.id === a.pair && b.type === a.type) || null;   // the world names the facing seat
    let best = null, bd = 3.5;
    const t = a.target || a.position;
    for (const b of anchors) {
        if (b === a || b.type !== a.type || (b.pair && b.pair !== a.id)) continue;      // a named pair is never split
        const u = b.target || b.position, d = Math.hypot(u.x - t.x, u.z - t.z);
        if (d < bd && Math.cos(b.facing - a.facing) < -0.5) { best = b; bd = d; }
    }
    return best;
}

/** Table frame from the two seats: centre, and per seat the direction from the diner to the centre and to their right. */
export function tableFrame(mine, theirs, floorY = 0) {
    const a = mine.target || mine.position, b = theirs.target || theirs.position;
    const c = { x: (a.x + b.x) / 2, y: floorY + LAYOUT.tableTop, z: (a.z + b.z) / 2 };
    const dir = p => { const L = Math.hypot(c.x - p.x, c.z - p.z) || 1; return { x: (c.x - p.x) / L, z: (c.z - p.z) / L }; };
    const dm = dir(a), dp = dir(b);
    const right = d => ({ x: d.z, z: -d.x });
    return { c, floorY, me: { seat: a, d: dm, r: right(dm) }, partner: { seat: b, d: dp, r: right(dp) }, perp: right(dm) };
}

/** Where things rest on the table for one diner (world space). */
export function placeOf(f, who) {
    const s = f[who], P = { x: f.c.x - s.d.x * LAYOUT.plate, y: f.c.y, z: f.c.z - s.d.z * LAYOUT.plate };
    return { plate: P, glass: { x: P.x + s.r.x * LAYOUT.glassSide + s.d.x * LAYOUT.glassIn, y: f.c.y, z: P.z + s.r.z * LAYOUT.glassSide + s.d.z * LAYOUT.glassIn }, menu: P };
}

// ------------------------------------------------------------------------------------------------ placeholder props
function placeholders(THREE) {
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o });
    const named = (o, n) => { o.name = 'PLACEHOLDER_' + n; o.userData.placeholder = n; return o; };
    return {
        waiter() {
            const g = new THREE.Group();
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 1.32, 16), M('#3d0f1c')); body.position.y = 0.66; g.add(body);
            const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.42, 16), M('#f4ede2')); vest.position.y = 1.08; g.add(vest);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M('#e1b892')); head.position.y = 1.52; g.add(head);
            const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 24), M('#c9a25a', { metalness: 0.7, roughness: 0.3 }));
            tray.position.set(0.28, 1.0, 0.12); g.add(tray); g.userData.tray = tray; g.userData.head = head;
            const pad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.14), M('#fbf7ee')); pad.position.set(-0.05, 1.12, 0.26); pad.rotation.x = -0.7; pad.visible = false; g.add(pad); g.userData.pad = pad;
            return named(g, 'waiter');
        },
        menu() {
            const g = new THREE.Group();
            const cover = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.018, 0.24), M('#5a0f22', { roughness: 0.4 })); g.add(cover);
            const trim = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.019, 0.2), M('var(--eng-gold)', { metalness: 0.6, roughness: 0.35 })); g.add(trim);
            return named(g, 'menu');
        },
        plate(colour, emoji, size = 1) {
            const g = new THREE.Group();
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * size, 0.1 * size, 0.018, 32), M('#fbf8f2', { roughness: 0.25 })); p.position.y = 0.009; g.add(p);
            const food = new THREE.Mesh(new THREE.SphereGeometry(0.075 * size, 20, 12), M(colour, { roughness: 0.7 })); food.scale.y = 0.45; food.position.y = 0.03; g.add(food);
            const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
            x.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(emoji, 64, 70);
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); sp.scale.setScalar(0.11 * size); sp.position.y = 0.09; g.add(sp);
            g.userData.food = food; g.userData.icon = sp;
            return named(g, 'plate');
        },
        glass() {
            const g = new THREE.Group();
            const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.028, 0.1, 20, 1, true), M('#ffffff', { transparent: true, opacity: 0.28, roughness: 0.05 })); bowl.position.y = 0.16; g.add(bowl);
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.1, 8), M('#ffffff', { transparent: true, opacity: 0.4 })); stem.position.y = 0.06; g.add(stem);
            const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 16), M('#ffffff', { transparent: true, opacity: 0.4 })); foot.position.y = 0.003; g.add(foot);
            const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.08, 20), M('#6b0f1f', { roughness: 0.15 })); liq.position.y = 0.115; liq.scale.y = 0.001; liq.visible = false; g.add(liq);
            g.userData.liq = liq;
            return named(g, 'glass');
        },
        bottle() {
            const g = new THREE.Group();
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 16), M('#2a0e14', { roughness: 0.2 })); b.position.y = 0.11; g.add(b);
            const n = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.09, 12), M('#2a0e14', { roughness: 0.2 })); n.position.y = 0.265; g.add(n);
            return named(g, 'bottle');
        },
        cart() {
            const g = new THREE.Group();
            const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.8), M('#f4ede2')); top.position.y = 0.82; g.add(top);
            const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.8), M('#6b4a2a')); shelf.position.y = 0.3; g.add(shelf);
            for (const [x, z] of [[-0.23, -0.37], [0.23, -0.37], [-0.23, 0.37], [0.23, 0.37]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.82, 8), M('#c9a25a', { metalness: 0.7 })); l.position.set(x, 0.41, z); g.add(l); }
            return named(g, 'cart');
        },
    };
}

// ------------------------------------------------------------------------------------------------ dish art (menu book)
function dishArt(id, N = 360) {
    const it = menuItem(id), c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), m = N / 2;
    if (!it) return c;
    const drink = id[0] === 'w';
    if (drink) {
        const bg = g.createRadialGradient(m, m * 0.8, 10, m, m, m); bg.addColorStop(0, '#4a2630'); bg.addColorStop(1, '#170a10');
        g.fillStyle = bg; g.beginPath(); g.arc(m, m, m - 4, 0, Math.PI * 2); g.fill();
        g.save(); g.beginPath(); g.moveTo(m - 64, 70); g.quadraticCurveTo(m - 68, 196, m, 212); g.quadraticCurveTo(m + 68, 196, m + 64, 70); g.closePath(); g.clip();
        g.fillStyle = it[4]; g.globalAlpha = 0.92; g.fillRect(0, 122, N, 200); g.restore();
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(m - 64, 70); g.quadraticCurveTo(m - 68, 196, m, 212); g.quadraticCurveTo(m + 68, 196, m + 64, 70); g.stroke();
        g.beginPath(); g.moveTo(m, 212); g.lineTo(m, 292); g.moveTo(m - 44, 296); g.lineTo(m + 44, 296); g.stroke();
    } else {
        const rim = g.createRadialGradient(m - 14, m - 22, 30, m, m, m); rim.addColorStop(0, '#fff'); rim.addColorStop(0.72, '#f4efe7'); rim.addColorStop(1, '#b9ad9a');
        g.fillStyle = rim; g.beginPath(); g.arc(m, m, m - 4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#c9a25a'; g.lineWidth = 4; g.beginPath(); g.arc(m, m, m - 18, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = it[4]; g.globalAlpha = 0.55; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.arc(m, m + 6, m * 0.5, 0.35, 2.35); g.stroke(); g.globalAlpha = 1;
    }
    g.font = `${drink ? 70 : 150}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(it[1], drink ? m + 98 : m, drink ? m + 96 : m + 8);
    return c;
}

const CSS = `
.rs-card{position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top));transform:translateX(-50%);z-index:7;min-width:min(340px,88vw);max-width:92vw;
  padding:10px 18px 12px;border-radius:16px;background:rgba(26,10,16,.84);color:var(--eng-ink);border:1px solid var(--eng-line);text-align:center;
  font:14px/1.45 var(--eng-font);box-shadow:0 10px 30px rgba(0,0,0,.4);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.rs-card h2{margin:0;font:600 20px/1.2 var(--eng-serif);letter-spacing:.08em;color:#f0cf96}
.rs-card .rs-line{margin:4px 0 0}.rs-card .rs-big{font:600 26px/1.1 Georgia,serif;color:var(--eng-gold-soft);margin-top:4px}
.rs-card .rs-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 12px;margin-top:4px;font-size:12px;opacity:.9}
.rs-chip{white-space:nowrap}.rs-chip b{font-weight:600;color:#f0cf96;margin-right:4px}
.rs-bubble{position:fixed;z-index:7;transform:translate(-50%,-100%);max-width:min(300px,70vw);padding:8px 12px;border-radius:14px;background:#fffaf2;color:#3a1d26;
  font:14px/1.35 var(--eng-font);box-shadow:0 6px 18px rgba(0,0,0,.35);pointer-events:none;transition:opacity .3s}
.rs-bubble::after{content:"";position:absolute;left:50%;bottom:-7px;margin-left:-7px;border:7px solid transparent;border-bottom:0;border-top-color:#fffaf2}
.rs-bar{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:7;display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:96vw}
.rs-bar button,.rs-book button{border:1px solid var(--eng-line);border-radius:999px;min-height:44px;padding:9px 16px;background:var(--eng-surface-strong);color:var(--eng-ink);
  font:600 14px var(--eng-font);cursor:pointer;touch-action:manipulation}
.rs-bar button.gold,.rs-book button.gold{background:linear-gradient(180deg,var(--eng-gold-soft),var(--eng-gold));color:#2a1218;border-color:transparent}
.rs-bar button:disabled,.rs-book button:disabled{opacity:.45;cursor:default}
.rs-bar button:focus-visible,.rs-book button:focus-visible{outline:2px solid var(--eng-gold-soft);outline-offset:2px}
.rs-bar kbd{font:11px system-ui;opacity:.6;margin-left:6px}
body.touch .rs-bar kbd{display:none}
@media (max-width:640px){.rs-bar{gap:6px;width:96vw}.rs-bar button{flex:1 1 28%;padding:8px 6px;font-size:13px;min-height:44px}
  .rs-card{padding:6px 12px 8px;font-size:13px}.rs-card h2{font-size:17px}.rs-card .rs-big{font-size:20px}}
.rs-book{position:fixed;inset:0;z-index:8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(10,4,7,.55);padding:12px}
.rs-spread{position:relative;display:grid;grid-template-columns:1fr 1fr;width:min(880px,96vw);height:min(560px,72vh);perspective:1800px;
  border-radius:10px;box-shadow:0 24px 60px rgba(0,0,0,.6)}
.rs-page{background:linear-gradient(90deg,#efe3cf,#fbf4e6 12%,#fbf4e6 88%,#eadcc4);color:#3a1d26;padding:22px 24px;overflow:auto;font:15px/1.45 Georgia,serif}
.rs-left{border-radius:10px 0 0 10px;box-shadow:inset -14px 0 22px -14px rgba(80,40,20,.35);display:flex;flex-direction:column;align-items:center;text-align:center}
.rs-right{border-radius:0 10px 10px 0;box-shadow:inset 14px 0 22px -14px rgba(80,40,20,.35)}
.rs-page h2{margin:0 0 4px;font:600 26px/1.15 var(--eng-serif);color:#5a0f22;letter-spacing:.04em}
.rs-page h3{margin:10px 0 2px;font:600 20px/1.2 var(--eng-serif);color:#5a0f22}
.rs-page .rs-note{margin:0 0 10px;font:13px var(--eng-font);color:#7a5a46}
.rs-art{width:min(260px,80%);aspect-ratio:1;height:auto}
.rs-items{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.rs-items button{width:100%;text-align:left;display:grid;grid-template-columns:34px 1fr;gap:2px 10px;align-items:center;border-radius:12px;min-height:56px;
  background:#fffaf0;color:#3a1d26;border:1px solid #e2cfae;font:15px Georgia,serif;padding:8px 12px}
.rs-items button span{grid-row:span 2;font-size:24px;text-align:center}.rs-items button small{font:12px var(--eng-font);color:#7a5a46}
.rs-items button[aria-pressed=true]{background:#5a0f22;color:var(--eng-ink);border-color:#5a0f22}.rs-items button[aria-pressed=true] small{color:#f0cf96}
.rs-nav{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
.rs-dots{display:flex;gap:6px}.rs-dots i{width:8px;height:8px;border-radius:50%;background:rgba(255,244,230,.35)}.rs-dots i.on{background:var(--eng-gold-soft)}
.rs-leaf{position:absolute;top:0;bottom:0;width:50%;transform-style:preserve-3d;backface-visibility:hidden;pointer-events:none;border-radius:0 10px 10px 0;overflow:hidden}
.rs-leaf.next{left:50%;transform-origin:left center;animation:rsNext .55s cubic-bezier(.4,.1,.3,1) forwards}
.rs-leaf.prev{left:0;transform-origin:right center;border-radius:10px 0 0 10px;animation:rsPrev .55s cubic-bezier(.4,.1,.3,1) forwards}
@keyframes rsNext{from{transform:rotateY(0)}to{transform:rotateY(-180deg)}}
@keyframes rsPrev{from{transform:rotateY(0)}to{transform:rotateY(180deg)}}
@media (max-width:640px){.rs-spread{grid-template-columns:1fr;grid-template-rows:auto 1fr;height:min(640px,78vh)}
  .rs-left{border-radius:10px 10px 0 0;padding:12px}.rs-right{border-radius:0 0 10px 10px}.rs-art{width:120px}.rs-left p{display:none}
  .rs-leaf{display:none}}
@media (prefers-reduced-motion:reduce){.rs-leaf{display:none}}
`;

/**
 * The `dine` activity plus everything it shows.
 * @param {{ THREE:any, scene:any, camera:any, ctx:any, gift?:any, touch?:boolean, assets?:object, rand?:()=>number, now?:()=>number }} o
 */
export function restaurantActivity(o) {
    const { THREE, scene, camera, ctx } = o, touch = !!o.touch;
    const gift = { him: o.gift?.him || 'Тэр', her: o.gift?.her || 'Тэр' };
    const make = { ...placeholders(THREE), ...(o.assets || {}) };
    const now = o.now || (() => performance.now());   // demo.html ?timescale= speeds this up for automated checks
    let frame = null, mine = null, theirs = null, ui = null, props = null, book = null;
    let since = now(), said = new Set(), fill = { me: 0, partner: 0 }, bites = { me: 0, partner: 0 }, gest = { me: null, partner: null };
    let clinkT = -1, outside = false, lastStep = STEP.IDLE, waiterPath = null, keys = null, chimed = false;

    const R = new Restaurant({ role: 'him', rand: o.rand, now, send: m => ctx.net?.sendShared?.(m), online: () => ctx.remote(),
        emit: (t, d) => { try { on(t, d); } catch (e) { console.error('restaurant view', e); } } });

    const who = role => role === R.role ? 'me' : 'partner';
    const roleOf = w => w === 'me' ? R.role : R.partnerRole;
    const elapsed = () => (now() - since) / 1000;

    // ------------------------------------------------------------------ machine events
    function on(t, d) {
        if (t === 'step') {
            since = now(); said.clear(); lastStep = d.step;
            if (d.step === STEP.IDLE) {
                const seated = ctx.runnerActive?.() === 'dine';
                if (d.reason && TOAST[d.reason]) ctx.say(TOAST[d.reason], 4);
                else if (seated && d.reason !== 'not_seated') ctx.say(TOAST.partner_left, 4);   // ended by the partner while we sit
                closeBook();
                if (ctx.runnerActive?.() === 'dine') ctx.finish(d.reason || 'leave');   // stand up when the dinner ends for any reason
                return;
            }
            if (d.step === 'ORDERING' && !book && !R.orders[R.role]) ctx.say(touch ? '«Цэс харах» дарж цэсээ нээнэ үү' : 'E эсвэл «Цэс харах» — цэсээ нээнэ', 5);
            if (d.step === 'ORDERS_RECORDED') closeBook();
            render();
        } else if (t === 'camera') {
            if (d.recover) { outside = false; ctx.cam.recover(!!ctx.player.seat); }
            else if (d.state === CAM.CINEMATIC_PAIR) ctx.cam.request(CAM.CINEMATIC_PAIR);
            else if (d.state === CAM.FIRST_PERSON_SEATED && !outside) ctx.cam.recover(true);
        } else if (t === 'anim') { o.onAnim?.(d.name, d.step); }
        else if (t === 'confirmed' || t === 'companion' || t === 'partner') render();
        else if (t === 'toast') { if (TOAST[d.reason]) ctx.say(TOAST[d.reason], 4); }
        else if (t === 'dine') startGesture(who(d.role), d.a);
        else if (t === 'page' || t === 'pick') drawBook();
        if (t === 'step' && d.step === 'CLINK') { clinkT = 0; chimed = false; }
    }

    // ------------------------------------------------------------------ props
    function buildProps() {
        if (props) return props;
        const g = new THREE.Group(); g.name = 'restaurant-props'; scene.add(g);
        const add = o3 => { g.add(o3); return o3; };
        props = { g, waiter: add(make.waiter()), bottle: add(make.bottle()), cart: add(make.cart()),
            menu: { me: add(make.menu()), partner: add(make.menu()) }, glass: { me: add(make.glass()), partner: add(make.glass()) },
            plates: { me: {}, partner: {} }, cache: new Map() };
        return props;
    }
    function plateFor(w, cat, id) {
        const P = props.plates[w];
        if (P[cat]?.userData.id === id) return P[cat];
        if (P[cat]) { props.g.remove(P[cat]); P[cat] = null; }
        if (!id) return null;
        const it = menuItem(id); const p = make.plate(it[4], it[1], cat === 'main' ? 1 : 0.72); p.userData.id = id;
        props.g.add(p); P[cat] = p; return p;
    }
    function setPos(o3, p, y = 0) { o3.position.set(p.x, p.y + y, p.z); }
    function waiterPoints() {
        // home: a free nav cell beside the table (first side that is free), stand: at the end of the table
        const c = frame.c, n = ctx.nav, f = frame.floorY;
        const tw = { x: frame.me.d.x * 0.35, z: frame.me.d.z * 0.35 };   // a little towards the partner: in my view while serving
        const stand = { x: c.x + frame.perp.x * LAYOUT.waiterStand + tw.x, z: c.z + frame.perp.z * LAYOUT.waiterStand + tw.z };
        let home = null;
        for (const s of [1, -1]) {
            const p = { x: c.x + frame.perp.x * LAYOUT.waiterHome * s, y: f, z: c.z + frame.perp.z * LAYOUT.waiterHome * s };
            if (!n) { home = p; break; }
            const [ix, iz] = n.toCell(p); const cell = n.probe(ix, iz, f) !== null ? [ix, iz] : n.nearestFree(ix, iz, f, 6);
            if (cell) { home = n.center(cell[0], cell[1], f); if (s < 0) { stand.x = c.x - frame.perp.x * LAYOUT.waiterStand + tw.x; stand.z = c.z - frame.perp.z * LAYOUT.waiterStand + tw.z; } break; }
        }
        home = home || { x: c.x + frame.perp.x * 2, y: f, z: c.z + frame.perp.z * 2 };
        let path = n ? n.findPath({ x: home.x, y: f, z: home.z }, { x: stand.x, y: f, z: stand.z }) : null;
        if (!path || path.length < 2) path = [home, stand];
        const segs = []; let L = 0;
        for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z); segs.push([L, d]); L += d; }
        return { home, stand, path, segs, L };
    }
    /** Waiter position on the home->table route, u in 0..1 (0 = home). */
    function along(u) {
        const W = waiterPath, t = clamp(u, 0, 1) * W.L;
        for (let i = 0; i < W.segs.length; i++) {
            const [s, d] = W.segs[i];
            if (t <= s + d || i === W.segs.length - 1) { const k = d ? (t - s) / d : 1, a = W.path[i], b = W.path[i + 1]; return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), dir: Math.atan2(b.x - a.x, b.z - a.z) }; }
        }
        return { x: W.stand.x, z: W.stand.z, dir: 0 };
    }

    /** Everything the waiter and the table show at `el` seconds into the current step. Pure, so every screen agrees. */
    function scene_(step, el) {
        const s = { w: 0, face: null, menu: { me: 'gone', partner: 'gone' }, plates: false, bottle: false, cart: null, pad: false, pour: null };
        const walk = (a, b, back) => { const u = u01(el, a, b); return back ? 1 - ease(u) : ease(u); };
        const S = s;
        switch (step) {
            case 'SEATED': break;
            case 'WAITER_APPROACH': S.w = walk(0, WAITER.walk); S.menu.me = S.menu.partner = 'tray'; break;
            case 'MENUS_DELIVERED': S.w = 1; for (const w of ['me', 'partner']) S.menu[w] = el >= WAITER.menus[roleOf(w)] ? 'table' : 'tray'; break;
            case 'ORDERING': S.w = 1; S.menu.me = S.menu.partner = 'table'; break;
            case 'ORDERS_RECORDED': S.w = 1; S.pad = el < WAITER.collect; S.menu.me = S.menu.partner = el < WAITER.collect ? 'table' : 'tray'; break;
            case 'DRINKS_POURED': {
                const P = WAITER.pour;
                S.w = el < P.fetch[0] ? 1 - ease(u01(el, 0, P.fetch[0])) : el < P.back[0] ? 0 : el < P.leave[0] ? ease(u01(el, P.back[0], P.back[1])) : 1 - ease(u01(el, P.leave[0], P.leave[1]));
                S.bottle = el >= P.fetch[1] - 1 && el < P.leave[1];
                for (const w of ['me', 'partner']) { const k = P[roleOf(w)]; if (el >= k[0] && el < k[1]) { S.pour = w; S.pt = u01(el, k[0], k[1]); } }
                break;
            }
            case 'FOOD_PREPARING': S.w = 0; break;
            case 'CART_DELIVERY': {
                const V = WAITER.serve;
                S.w = el < V.leave[0] ? ease(u01(el, 0, V.him[0])) : 1 - ease(u01(el, V.leave[0], V.leave[1]));
                S.cart = el < V.leave[1] ? S.w : null;
                S.plates = { me: el >= V[roleOf('me')][1] ? 'table' : el >= V[roleOf('me')][0] ? 'serving' : 'cart', partner: el >= V[roleOf('partner')][1] ? 'table' : el >= V[roleOf('partner')][0] ? 'serving' : 'cart' };
                break;
            }
            case 'DINING': case 'CLINK': case 'LEAVING': S.plates = { me: 'table', partner: 'table' }; break;
        }
        return s;
    }

    function startGesture(w, a) {
        if (!props) return;
        if (a === 'drink' && fill[w] <= 0.05) { if (w === 'me') ctx.say('Хундага хоосон байна'); return; }
        gest[w] = { a, t: 0 };
        if (a === 'drink') fill[w] = Math.max(0, fill[w] - 0.18); else bites[w] = Math.min(5, bites[w] + 1);
    }
    function mouth(w) {
        if (w === 'me') { const e = ctx.player.eye(), y = ctx.player.yaw; return { x: e.x + Math.sin(y) * 0.16, y: e.y - 0.1, z: e.z + Math.cos(y) * 0.16 }; }
        const c = ctx.companion.pos, s = frame.partner.d; return { x: c.x + s.x * 0.16, y: frame.floorY + LAYOUT.seatedHead, z: c.z + s.z * 0.16 };
    }

    function updateProps(dt) {
        if (!props || !frame) return;
        props.g.visible = R.active;
        if (!R.active) return;
        const step = R.step, el = elapsed(), S = scene_(step, el), W = props.waiter;
        // waiter
        const pt = along(S.w), standing = S.w >= 0.999;
        W.position.set(pt.x, frame.floorY, pt.z);
        const prev = W.userData.prev, mx = prev ? pt.x - prev.x : 0, mz = prev ? pt.z - prev.z : 0; W.userData.prev = { x: pt.x, z: pt.z };
        if (Math.hypot(mx, mz) > 1e-4) W.rotation.y = Math.atan2(mx, mz);                       // faces where he walks
        else if (standing) W.rotation.y = Math.atan2(frame.c.x - pt.x, frame.c.z - pt.z);        // faces the table while serving
        W.visible = step !== 'SEATED';
        if (W.userData.pad) W.userData.pad.visible = S.pad;
        const hand = { x: pt.x + Math.sin(W.rotation.y) * 0.32, y: frame.floorY + 1.0, z: pt.z + Math.cos(W.rotation.y) * 0.32 };
        // menus
        for (const w of ['me', 'partner']) {
            const M = props.menu[w], st = S.menu[w], P = placeOf(frame, w);
            M.visible = st !== 'gone' && !(w === 'me' && book);
            if (st === 'table') { setPos(M, P.menu, 0.01); M.rotation.set(0, Math.atan2(frame[w].d.x, frame[w].d.z), 0); }
            else if (st === 'tray') { setPos(M, hand, w === 'me' ? 0.02 : 0.04); M.rotation.set(0, W.rotation.y, 0); }
        }
        // glasses: filled by the pour, drained by drinking, raised for a sip or the toast
        for (const w of ['me', 'partner']) {
            const G = props.glass[w], P = placeOf(frame, w), o_ = R.orders[roleOf(w)];
            const filled = ['FOOD_PREPARING', 'CART_DELIVERY', 'DINING', 'CLINK', 'LEAVING'].includes(step) || (step === 'DRINKS_POURED' && (S.pour === w ? S.pt > 0.95 : el > WAITER.pour[roleOf(w)][1]));
            if (filled && fill[w] === 0 && !G.userData.poured) { fill[w] = 1; G.userData.poured = true; }
            if (S.pour === w) fill[w] = Math.max(fill[w], ease(S.pt));
            const liq = G.userData.liq; liq.visible = fill[w] > 0.01;
            if (o_ && liq.userData.drink !== o_.drink) { liq.userData.drink = o_.drink; liq.material.color.set(menuItem(o_.drink)[4]); }
            liq.scale.y = Math.max(0.001, lerp(liq.scale.y, fill[w], 1 - Math.exp(-4 * dt)));
            let p = { ...P.glass };
            const g = gest[w];
            if (g && g.a === 'drink') { const m = mouth(w), up = Math.sin(clamp(g.t / 1.6, 0, 1) * Math.PI); p = { x: lerp(p.x, m.x, up), y: lerp(p.y, m.y - 0.14, up), z: lerp(p.z, m.z, up) }; }
            if (clinkT >= 0) {
                const up = ease(u01(clinkT, 0, 1.0)) * (1 - ease(u01(clinkT, 2.4, 3.2))), s = frame[w].d;
                const meet = { x: frame.c.x - s.x * 0.045, y: frame.c.y + 0.36, z: frame.c.z - s.z * 0.045 };
                p = { x: lerp(p.x, meet.x, up), y: lerp(p.y, meet.y, up), z: lerp(p.z, meet.z, up) };
            }
            setPos(G, p);
        }
        // bottle in the waiter's hand, tipped over the glass being filled
        props.bottle.visible = S.bottle;
        if (S.bottle) { const tgt = S.pour ? placeOf(frame, S.pour).glass : hand; setPos(props.bottle, S.pour ? { x: tgt.x, y: tgt.y + 0.26, z: tgt.z } : hand); props.bottle.rotation.set(S.pour ? 2.0 * Math.sin(S.pt * Math.PI) : 0, W.rotation.y, 0); }
        // cart pushed ahead of the waiter
        props.cart.visible = S.cart != null;
        if (S.cart != null) { const cp = along(Math.max(0, S.cart)); props.cart.position.set(cp.x + Math.sin(W.rotation.y) * 0.75, frame.floorY, cp.z + Math.cos(W.rotation.y) * 0.75); props.cart.rotation.y = W.rotation.y; }
        // plates
        for (const w of ['me', 'partner']) {
            const o_ = R.orders[roleOf(w)], st = S.plates ? S.plates[w] : 'none', P = placeOf(frame, w);
            for (const cat of ['main', 'starter', 'dessert']) {
                const p = plateFor(w, cat, st !== 'none' && o_ ? o_[cat] : null); if (!p) continue;
                const off = cat === 'main' ? { a: 0, b: 0 } : cat === 'starter' ? { a: -0.2, b: 0.12 } : { a: 0.2, b: 0.12 };
                const r = frame[w].r, d = frame[w].d;
                const rest = { x: P.plate.x + r.x * off.a + d.x * off.b, y: P.plate.y + 0.002, z: P.plate.z + r.z * off.a + d.z * off.b };
                const cart = { x: props.cart.position.x, y: frame.floorY + 0.84, z: props.cart.position.z };
                const k = st === 'table' ? 1 : st === 'serving' ? ease(u01(elapsed(), WAITER.serve[roleOf(w)][0], WAITER.serve[roleOf(w)][1])) : 0;
                setPos(p, { x: lerp(cart.x, rest.x, k), y: lerp(cart.y, rest.y, k) + Math.sin(k * Math.PI) * 0.12, z: lerp(cart.z, rest.z, k) });
                if (cat === 'main') { const left = 1 - bites[w] * 0.16; p.userData.food.scale.set(left, 0.45 * left, left); p.userData.icon.visible = left > 0.4; }
            }
        }
        for (const w of ['me', 'partner']) { const g = gest[w]; if (g) { g.t += dt; if (g.t > 1.7) gest[w] = null; } }
        if (clinkT >= 0) {
            clinkT += dt;
            if (!chimed && clinkT >= 1.0) { chimed = true; ctx.audio?.play('chime', frame.c); ctx.audio?.play('heart', frame.c); ctx.say('🥂 Бидний төлөө — үүрд хамтдаа 💕', 3); }
            if (clinkT > 3.3) clinkT = -1;
        }
        bubble(step, el, W);
    }

    // ------------------------------------------------------------------ waiter speech (same lines as 3d.html)
    function line(r) { const o_ = R.orders[r]; return o_ ? `${gift[r]}: ${MENU_ORDER.filter(k => o_[k]).map(k => menuItem(o_[k])[2].toLowerCase()).join(', ')}` : ''; }
    function bubble(step, el, W) {
        const want = step === 'MENUS_DELIVERED' && el > 0.4 ? ['hi', SAY.hi(gift), 4.6]
            : step === 'ORDERING' && el < 4 ? ['menu', SAY.menu(), 4]
            : step === 'ORDERS_RECORDED' ? (el < 2.3 ? ['w1', line('him'), 2.3] : el < 4.5 ? ['w2', line('her'), 2.2] : ['ok', SAY.ok(), 2.6])
            : step === 'DRINKS_POURED' && el > WAITER.pour.him[0] - 0.4 && el < WAITER.pour.him[0] + 2.4 ? ['pour', SAY.pour(), 2.4]
            : step === 'CART_DELIVERY' && el > WAITER.serve.him[0] - 0.6 && el < WAITER.serve.him[0] + 2.2 ? ['serve', SAY.serve(), 2.6]
            : step === 'CART_DELIVERY' && el > WAITER.serve.bon && el < WAITER.serve.bon + 3 ? ['bon', SAY.bon(), 3] : null;
        const b = ui?.bubble; if (!b) return;
        if (!want || !want[1] || !W.visible) { b.style.opacity = '0'; return; }
        if (b.dataset.k !== want[0]) { b.dataset.k = want[0]; b.textContent = want[1]; }
        const v = new THREE.Vector3(W.position.x, W.position.y + 1.9, W.position.z).project(camera);
        if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { b.style.opacity = '0'; return; }
        b.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px'; b.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px'; b.style.opacity = '1';
    }

    // ------------------------------------------------------------------ HUD: status card and dining bar
    function buildUI() {
        if (ui) return ui;
        ensureTokens(); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const card = document.createElement('section'); card.className = 'rs-card eng-ui'; card.setAttribute('aria-live', 'polite'); card.hidden = true;
        card.innerHTML = '<h2>Ле Кёр</h2><p class="rs-line"></p><div class="rs-big" hidden></div><div class="rs-chips"></div>';
        const bar = document.createElement('div'); bar.className = 'rs-bar eng-ui'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Ширээний үйлдэл');
        const bub = document.createElement('div'); bub.className = 'rs-bubble eng-ui'; bub.style.opacity = '0'; bub.setAttribute('aria-live', 'polite');
        document.body.append(card, bar, bub);
        ui = { style: st, card, bar, bubble: bub, line: card.querySelector('.rs-line'), big: card.querySelector('.rs-big'), chips: card.querySelector('.rs-chips'), sig: '' };
        return ui;
    }
    function statusLine() {
        const s = R.step, me = R.role, other = R.partnerRole, el = elapsed();
        if (!R.peerOnline && !R.solo && R.active) return 'Хамтрагчийн холболт тасарсан — зөөгч таныг үйлчилж байна';
        switch (s) {
            case 'SEATED': case 'WAITER_APPROACH': return 'Зөөгч цэс авчирч байна…';
            case 'MENUS_DELIVERED': return 'Цэс ширээн дээр ирлээ';
            case 'ORDERING': return R.orders[me] ? (R.orders[other] ? 'Зөөгч захиалгыг авч байна' : `${gift[other]} сонголтоо хийж байна…`) : 'Цэсээ үзээд сонгоорой';
            case 'ORDERS_RECORDED': return '✍️ Зөөгч захиалгыг бичиж байна';
            case 'DRINKS_POURED': return '🍷 Ундаа тань ирж байна';
            case 'FOOD_PREPARING': return '👨‍🍳 Тогооч хоолыг тань бэлтгэж байна';
            case 'CART_DELIVERY': return el < WAITER.serve.her[1] ? '🛎️ Хоол тань ирж байна' : 'Сайхан хооллоорой 💕';
            case 'DINING': return 'Сайхан хооллоорой 💕';
            case 'CLINK': return '🥂 Бидний төлөө';
            case 'LEAVING': return 'Ширээнээс босож байна…';
        }
        return '';
    }
    /** Seconds until the plates are on the table, while the kitchen works. */
    function cookLeft() {
        const el = elapsed();
        if (R.step === 'FOOD_PREPARING') return DURATION.FOOD_PREPARING - el + WAITER.serve.her[1];
        if (R.step === 'CART_DELIVERY') return Math.max(0, WAITER.serve.her[1] - el);
        return 0;
    }
    function render() {
        buildUI();
        const act = R.active && ctx.runnerActive?.() === 'dine';
        ui.card.hidden = !act || !!book; ui.bar.hidden = !act || !!book;
        if (!act) { ui.bubble.style.opacity = '0'; return; }
        ui.line.textContent = statusLine();
        const left = cookLeft();
        ui.big.hidden = !(left > 0); if (left > 0) ui.big.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
        const shown = SHARED_STEPS.indexOf(R.step) >= SHARED_STEPS.indexOf('ORDERS_RECORDED');
        const chipKey = shown ? JSON.stringify(R.orders) : '';
        if (ui.chips.dataset.k !== chipKey) {
            ui.chips.dataset.k = chipKey; ui.chips.textContent = '';
            if (shown) for (const r of ['him', 'her']) {
                const o_ = R.orders[r]; if (!o_) continue;
                const c = document.createElement('span'), n = document.createElement('b'); c.className = 'rs-chip'; n.textContent = gift[r];
                const ids = MENU_ORDER.filter(k => o_[k]).map(k => menuItem(o_[k]));
                c.append(n, ids.map(it => it[1]).join(' ')); c.title = ids.map(it => it[2]).join(', '); c.setAttribute('aria-label', `${gift[r]}: ${c.title}`);
                ui.chips.append(c);
            }
        }
        const sig = [R.step, !!R.orders[R.role], fill.me > 0.05, outside, clinkT >= 0, innerWidth <= 640].join('|');
        if (sig === ui.sig) return; ui.sig = sig;
        ui.bar.textContent = '';
        const btn = (label, key, fn, cls = '', disabled = false) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.disabled = disabled;
            b.textContent = label; if (key) { const k = document.createElement('kbd'); k.textContent = key; b.append(k); }
            b.addEventListener('click', e => { e.preventDefault(); fn(); }); ui.bar.append(b); return b; };
        const s = R.step, narrow = innerWidth <= 640;
        const L = (long, short) => (narrow ? short : long);
        if ((s === 'ORDERING' || s === 'MENUS_DELIVERED') && !R.orders[R.role]) btn('📖 Цэс харах', 'E', openBook, 'gold', s !== 'ORDERING');
        if (s === 'DINING' || s === 'CLINK') {
            btn('🍽️ Идэх', 'F', () => R.gesture('eat'));
            btn('🍷 Уух', 'G', () => R.gesture('drink'), '', fill.me <= 0.05);
            btn(L('🥂 Хундага тулгах', '🥂 Тулгах'), 'E', () => R.clink(), 'gold', s === 'CLINK');
        }
        btn(outside ? L('👁️ Өөрийн нүдээр', '👁️ Нүдээр') : L('🎥 Гаднаас харах', '🎥 Гаднаас'), 'V', toggleView);
        btn(L('Ширээнээс босох', 'Босох'), 'Esc', () => leave('leave'));
    }
    function toggleView() {
        outside = !outside;
        if (outside) ctx.cam.request(CAM.CINEMATIC_PAIR); else ctx.cam.recover(true);
        render();
    }
    function leave(reason) { if (ctx.runnerActive?.() === 'dine') ctx.finish(reason); else R.leave(reason); }

    // ------------------------------------------------------------------ menu book
    function openBook() {
        if (book || R.step !== 'ORDERING' || R.orders[R.role]) return;
        buildUI();
        document.exitPointerLock?.();
        const el = document.createElement('div'); el.className = 'rs-book eng-ui'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Ле Кёр цэс');
        el.innerHTML = `<div class="rs-spread"><section class="rs-page rs-left"></section><section class="rs-page rs-right"></section></div>
          <nav class="rs-nav"><button type="button" data-k="prev">‹ Өмнөх</button><span class="rs-dots"></span><button type="button" class="gold" data-k="next">Дараах ›</button><button type="button" data-k="close">Цэсээ тавих</button></nav>`;
        document.body.appendChild(el);
        book = { el, left: el.querySelector('.rs-left'), right: el.querySelector('.rs-right'), spread: el.querySelector('.rs-spread'), dots: el.querySelector('.rs-dots'), focus: {} };
        el.querySelector('[data-k=prev]').addEventListener('click', () => turn(-1));
        el.querySelector('[data-k=next]').addEventListener('click', () => turn(1));
        el.querySelector('[data-k=close]').addEventListener('click', () => closeBook());
        let x0 = null;
        book.spread.addEventListener('pointerdown', e => { x0 = e.clientX; });
        book.spread.addEventListener('pointerup', e => { if (x0 != null && Math.abs(e.clientX - x0) > 50) turn(e.clientX < x0 ? 1 : -1); x0 = null; });
        if (R.page !== 0) R.page = 0;
        drawBook(); ctx.audio?.play('paper', frame?.c); render();
        el.querySelector('.rs-items button, [data-k=next]')?.focus();
    }
    function closeBook() {
        if (!book) return false;
        book.el.remove(); book = null; render(); return true;
    }
    function turn(d) {
        if (!book) return;
        const prevRight = book.right.cloneNode(true), prevLeft = book.left.cloneNode(true);
        if (!R.turnPage(d)) return;
        ctx.audio?.play('paper', frame?.c);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const leaf = document.createElement('div'); leaf.className = 'rs-leaf ' + (d > 0 ? 'next' : 'prev');
            const face = d > 0 ? prevRight : prevLeft; face.style.height = '100%'; leaf.append(face);
            leaf.addEventListener('animationend', () => leaf.remove(), { once: true });
            book.spread.append(leaf);
        }
    }
    function drawBook() {
        if (!book) return;
        const name = MENU_PAGES[R.page], L = book.left, Rt = book.right;
        L.textContent = ''; Rt.textContent = '';
        book.dots.textContent = ''; MENU_PAGES.forEach((_, i) => { const d = document.createElement('i'); if (i === R.page) d.className = 'on'; book.dots.append(d); });
        book.el.querySelector('[data-k=prev]').disabled = R.page === 0;
        book.el.querySelector('[data-k=next]').hidden = R.page === MENU_PAGES.length - 1;
        if (name === 'summary') {
            const h = document.createElement('h2'); h.textContent = 'Таны захиалга'; L.append(h);
            for (const k of MENU_ORDER) { const p = document.createElement('p'); const id = R.pick[k]; p.textContent = `${MENU[k].t}: ${id ? menuItem(id)[1] + ' ' + menuItem(id)[2] : '—'}`; L.append(p); }
            const h2 = document.createElement('h2'); h2.textContent = 'Захиалах уу?'; Rt.append(h2);
            const ok = !!(R.pick.main && R.pick.drink);
            const n = document.createElement('p'); n.className = 'rs-note'; n.textContent = ok ? 'Зөөгч хоёулангийн тань захиалгыг хамт авна.' : 'Үндсэн хоол болон ундаа заавал сонгоно.'; Rt.append(n);
            const b = document.createElement('button'); b.type = 'button'; b.className = 'gold'; b.textContent = 'Захиалга өгөх'; b.disabled = !ok;
            b.addEventListener('click', () => { if (R.confirm()) { ctx.audio?.play('ok', frame?.c); ctx.say('Захиалга өгөгдлөө', 2.5); closeBook(); } });
            Rt.append(b);
            return;
        }
        const cat = MENU[name], picked = R.pick[name], focus = book.focus[name] || picked || cat.items[0][0], it = menuItem(focus);
        const art = dishArt(focus); art.className = 'rs-art'; art.setAttribute('role', 'img'); art.setAttribute('aria-label', it[2]);
        const h3 = document.createElement('h3'); h3.textContent = it[2]; const p = document.createElement('p'); p.textContent = it[3];
        L.append(art, h3, p);
        const h = document.createElement('h2'); h.textContent = cat.t;
        const note = document.createElement('p'); note.className = 'rs-note'; note.textContent = cat.need ? 'Заавал нэгийг сонгоно' : 'Сонголттой — дахин дарвал болино';
        const ul = document.createElement('ul'); ul.className = 'rs-items';
        for (const [id, em, nm, desc] of cat.items) {
            const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(picked === id)); b.dataset.id = id;
            const s1 = document.createElement('span'); s1.textContent = em; const s2 = document.createElement('b'); s2.textContent = nm; const s3 = document.createElement('small'); s3.textContent = desc;
            b.append(s1, s2, s3);
            b.addEventListener('pointerenter', () => { book.focus[name] = id; const a2 = dishArt(id); a2.className = 'rs-art'; L.replaceChild(a2, L.firstChild); h3.textContent = nm; p.textContent = desc; });
            b.addEventListener('click', () => { book.focus[name] = id; R.select(name, picked === id && !cat.need ? null : id); ctx.audio?.play('soft', frame?.c); });
            li.append(b); ul.append(li);
        }
        Rt.append(h, note, ul);
    }

    // ------------------------------------------------------------------ keys while seated at the table
    function onKey(e) {
        if (e.repeat || e.target?.closest?.('input,textarea')) return;
        if (book) {
            if (e.code === 'ArrowRight') { e.preventDefault(); turn(1); } else if (e.code === 'ArrowLeft') { e.preventDefault(); turn(-1); }
            return;
        }
        if (e.code === 'KeyF') R.gesture('eat'); else if (e.code === 'KeyG') R.gesture('drink'); else if (e.code === 'KeyV') toggleView();
    }

    // ------------------------------------------------------------------ the activity
    let attempted = false;   // this page walked to a table for a shared dinner
    function seatCompanion() {
        if (ctx.remote() || !theirs) { ctx.companion.seated = false; return; }
        const t = theirs.target || theirs.position, c = ctx.companion;
        c.stop(); c.seated = true; c.pos.x = t.x; c.pos.z = t.z; c.yaw = theirs.facing; c.vel.x = c.vel.z = 0;
    }
    const activity = {
        id: 'dine', ownUI: true, label: 'ширээнд хамт суух', types: ['dine_seat'], state: PS.SITTING, camera: CAM.FIRST_PERSON_SEATED, sound: 'sit', shared: true,
        available: a => !!pairSeat(ctx.anchors, a),
        /** The partner who agreed takes the other chair of the same table. */
        resolve: (a, c, opts) => { attempted = true; return opts && opts.initiator === false ? pairSeat(c.anchors, a) || a : a; },
        /** Partner came back (page reload): the session to rejoin, while the host's dinner is still on. */
        rejoin: () => (R.active && R.host && !R.solo && R.step !== STEP.LEAVING ? R.id : null),
        rejoined: () => R.reconnect(),   // host: push a snapshot now; the guest adopts it
        enter: (a, c) => {
            mine = a; theirs = pairSeat(c.anchors, a);
            c.player.sit({ id: a.id, position: a.target || a.position, facing: a.facing, floorY: c.player.pos.y });
            c.player.pitch = -0.32; c.cam.yaw = c.player.yaw;   // a diner looks at the table, not over it
            frame = tableFrame(mine, theirs, c.player.pos.y);
            buildProps(); waiterPath = waiterPoints(); fill = { me: 0, partner: 0 }; bites = { me: 0, partner: 0 }; gest = { me: null, partner: null }; clinkT = -1;
            for (const w of ['me', 'partner']) props.glass[w].userData.poured = false;
            outside = false; seatCompanion();
            R.role = c.role();
            const solo = !c.remote(), host = solo || !!c.net?.host;
            if (host) R.begin({ id: Math.random().toString(36).slice(2, 10), host: true, solo });
            else if (!R.active) c.say('Зөөгч ирж байна…', 3);   // the guest adopts the host's session from its first snapshot
            keys = onKey; addEventListener('keydown', keys);
            render();
        },
        update: (dt) => { updateProps(dt); if (Math.floor(elapsed() * 2) !== Math.floor((elapsed() - dt) * 2)) render(); },
        exit: (a, c, why) => {
            removeEventListener('keydown', keys); keys = null;
            closeBook();
            if (R.active || R.step !== STEP.IDLE) R.leave(why === 'partner_left' || why === 'lost' ? 'lost' : 'leave');
            c.companion.seated = false; if (!c.remote()) c.companion.mode = 'follow';
            outside = false; render();
            if (props) props.g.visible = false;
            c.player.stand(); c.audio?.play('stand', c.player.pos);
        },
        /** E at the table: open the menu, or raise a toast. */
        interact: () => { if (R.step === 'ORDERING' && !R.orders[R.role]) openBook(); else if (R.step === 'DINING') R.clink(); },
        /** Esc closes the book first; otherwise the runner leaves the table. */
        back: () => closeBook(),
        prompt: () => '',   // the dining bar shows every action and its key; a second prompt would sit on top of it
    };

    return {
        activity, machine: R,
        get book() { return !!book; }, get props() { return props; }, get frame() { return frame; }, get fill() { return fill; },
        /** Every fixed step: machine timers, and the guarantees that no screen keeps a dinner nobody sits at. */
        tick() {
            R.tick();
            const seated = ctx.runnerActive?.() === 'dine';
            if (R.active && !seated && ctx.runnerPhase?.() !== 'approach') R.leave('not_seated');   // a guest whose approach failed
            if (seated && R.active) seatCompanion();                                                 // the AI takes the empty chair
        },
        onRemote(d) {
            // A host snapshot for a guest that is not walking to or sitting at the table. While the dinner is only starting,
            // the guest never made it: tell the host so it does not wait. Later (a partner who reloaded mid-dinner) stay
            // silent: the host keeps dining with the AI companion in the empty chair.
            if (d?.t === 'rs' && !R.active && !ctx.runnerActive?.()) {
                // only a page that tried to join and failed answers; a freshly loaded page stays silent and is invited back
                if (attempted && typeof d.id === 'string' && Number.isInteger(d.st) && d.st <= SHARED_STEPS.indexOf('ORDERING')) ctx.net?.sendShared?.({ t: 'rx', id: d.id });
                return false;
            }
            return R.onRemote(d);
        },
        openBook, closeBook, turn, leave, render,
        destroy() { if (props) { scene.remove(props.g); props.g.traverse(x => { x.geometry?.dispose?.(); x.material?.map?.dispose?.(); x.material?.dispose?.(); }); props = null; } ui?.card.remove(); ui?.bar.remove(); ui?.bubble.remove(); ui?.style.remove(); ui = null; closeBook(); },
    };
}
