// Private cinema in the engine: the `cinema` activity, the screen in the room, the couple's memory films and the controls.
// cinema.js keeps both screens on the same film and second. Media URLs come only from the app's own media(i)
// (the gift's signed or local URLs); they are never sent to the partner, only the memory index and the time.
// The screen is a replaceable asset: pass `screen` (a placement) or name a mesh SCREEN_* in the room GLB.
import { CinemaSync, DRIFT } from './cinema.js';
import { PS } from './state.js';
import { ensureTokens } from '../ui/tokens.js';
import { CAM } from '../core/camera.js';

export const CINEMA_MSG = new Set(['cv', 'cq', 'cx']);
const IMAGE_SECONDS = 7;           // a photo memory stays on screen this long when there is no video
const DIM = 0.3;                   // light level while a film plays (the screen is unlit: MeshBasicMaterial, not tone-mapped)

/** The seat beside this one in the same row: same type, within 1.6 m, facing the same way. */
export function adjacentSeat(anchors, a) {
    if (!a) return null;
    let best = null, bd = 1.6; const t = a.target || a.position;
    for (const b of anchors) {
        if (b === a || b.type !== a.type || !/cinema/i.test(b.id)) continue;
        const u = b.target || b.position, d = Math.hypot(u.x - t.x, u.z - t.z);
        if (d < bd && Math.cos(b.facing - a.facing) > 0.8) { best = b; bd = d; }
    }
    return best;
}
/** Films of the gift: every memory with media, videos first in gift order, then photos. */
export function playlist(gift, media) {
    const v = [], p = [];
    for (let i = 0; i < 12; i++) {
        const m = media ? media(i) : null; if (!m || !m.url) continue;
        const title = gift?.frames?.[i]?.title || `Дурсамж ${i + 1}`;
        (m.type === 'video' ? v : p).push({ slot: i, kind: m.type === 'video' ? 'video' : 'image', url: m.url, title });
    }
    return v.length ? v : p;
}
const fmt = s => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

const CSS = `
.cn-bar{box-sizing:border-box;position:fixed;z-index:7;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(720px,94vw);display:grid;
  grid-template-columns:auto auto auto 1fr auto auto auto auto;gap:8px;align-items:center;padding:8px 12px;border-radius:16px;background:rgba(16,8,12,.72);
  color:var(--eng-ink);font:13px var(--eng-font);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transition:opacity .4s}
.cn-bar.quiet{opacity:.18}
.cn-bar button{min-width:40px;min-height:40px;border-radius:999px;border:0;background:rgba(255,255,255,.1);color:var(--eng-ink);font:600 15px system-ui;cursor:pointer;touch-action:manipulation}
.cn-bar button.play{background:linear-gradient(180deg,var(--eng-gold-soft),var(--eng-gold));color:#2a1218;min-width:48px}
.cn-bar button:disabled{opacity:.4;cursor:default}
.cn-bar button:focus-visible,.cn-bar input:focus-visible{outline:2px solid var(--eng-gold-soft);outline-offset:2px}
.cn-bar input[type=range]{width:100%;accent-color:var(--eng-gold);min-height:28px}
.cn-bar .cn-vol{width:80px}.cn-bar .cn-time{font-variant-numeric:tabular-nums;opacity:.8;white-space:nowrap}
.cn-title{position:fixed;z-index:7;left:50%;top:calc(16px + env(safe-area-inset-top));transform:translateX(-50%);color:var(--eng-ink);text-align:center;
  font:italic 18px/1.3 Georgia,serif;text-shadow:0 2px 8px rgba(0,0,0,.7);pointer-events:none;max-width:90vw}
.cn-title small{display:block;font:12px var(--eng-font);font-style:normal;opacity:.75;margin-top:2px}
.cn-media{position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none}
.cn-media:fullscreen{opacity:1;width:100%;height:100%;object-fit:contain;background:#000}
@media (max-width:640px){.cn-bar{grid-template-columns:auto auto auto 1fr auto;row-gap:6px}.cn-bar .cn-vol{display:none}.cn-bar .cn-time{grid-column:4}}
`;

/**
 * @param {{ THREE:any, scene:any, renderer:any, ctx:any, gift?:any, media?:(i:number)=>{type:string,url:string}|null, touch?:boolean,
 *   screen?:{x:number,y:number,z:number,yaw:number,width?:number,height?:number}, now?:()=>number }} o
 */
