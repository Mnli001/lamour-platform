// The couple's real characters on the session's stand-in figures: MakeHuman GLBs in the outfit the gift chose
// (look.suit / look.dress), animated from the clip library by what each body is doing. The capsules stay until both
// characters and their clips have loaded; if loading fails they simply remain (the caller logs why).
import { loadCharacter, ClipLibrary, CharacterAnimator } from '../animation/runtime.js';
import { outfitFile, OUTFIT_CREDITS } from '../contracts/character.js';
import { hideFromLocalCamera } from '../core/camera.js';
import { PS } from './state.js';

const CLIPS = ['idle', 'walk', 'run', 'sit_idle', 'hold_hand_walk', 'waltz_lead', 'waltz_follow'];
const BASE = { him: 'm1', her: 'f1' };

/** Which clip a body should play: seated, dancing, hand in hand, else walk/run/idle from its speed. */
export function clipFor({ seated, state, speed, lead }) {
    if (seated) return 'sit_idle';
    if (state === PS.DANCING) return lead ? 'waltz_lead' : 'waltz_follow';
    if (state === PS.HOLDING_HANDS && speed > 0.2) return 'hold_hand_walk';
    return null;   // locomotion
}

/** @param {{ THREE:any, loader:any, figures:{me:any, her:any}, camera:any, look?:any, localRole?:'him'|'her', chars:string, anim:string }} o */
export async function attachCharacters({ THREE, loader, figures, camera, look = {}, localRole = 'him', chars, anim }) {
    const otherRole = localRole === 'him' ? 'her' : 'him';
    const file = role => outfitFile(BASE[role], role === 'him' ? look.suit : look.dress);
    const lib = new ClipLibrary(THREE, loader);
    const [mine, theirs] = await Promise.all([
        loadCharacter(loader, chars + file(localRole)), loadCharacter(loader, chars + file(otherRole)),
        ...CLIPS.map(c => lib.add(c, anim + c + '.glb'))]);
    const bodies = [[figures.me, mine, localRole], [figures.her, theirs, otherRole]].map(([f, ch, role]) => {
        for (const m of [f.body, f.head, f.arm]) m.material.visible = false;   // the session keeps moving the figure; only the capsule hides
        f.g.add(ch.root);
        const a = new CharacterAnimator(THREE, ch, lib, BASE[role]); a.play('idle', 0);
        return { a, lead: role === 'him' };
    });
    hideFromLocalCamera(mine.meshes, camera);   // first person: your own body never fills the screen
    const credits = [file(localRole), file(otherRole)].map(f => OUTFIT_CREDITS[f]).filter(Boolean);
    if (credits.length && typeof document !== 'undefined') {   // CC-BY: the author's name shows wherever the outfit does
        const el = document.createElement('small'); el.className = 'outfit-credit'; el.textContent = 'Хувцас: ' + credits.join(' · ');
        el.style.cssText = 'position:fixed;right:8px;bottom:6px;font:11px system-ui;color:rgba(255,255,255,.75);text-shadow:0 1px 2px #000;pointer-events:none;z-index:3';
        document.body.appendChild(el);
    }
    return {
        update(dt, s) {
            const herSeated = s.online ? s.remoteState?.s === PS.SITTING : !!s.companion.seated;
            const states = [
                { seated: !!s.player.seat, state: s.st.state, speed: s.player.speed, running: s.st.state === PS.RUNNING },
                { seated: herSeated, state: s.online ? s.remoteState?.s : s.st.state, speed: s.companion.speed, running: s.companion.speed > 2.4 }];
            bodies.forEach(({ a, lead }, i) => {
                const st = states[i], clip = clipFor({ ...st, lead });
                if (clip) a.play(clip); else a.locomote(st.speed, st.running);
                a.update(dt);
            });
        },
    };
}
