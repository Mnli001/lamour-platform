// Pure helpers behind the HUD: settings (sanitised, persisted), the days-together counter, chat validation, the
// minimap projection and the guided tour order. No DOM here, so they are tested in node.

export const SETTINGS_KEY = 'lamour.engine.settings.v1';
export const DEFAULTS = Object.freeze({ quality: 'auto', motion: 'system', textScale: 1, sensitivity: 1, volume: 0.8, muted: false, minimap: true });
const QUALITIES = ['auto', 'low', 'medium', 'high'], MOTIONS = ['system', 'reduced', 'full'], SCALES = [1, 1.15, 1.3];
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

/** Any stored or user value becomes a valid settings object (unknown keys dropped). */
export function sanitizeSettings(s) {
    const o = s && typeof s === 'object' ? s : {};
    return {
        quality: QUALITIES.includes(o.quality) ? o.quality : DEFAULTS.quality,
        motion: MOTIONS.includes(o.motion) ? o.motion : DEFAULTS.motion,
        textScale: SCALES.includes(+o.textScale) ? +o.textScale : DEFAULTS.textScale,
        sensitivity: num(o.sensitivity, 0.3, 2.5, DEFAULTS.sensitivity),
        volume: num(o.volume, 0, 1, DEFAULTS.volume),
        muted: o.muted === true,
        minimap: o.minimap !== false,
    };
}
export function loadSettings(storage) { try { return sanitizeSettings(JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null')); } catch { return sanitizeSettings(null); } }
export function saveSettings(storage, s) { try { storage?.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(s))); return true; } catch { return false; } }

/** Whole days since the couple's start date (the first day is day 1), or null without a valid date. */
export function daysTogether(start, now = Date.now()) {
    const t = Date.parse(start); if (!Number.isFinite(t) || t > now) return null;
    return Math.floor((now - t) / 86400000) + 1;
}

export const CHAT_MAX = 200;
/** Quick lines (pre-written, one tap) for chat; the same channel as typed messages. */
export const QUICK_LINES = Object.freeze(['Хайртай шүү 💕', 'Наашаа ир 🙂', 'Хараач! ✨', 'Баярлалаа 🥰', 'Хамт явъя 👫', 'Үнсье 😘']);
/** Solo: the AI companion answers a few of the player's lines (it never pretends to be the real partner). */
export const COMPANION_REPLIES = Object.freeze(['Би ч гэсэн 💕', 'За, хамт явъя 🙂', 'Үнэхээр гоё юм аа ✨', 'Чамтай байхад сайхан байна 🥰']);
/** ch {t, text}: 1..200 characters of plain text after trimming; nothing else may ride along. */
export function validChat(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.t !== 'ch' || typeof d.text !== 'string') return false;
    const keys = Object.keys(d); if (keys.length !== 2) return false;
    const t = d.text.trim(); return t.length >= 1 && t.length <= CHAT_MAX && !/[\u0000-\u0008\u000b-\u001f]/.test(t);
}
export const cleanChat = s => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX) : '');

/**
 * Minimap: rooms {min:[x,z], max:[x,z]} -> a fitting transform into a size×size square with padding, north (-z) up.
 * @returns {{toMap:(x:number,z:number)=>[number,number], scale:number}}
 */
export function mapTransform(rooms, size, pad = 6) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of rooms) { x0 = Math.min(x0, r.min[0]); z0 = Math.min(z0, r.min[1]); x1 = Math.max(x1, r.max[0]); z1 = Math.max(z1, r.max[1]); }
    if (!Number.isFinite(x0)) { x0 = z0 = -1; x1 = z1 = 1; }
    const scale = (size - 2 * pad) / Math.max(x1 - x0, z1 - z0, 1e-3), ox = pad + ((size - 2 * pad) - (x1 - x0) * scale) / 2, oz = pad + ((size - 2 * pad) - (z1 - z0) * scale) / 2;
    return { scale, toMap: (x, z) => [ox + (x - x0) * scale, oz + (z - z0) * scale] };
}

/** Guided tour: the memory frames that hold something of the couple, in slot order. */
export function tourStops(anchors, gift, media) {
    return anchors.filter(a => a.type === 'frame' && Number.isInteger(a.slot) && (gift?.frames?.[a.slot]?.title || media?.(a.slot)))
        .sort((a, b) => a.slot - b.slot);
}