export function cinemaActivity(o) {
    const { THREE, scene, ctx } = o;
    const gift = { him: o.gift?.him || '', her: o.gift?.her || '' };
    let items = [], screen = null, ui = null, mine = null, theirs = null, cur = -1, img = null, imgT0 = 0, imgPaused = 0, buffering = false;
    let roomLights = null, exposure = 1, introUntil = 0, keys = null, timers = [], soundBlocked = false, quietT = 0;
    let video = null;                 // made on the first visit: a session that never goes to the cinema creates no media element

    const sync = new CinemaSync({ send: m => ctx.net?.sendShared?.(m), online: () => ctx.remote(), now: o.now,
        emit: (t, d) => { try { on(t, d); } catch (e) { console.error('cinema view', e); } } });

    function on(t, d) {
        if (t === 'state') apply(d);
        else if (t === 'left') { ctx.say('Хамтрагч кино танхимаас гарлаа — та үргэлжлүүлэн үзэж болно', 4); goSolo(d); }
        else if (t === 'partner') { if (!d.online) ctx.say('Хамтрагчийн холболт тасарсан — кино үргэлжилнэ', 4); render(); }
    }
    function goSolo(last) { sync.begin({ id: Math.random().toString(36).slice(2, 10), host: true, solo: true, items: items.length, start: last }); }

    // ------------------------------------------------------------------ the screen
    function findScreen() {
        if (o.screen) return o.screen;
        // the room's own screen: a mesh named SCREEN_*, or (palace, after static batching drops node names) the nearest mesh
        // whose material is a screen, within 25 m of the seat. Its centre comes from the world bounds (batched meshes are baked).
        const seat = mine.target || mine.position; let found = null, best = 25;
        scene.traverse(x => { if (!x.isMesh || !(/^SCREEN_/i.test(x.name) || /screen/i.test(x.material?.name || ''))) return;
            const c = new THREE.Box3().setFromObject(x).getCenter(new THREE.Vector3()), d = Math.hypot(c.x - seat.x, c.z - seat.z);
            if (d < best) { best = d; found = { x: c.x, y: c.y, z: c.z, mesh: x }; } });
        if (found) return found;
        const t = mine.target || mine.position;      // no screen in the room: one in front of the seats
        return { x: t.x + Math.sin(mine.facing) * 6, y: 2.3, z: t.z + Math.cos(mine.facing) * 6, yaw: mine.facing + Math.PI, width: 4.2, height: 2.36 };
    }
    function buildScreen() {
        const S = findScreen(), w = S.width || 4.2, h = S.height || w * 9 / 16;
        const tex = new THREE.CanvasTexture(poster(1024, 576)); if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = !S.mesh;   // a GLB mesh's UVs follow the glTF convention (no flip)
        const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
        let mesh = S.mesh;
        if (mesh) { mesh.material = mat; }
        else {
            mesh = new THREE.Group(); mesh.name = 'PLACEHOLDER_cinema_screen';
            const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.05), new THREE.MeshStandardMaterial({ color: '#1a0d12', roughness: 0.6 })); frame.position.z = -0.03; mesh.add(frame);
            mesh.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat));
            mesh.position.set(S.x, S.y, S.z); mesh.rotation.y = S.yaw; scene.add(mesh);
        }
        return { mesh, mat, poster: tex, videoTex: null, imgTex: null, placeholder: !S.mesh, flipY: !S.mesh, w, h, at: { x: S.x, y: S.y, z: S.z } };
    }
    function poster(W, H) {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
        const bg = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7); bg.addColorStop(0, '#3a1522'); bg.addColorStop(1, '#0d0508'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.textAlign = 'center'; g.fillStyle = '#f6dfae'; g.font = 'italic 64px Georgia,serif';   // literal colour: canvas cannot read CSS variables
        g.fillText(gift.him && gift.her ? `${gift.him} ♥ ${gift.her}` : 'L’AMOUR', W / 2, H / 2 - 10);
        g.fillStyle = 'rgba(255,244,230,.75)'; g.font = '28px Georgia,serif';
        g.fillText(items.length ? 'Бидний дурсамжууд' : 'Видео дурсамж хараахан алга', W / 2, H / 2 + 52);
        return c;
    }
    function showPoster() { if (screen) { screen.mat.map = screen.poster; screen.mat.needsUpdate = true; } }

    // ------------------------------------------------------------------ playback
    function load(i) {
        cur = i; const it = items[i]; img = null; buffering = false;
        if (!it) { showPoster(); return; }
        if (it.kind === 'video') {
            video.src = it.url; video.load();
            if (!screen.videoTex) { screen.videoTex = new THREE.VideoTexture(video); screen.videoTex.flipY = screen.flipY; if ('colorSpace' in screen.videoTex) screen.videoTex.colorSpace = THREE.SRGBColorSpace; }
            screen.mat.map = screen.videoTex;
        } else {
            video.removeAttribute('src'); video.load();
            new THREE.TextureLoader().load(it.url, t => { if (cur !== i) return t.dispose(); t.flipY = screen.flipY; if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; screen.imgTex?.dispose(); screen.imgTex = t; screen.mat.map = t; screen.mat.needsUpdate = true; },
                undefined, () => failed(i));
            img = { i };
        }
        screen.mat.needsUpdate = true;
    }
    function apply(st) {
        if (!screen || !items.length) { render(); return; }
        if (st.i !== cur) load(st.i);
        const it = items[cur];
        if (it.kind === 'video') {
            const seek = () => { if (Math.abs(video.currentTime - st.pos) > DRIFT) { try { video.currentTime = st.pos; } catch { /* not seekable yet */ } } };
            if (video.readyState >= 1) seek(); else video.addEventListener('loadedmetadata', seek, { once: true });
            if (st.p) playVideo(); else video.pause();
        } else { imgT0 = performance.now() - st.pos * 1000; imgPaused = st.p ? 0 : st.pos; }
        render();
    }
    function playVideo() {
        const p = video.play();
        if (p && p.catch) p.catch(() => { if (!video.muted) { video.muted = true; soundBlocked = true; video.play().catch(() => {}); render(); } });
    }
    function failed(i) {
        if (cur !== i) return;
        ctx.say(`«${items[i]?.title || 'Бичлэг'}»-ийг тоглуулж чадсангүй`, 3);
        timers.push(setTimeout(() => { if (cur === i && ctx.runnerActive?.() === 'cinema') sync.host ? sync.next() : null; }, 1500));
    }
    function ensureVideo() {
        if (video) return video;
        video = document.createElement('video'); video.className = 'cn-media'; video.playsInline = true; video.crossOrigin = 'anonymous'; video.preload = 'auto';
        video.addEventListener('error', () => { if (video.getAttribute('src')) failed(cur); });
        video.addEventListener('waiting', () => { buffering = true; render(); });
        video.addEventListener('playing', () => { buffering = false; render(); });
        video.addEventListener('canplay', () => { buffering = false; render(); });
        video.addEventListener('ended', () => sync.ended());
        return video;
    }

    // ------------------------------------------------------------------ controls
    function buildUI() {
        if (ui) return ui;
        ensureTokens(); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const bar = document.createElement('div'); bar.className = 'cn-bar eng-ui'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Кино удирдлага');
        const b = (label, aria, cls = '') => { const x = document.createElement('button'); x.type = 'button'; x.textContent = label; x.setAttribute('aria-label', aria); if (cls) x.className = cls; return x; };
        const prev = b('⏮', 'Өмнөх'), play = b('▶', 'Тоглуулах', 'play'), next = b('⏭', 'Дараах');
        const seek = document.createElement('input'); seek.type = 'range'; seek.min = '0'; seek.max = '1000'; seek.value = '0'; seek.setAttribute('aria-label', 'Хаана');
        const time = document.createElement('span'); time.className = 'cn-time';
        const vol = document.createElement('input'); vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05'; vol.value = '0.9'; vol.className = 'cn-vol'; vol.setAttribute('aria-label', 'Дууны хэмжээ');
        const full = b('⛶', 'Бүтэн дэлгэц'), exit = b('✕', 'Кино танхимаас гарах');
        bar.append(prev, play, next, seek, time, vol, full, exit);
        const title = document.createElement('div'); title.className = 'cn-title eng-ui'; title.hidden = true; title.setAttribute('aria-live', 'polite');
        document.body.append(bar, title, ensureVideo());
        prev.addEventListener('click', () => sync.prev()); next.addEventListener('click', () => sync.next());
        play.addEventListener('click', () => { if (soundBlocked) { video.muted = false; soundBlocked = false; } sync.p ? sync.pause() : sync.play(); });
        seek.addEventListener('change', () => sync.seek(Number(seek.value) / 1000 * duration()));
        vol.addEventListener('input', () => { video.volume = Number(vol.value); if (video.volume > 0 && soundBlocked) { video.muted = false; soundBlocked = false; } });
        full.addEventListener('click', () => { const el = items[cur]?.kind === 'video' ? video : null; (el?.requestFullscreen ? el.requestFullscreen() : Promise.reject()).catch(() => ctx.say('Бүтэн дэлгэц боломжгүй', 2)); });
        exit.addEventListener('click', () => ctx.finish('leave'));
        bar.addEventListener('pointermove', () => { quietT = 0; bar.classList.remove('quiet'); });
        ui = { style: st, bar, title, prev, play, next, seek, time, vol, full, exit, seeking: false };
        seek.addEventListener('pointerdown', () => { ui.seeking = true; }); seek.addEventListener('pointerup', () => { ui.seeking = false; });
        return ui;
    }
    function duration() { const it = items[cur]; return it?.kind === 'video' ? (Number.isFinite(video.duration) ? video.duration : 0) : IMAGE_SECONDS; }
    function position() { return items[cur]?.kind === 'video' ? video.currentTime : (sync.p ? (performance.now() - imgT0) / 1000 : imgPaused); }
    function render() {
        const act = ctx.runnerActive?.() === 'cinema';
        if (!ui && !act) return;
        buildUI();
        ui.bar.hidden = !act; ui.title.hidden = !act;
        if (!act) return;
        const none = !items.length;
        for (const x of [ui.prev, ui.play, ui.next, ui.seek, ui.full]) x.disabled = none;
        ui.full.disabled = none || items[cur]?.kind !== 'video';
        ui.play.textContent = sync.p ? '❚❚' : '▶'; ui.play.setAttribute('aria-label', sync.p ? 'Түр зогсоох' : 'Тоглуулах');
        const it = items[cur];
        ui.title.textContent = none ? 'Видео дурсамж хараахан алга — Студид бичлэг нэмээрэй' : it?.title || '';
        if (!none) { const sm = document.createElement('small'); sm.textContent = buffering ? 'Ачаалж байна…' : soundBlocked ? '🔇 Дуу хаалттай — ▶ эсвэл дууны товчийг дарна уу' : `${cur + 1} / ${items.length}${!ctx.remote() || sync.solo ? '' : sync.peer ? ' · хамтдаа үзэж байна' : ' · хамтрагч салсан'}`; ui.title.append(sm); }
    }
    function updateBar() {
        if (!ui || ui.bar.hidden) return;
        const d = duration(), p = Math.min(position(), d || 0);
        if (!ui.seeking) ui.seek.value = String(d ? Math.round(p / d * 1000) : 0);
        ui.time.textContent = `${fmt(p)} / ${fmt(d)}`;
    }

    // ------------------------------------------------------------------ activity
    function seatCompanion() {
        if (ctx.remote() || !theirs) { ctx.companion.seated = false; return; }
        const t = theirs.target || theirs.position, c = ctx.companion;
        c.stop(); c.seated = true; c.pos.x = t.x; c.pos.z = t.z; c.yaw = theirs.facing; c.vel.x = c.vel.z = 0;
    }
    const activity = {
        id: 'cinema', ownUI: true, label: 'хамтдаа кино үзэх', types: ['seat'], state: PS.SITTING, camera: CAM.FIRST_PERSON_SEATED, sound: 'sit', shared: true,
        rejoin: () => (sync.active && sync.host && !sync.solo ? sync.id : null),   // partner reloaded: the same film session (they ask for the state)
        available: a => /cinema/i.test(a.id) && !!adjacentSeat(ctx.anchors, a),
        resolve: (a, c, opts) => (opts && opts.initiator === false ? adjacentSeat(c.anchors, a) || a : a),
        enter: (a, c) => {
            mine = a; theirs = adjacentSeat(c.anchors, a);
            c.player.sit({ id: a.id, position: a.target || a.position, facing: a.facing, floorY: c.player.pos.y });
            items = playlist(o.gift, o.media); cur = -1; soundBlocked = false; ensureVideo().muted = false;
            screen = screen || buildScreen(); screen.poster.image = poster(1024, 576); screen.poster.needsUpdate = true; showPoster(); if (screen.placeholder) screen.mesh.visible = true;
            const t = mine.target || mine.position, dx = screen.at.x - t.x, dz = screen.at.z - t.z;
            c.player.yaw = Math.atan2(dx, dz); c.player.pitch = Math.atan2(screen.at.y - (c.player.pos.y + 1.15), Math.hypot(dx, dz)) * 0.8; c.cam.yaw = c.player.yaw;
            // the lights that dim: ambient/hemisphere and every light within 20 m of the screen (originals kept for the exit)
            roomLights = []; scene.traverse(x => { if (x.isLight && (x.isAmbientLight || x.isHemisphereLight || x.position.distanceTo(new THREE.Vector3(screen.at.x, screen.at.y, screen.at.z)) < 20)) roomLights.push([x, x.intensity]); });
            exposure = 1;
            introUntil = performance.now() + 3000; c.cam.request(CAM.CINEMATIC_PAIR);      // a moment on the couple, then the screen
            const solo = !c.remote();
            const id = solo ? Math.random().toString(36).slice(2, 10) : String(c.sharedId || '').toLowerCase();
            sync.role = c.role(); sync.begin({ id, host: solo || !!c.net?.host, solo, items: items.length });
            if (sync.host && items.length) timers.push(setTimeout(() => { if (ctx.runnerActive?.() === 'cinema' && !sync.p) sync.play(); }, 2600));
            keys = e => { if (e.code === 'Space') { e.preventDefault(); sync.p ? sync.pause() : sync.play(); } else if (e.code === 'ArrowRight') sync.seek(position() + 10); else if (e.code === 'ArrowLeft') sync.seek(position() - 10); };
            addEventListener('keydown', keys);
            render();
        },
        update: (dt) => {
            if (introUntil && performance.now() > introUntil) { introUntil = 0; if (ctx.cam.state === CAM.CINEMATIC_PAIR) ctx.cam.recover(true); }
            // the room dims while a film plays and comes back when it stops
            const want = sync.p ? DIM : 1; exposure += (want - exposure) * (1 - Math.exp(-1.6 * dt));
            if (roomLights) for (const [l, i0] of roomLights) l.intensity = i0 * exposure;
            // stay on the shared second (one side buffered, a tab slept)
            const it = items[cur];
            if (it && it.kind === 'video' && sync.p && !buffering && video.readyState >= 2 && Math.abs(video.currentTime - sync.position()) > DRIFT * 2) { try { video.currentTime = sync.position(); } catch { /* not seekable */ } }
            if (it && it.kind === 'video' && sync.p && video.paused && video.readyState >= 2 && !video.ended) playVideo();
            if (it && it.kind === 'image' && sync.p && position() >= IMAGE_SECONDS) sync.ended();
            if (sync.p) { quietT += dt; if (quietT > 3 && ui) ui.bar.classList.add('quiet'); }
            updateBar();
        },
        exit: (a, c) => {
            removeEventListener('keydown', keys); keys = null; for (const t of timers) clearTimeout(t); timers = [];
            sync.leave(); video.pause(); video.removeAttribute('src'); video.load(); cur = -1;
            if (document.fullscreenElement === video) document.exitFullscreen?.().catch(() => {});
            if (roomLights) for (const [l, i0] of roomLights) l.intensity = i0; roomLights = null; exposure = 1;
            if (screen) { showPoster(); if (screen.placeholder) screen.mesh.visible = false; }
            if (ui) ui.bar.hidden = ui.title.hidden = true;   // runnerActive() still says 'cinema' during exit, so render() cannot hide them
            c.companion.seated = false; if (!c.remote()) c.companion.mode = 'follow';
            c.player.stand(); c.audio?.play('stand', c.player.pos);
        },
        interact: () => { if (items.length) sync.p ? sync.pause() : sync.play(); },   // E: play / pause
        back: () => { if (document.fullscreenElement) { document.exitFullscreen?.().catch(() => {}); return true; } return false; },   // Esc leaves full screen first
        prompt: () => '',
    };
    return {
        activity, sync, get video() { return video; }, get items() { return items; }, get screen() { return screen; }, get exposure() { return exposure; }, get soundBlocked() { return soundBlocked; },
        tick() { sync.tick(); if (ctx.runnerActive?.() === 'cinema') seatCompanion(); },
        onRemote: d => sync.onRemote(d),
        destroy() { ui?.bar.remove(); ui?.title.remove(); ui?.style.remove(); video?.remove(); video = null; ui = null; if (screen?.placeholder) scene.remove(screen.mesh); screen = null; },
    };
}
