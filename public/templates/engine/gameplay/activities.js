// One interaction framework for every activity in the palace.
// Flow for every activity: detect -> prompt -> (consent if shared and a real partner is online) -> approach along a
// nav route -> align (turn to the anchor) -> enter (state, camera, audio, UI) -> update -> exit (cancel or done) -> recover.
// An activity is plain data + hooks; the runner owns ordering, cancellation and network sync, so no activity can leave
// the player stuck in a half state.
import { PS } from './state.js';
import { CAM } from '../core/camera.js';

/**
 * @typedef {{
 *   id: string, label: string, types: string[], state: string, camera?: string, shared?: boolean,
 *   partner?: 'follow'|'join'|'stay', sound?: string,
 *   available?: (anchor:any, ctx:any) => boolean,
 *   enter?: (anchor:any, ctx:any) => void, update?: (dt:number, anchor:any, ctx:any) => void,
 *   exit?: (anchor:any, ctx:any, reason:string) => void, focus?: (anchor:any, ctx:any) => any,
 *   resolve?: (anchor:any, ctx:any, opts:{initiator?:boolean}) => any,   // which anchor this player walks to (e.g. the other chair)
 *   interact?: (anchor:any, ctx:any) => void, back?: (anchor:any, ctx:any) => boolean, prompt?: () => string
 * }} Activity
 */
export class ActivityRunner {
    /** @param {{ ctx:any, list:Activity[] }} o  ctx: the session surface (player, st, cam, companion, nav, say, audio, net, shared) */
    constructor(o) { this.ctx = o.ctx; this.byType = new Map(); this.byId = new Map(); this.active = null; for (const a of o.list) this.register(a); }
    register(a) { this.byId.set(a.id, a); for (const t of a.types) (this.byType.get(t) || this.byType.set(t, []).get(t)).push(a); }
    /** Activities an anchor offers right now (first one is the prompt). */
    offers(anchor) { return (this.byType.get(anchor.type) || []).filter(a => !a.available || a.available(anchor, this.ctx)); }
    label(anchor) { const a = this.offers(anchor)[0]; return a ? a.label : null; }
    get busy() { return !!this.active; }

    /** Start the first offered activity on `anchor`. Shared activities with a real partner go through consent first. */
    start(anchor, id) {
        const c = this.ctx, act = id ? this.byId.get(id) : this.offers(anchor)[0];
        if (!act || this.active) return false;
        if (act.shared && c.remote()) {
            c.shared.request(act.id, { anchor: anchor.id });       // the partner sees a prompt; run() is called on agreement
            c.say(`${act.label}: хамтрагчийн зөвшөөрлийг хүлээж байна`);
            return true;
        }
        return this._approach(act, anchor);
    }
    /** Called by the consent layer once both agreed (or by start() when no consent is needed). */
    run(actId, anchorId, opts = {}) {
        const act = this.byId.get(actId), found = this.ctx.anchors.find(a => a.id === anchorId);
        const anchor = found && act?.resolve ? act.resolve(found, this.ctx, opts) : found;
        return act && anchor ? this._approach(act, anchor) : false;
    }
    _approach(act, anchor) {
        const c = this.ctx;
        if (!c.st.set(PS.APPROACHING, { activity: act.id, anchor: anchor.id })) { c.say('Одоо боломжгүй'); return false; }
        if (c.holding()) c.release(true);
        this.active = { act, anchor, phase: 'approach', t: 0 };
        c.walkRoute(anchor, () => this._enter(), () => this.cancel('moved'));
        return true;
    }
    _enter() {
        const c = this.ctx, A = this.active; if (!A) return;
        A.phase = 'active'; A.t = 0;
        c.st.set(A.act.state, { activity: A.act.id, anchor: A.anchor.id });
        if (A.act.camera) c.cam.request(A.act.camera, { focus: A.act.focus ? A.act.focus(A.anchor, c) : undefined, distance: A.act.distance });
        if (A.act.sound) c.audio?.play(A.act.sound, A.anchor.target || A.anchor.position);
        if (A.act.partner === 'join') c.partnerJoin(A.anchor); else if (A.act.partner === 'stay') c.companion.stop();
        A.act.enter?.(A.anchor, c);
        c.sendSync();
    }
    update(dt) {
        const A = this.active; if (!A) return;
        // the approach gave up (blocked, timed out, or the player walked away): never stay half-started
        if (A.phase === 'approach' && this.ctx.st.state !== PS.APPROACHING) { this.cancel('approach'); return; }
        if (A.phase === 'active') { A.t += dt; A.act.update?.(dt, A.anchor, this.ctx); }
    }
    /** Leave the activity from any phase; always ends in a valid free state and a valid camera. */
    cancel(reason = 'cancel') {
        const c = this.ctx, A = this.active; if (!A) return false;
        this.active = null;
        if (c.player.auto) c.player.auto = null;
        try { if (A.phase === 'active') A.act.exit?.(A.anchor, c, reason); }
        finally {
            const seated = !!c.player.seat && reason !== 'stand';
            if (c.player.seat && !seated) c.player.stand();
            c.cam.recover(seated); c.st.recover(seated);
            if (c.companion.mode === 'still') c.companion.mode = 'follow';
            c.sendSync();
        }
        return true;
    }
}

/** Card overlay for memories, letters, sculptures: one element, text only (never innerHTML with gift data). */
export function makeCard(doc = document) {
    const el = doc.createElement('section'); el.className = 'act-card'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-live', 'polite');
    const h = doc.createElement('h2'), meta = doc.createElement('p'), body = doc.createElement('p'), hint = doc.createElement('p');
    meta.className = 'meta'; body.className = 'body'; hint.className = 'hint'; el.append(h, meta, body, hint);
    const st = doc.createElement('style');
    st.textContent = `.act-card{position:fixed;left:50%;bottom:calc(14% + env(safe-area-inset-bottom));transform:translateX(-50%);max-width:min(560px,90vw);
      background:rgba(24,14,20,.82);color:#f7eef2;border:1px solid rgba(255,214,10,.35);border-radius:14px;padding:14px 18px;z-index:6;
      font:15px/1.5 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.45);animation:actin .35s ease-out}
      .act-card h2{margin:0 0 2px;font:600 20px/1.25 "Cormorant Garamond",Georgia,serif;letter-spacing:.02em}
      .act-card .meta{margin:0 0 8px;opacity:.75;font-size:13px}.act-card .body{margin:0;white-space:pre-wrap;max-height:40vh;overflow:auto}
      .act-card .hint{margin:8px 0 0;font-size:12px;opacity:.6}
      @keyframes actin{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}
      @media (prefers-reduced-motion:reduce){.act-card{animation:none}}`;
    doc.head.appendChild(st); doc.body.appendChild(el);
    return { el, show(title, metaText, bodyText, hintText) { h.textContent = title || ''; meta.textContent = metaText || ''; body.textContent = bodyText || ''; hint.textContent = hintText || ''; el.hidden = false; }, hide() { el.hidden = true; } };
}

/** Built-in activities. `gift` is the museum data (3d.html `data`), `media(i)` gives { type, url } or null. */
export function coreActivities({ gift = null, media = () => null, card = null, touch = false } = {}) {
    const back = touch ? '"Буцах" дарж гарна' : 'E эсвэл Esc дарж гарна';
    return [
        { id: 'sit', label: 'суух', types: ['seat', 'bench', 'dine_seat', 'portrait_model'], state: PS.SITTING, camera: CAM.FIRST_PERSON_SEATED, sound: 'sit',
          enter: (a, c) => { c.player.sit({ id: a.id, position: a.target || a.position, facing: a.facing, floorY: c.player.pos.y }); c.cam.yaw = c.player.yaw; c.cam.pitch = 0; c.partnerNear(a); },
          exit: (a, c, why) => { if (why !== 'keep') { c.player.stand(); c.audio?.play('stand', c.player.pos); } } },
        { id: 'memory', label: 'дурсамжийг харах', types: ['frame'], state: PS.INSPECTING, camera: CAM.OBJECT_INSPECT, distance: 1.9, sound: 'chime',
          focus: a => ({ ...(a.target || a.position) }),
          enter: (a, c) => {
              const f = gift?.frames?.[a.slot], m = media(a.slot);
              card?.show(f?.title || `Дурсамж ${a.slot + 1}`, f?.date || '', f?.desc || '', back);
              if (m?.type === 'video') c.media?.play(a.slot);
          },
          exit: (a, c) => { card?.hide(); c.media?.pause(a.slot); } },
        { id: 'sculpture', label: 'баримлыг харах', types: ['sculpture'], state: PS.INSPECTING, camera: CAM.OBJECT_INSPECT, distance: 2.2, sound: 'chime',
          focus: a => ({ x: (a.target || a.position).x, y: (a.target || a.position).y + 0.6, z: (a.target || a.position).z }),
          enter: (a) => { const s = gift?.sculpt?.[a.slot]; card?.show(s?.title || 'Уран баримал', s?.sub || '', s?.desc || '', back); },
          exit: () => card?.hide() },
        { id: 'letter', label: 'захидлыг унших', types: ['letter', 'letter_reader'], state: PS.INSPECTING, camera: CAM.OBJECT_INSPECT, distance: 1.4, sound: 'paper',
          focus: (a, c) => ({ x: (a.target || a.position).x, y: c.player.pos.y + 1.1, z: (a.target || a.position).z }),
          enter: () => card?.show('Хайрын захидал', gift ? `${gift.him || ''} ♥ ${gift.her || ''}` : '', gift?.letter || '', back),
          exit: () => card?.hide() },
    ];
}

/**
 * Couple activities. Waltz: both stand on the floor, then turn together around the floor centre (a slow rotating
 * box step). Each client moves only its own body; the role (lead/follow) decides the side, the shared start time
 * keeps them opposite each other. Stand-in motion until waltz_lead/waltz_follow clips exist (ER-10).
 */
export function coupleActivities({ waltzMusic = null } = {}) {
    let stop = null;
    return [
        { id: 'waltz', label: 'вальс бүжиглэх', types: ['dance_floor'], state: PS.DANCING, camera: CAM.CINEMATIC_DANCE, shared: true, partner: 'join', sound: 'ok',
          available: (a, c) => c.partnerClose(3),
          enter: (a, c) => {
              const t = a.target || a.position, f = a.facing;
              a._centre = { x: t.x + Math.sin(f) * 0.45, z: t.z + Math.cos(f) * 0.45 };
              a._start = c.clock(); c.player.lock('dance');
              stop = waltzMusic ? waltzMusic() : null;
          },
          update: (dt, a, c) => {
              const T = c.clock() - a._start, w = 0.55, th = T * w + (c.role() === 'her' ? Math.PI : 0);
              const r = 0.27 + 0.05 * Math.sin(T * 2 * Math.PI / (3 * 60 / 84));            // rise and fall in 3/4
              const p = c.player.pos; p.x = a._centre.x + Math.cos(th) * r; p.z = a._centre.z + Math.sin(th) * r;
              c.player.yaw = Math.atan2(a._centre.x - p.x, a._centre.z - p.z);                 // face the partner
              if (!c.remote()) { const q = c.companion.pos; q.x = a._centre.x - Math.cos(th) * r; q.z = a._centre.z - Math.sin(th) * r; c.companion.yaw = c.player.yaw + Math.PI; c.companion.mode = 'still'; }
              if (T > 48) c.finish('done');
          },
          exit: (a, c) => { c.player.unlock('dance'); stop?.(); stop = null; } },
    ];
}

/**
 * Place activities: piano (sit at the bench, play with keys 1-8 or the on-screen keys; the partner hears it
 * through the network), telescope (look up at the moon; shows how many days the couple has been together).
 */
export function placeActivities({ gift = null, card = null, touch = false, sky = null } = {}) {
    const SCALE = [261.6, 293.7, 329.6, 349.2, 392, 440, 493.9, 523.3];   // C major, middle C up
    let keys = null, onKey = null;
    const days = () => { const s = new Date(gift?.start || ''); return isNaN(s) ? null : Math.max(0, Math.floor((Date.now() - s) / 86400000)); };
    return [
        { id: 'piano', label: 'төгөлдөр хуур тоглох', types: ['seat'], state: PS.SITTING, camera: CAM.FIRST_PERSON_SEATED, sound: 'sit',
          available: a => /PIANO/i.test(a.id),
          enter: (a, c) => {
              c.player.sit({ id: a.id, position: a.target || a.position, facing: a.facing, floorY: c.player.pos.y });
              const play = i => { const at = a.target || a.position; c.audio?.note(SCALE[i], { x: at.x, y: at.y + 0.5, z: at.z }); c.net?.sendShared?.({ t: 'note', i }); };
              onKey = e => { const i = /^Digit([1-8])$/.exec(e.code); if (i) play(+i[1] - 1); };
              addEventListener('keydown', onKey);
              keys = document.createElement('div'); keys.className = 'piano-keys'; keys.setAttribute('aria-label', 'Төгөлдөр хуурын товчлуурууд');
              keys.style.cssText = 'position:fixed;left:50%;bottom:calc(30% + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:4px;z-index:6';
              SCALE.forEach((_, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = String(i + 1);
                  b.style.cssText = 'width:44px;height:120px;border-radius:0 0 8px 8px;border:1px solid #333;background:#fbf7ef;color:#555;font:600 13px system-ui;align-items:end;display:flex;justify-content:center;padding-bottom:8px;touch-action:none';
                  b.addEventListener('pointerdown', e => { e.preventDefault(); play(i); }); keys.appendChild(b); });
              document.body.appendChild(keys);
              card?.show('Төгөлдөр хуур', touch ? 'Товчлуурууд дээр дарж тоглоно' : '1–8 товчоор тоглоно', '', touch ? '"Буцах" дарж босно' : 'E эсвэл Esc дарж босно');
          },
          exit: (a, c) => { removeEventListener('keydown', onKey); keys?.remove(); keys = null; card?.hide(); c.player.stand(); } },
        { id: 'telescope', label: 'дурангаар харах', types: ['telescope'], state: PS.INSPECTING, camera: CAM.FIRST_PERSON_INTERACTION, sound: 'chime',
          focus: (a, c) => { const m = sky?.moonDir || { x: 0.3, y: 0.8, z: -0.5 }, p = c.player.pos; return { x: p.x + m.x * 60, y: p.y + 1.6 + m.y * 60, z: p.z + m.z * 60 }; },
          enter: () => { const d = days(); card?.show('Сар', d != null ? `Та хоёр хамтдаа ${d} өдөр` : '', 'Энэ сар та хоёрын анх уулзсан шөнийнхтэй адилхан гэрэлтэж байна.', touch ? '"Буцах" дарж гарна' : 'E эсвэл Esc дарж гарна'); },
          exit: () => card?.hide() },
    ];
}
