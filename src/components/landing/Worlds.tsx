import { memo, useEffect, useRef, useState } from "react";
import type { Tier } from "@/lib/schema";
import { Plate, TALL } from "../NightPalace";
import { attachAndPlay, onTouch, stillsOnly } from "./Trailers";

/*
 * Every version has a world of its own on the first screen: an album by candlelight, a tree that blossoms, a palace in the snow.
 * Each is four files of one recording: live-<tier>-<shape>-dark.webp, -lit.webp, -open.mp4 (dark to lit, once) and -loop.mp4 (lit, for ever).
 * On a phone the whole world also drifts a little closer and back, so it is never still, not even where no film may play.
 * The film begins with the dark picture and ends with the lit one, and the loop begins there, so no change is ever seen.
 */
const WORLD_V = 3;
export const worldPlate = (t: Tier) => `/hero/live-${t}`;
const film = (t: Tier, part: "open" | "loop") => `/videos/live-${t}-${window.matchMedia(TALL).matches ? "tall" : "wide"}-${part}.mp4?v=${WORLD_V}`;

/** The pictures of the other worlds, fetched when the page is quiet, so a choice is answered at once. */
export function warmWorlds(tiers: Tier[]) {
  if (stillsOnly()) return;
  const shape = window.matchMedia(TALL).matches ? "tall" : "wide";
  for (const t of tiers) for (const kind of ["dark", "lit"]) new Image().src = `${worldPlate(t)}-${shape}-${kind}.webp?v=1`;
}

/** One world: dark until `lit`, then its lights come on and it goes on living. Without films the light spreads over the still. */
const World = memo(function World({ tier, lit, running, position, lazy }: { tier: Tier; lit: boolean; running: boolean; position: string; lazy: boolean }) {
  const opening = useRef<HTMLVideoElement>(null);
  const living = useRef<HTMLVideoElement>(null);
  const [films, setFilms] = useState<{ open: string; loop: string } | null>(null);
  /** the light on the still: at once where no film may play, after a moment where it does not come */
  const [plain, setPlain] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [opened, setOpened] = useState(false);
  const [alive, setAlive] = useState(false);
  /** the world is lit, by its film or without it, and its endless film may be seen */
  const toLoop = opened || plain;

  useEffect(() => {
    if (!lit) return;
    if (stillsOnly()) {
      setPlain(true);
      return;
    }
    setFilms({ open: film(tier, "open"), loop: film(tier, "loop") });
  }, [lit, tier]);

  useEffect(() => {
    if (!films || rolling || plain) return;
    const late = setTimeout(() => setPlain(true), 2600);
    return () => clearTimeout(late);
  }, [films, rolling, plain]);

  useEffect(() => {
    if (!films) return;
    const play = () => {
      const go = running && !document.hidden, first = opening.current;
      if (!toLoop && first) {
        attachAndPlay(first, films.open, 1, go, () => setPlain(true));
        first.loop = false;
      } else if (plain && first?.hasAttribute("src")) {
        // too late to open the evening: the slow network is left to the film that stays
        first.removeAttribute("src");
        first.load();
      }
      // the second film is fetched while the first one plays
      if (toLoop || rolling) attachAndPlay(living.current, films.loop, 1, go && toLoop);
    };
    // a phone that saves its battery gives its leave film by film, so one touch starts both; the second waits at its first picture
    const touched = () => {
      play();
      if (!toLoop && running) attachAndPlay(living.current, films.loop, 1, true);
    };
    if (navigator.userActivation?.isActive) touched();
    else play();
    document.addEventListener("visibilitychange", play);
    const off = onTouch(touched);
    return () => {
      document.removeEventListener("visibilitychange", play);
      off();
    };
  }, [films, running, plain, toLoop, rolling]);

  const cover = `absolute inset-0 h-full w-full object-cover ${position} on-${tier}`;
  return (
    <>
      <Plate kind="dark" plate={worldPlate(tier)} lazy={lazy} className={cover} />
      {toLoop && (
        <div className={`absolute inset-0 ${opened ? "" : "hero-lit"}`}>
          <Plate kind="lit" plate={worldPlate(tier)} className={cover} />
        </div>
      )}
      {films && (
        <>
          <video
            ref={opening}
            muted
            playsInline
            disablePictureInPicture
            onPlaying={() => setRolling(true)}
            onEnded={() => setOpened(true)}
            onError={() => setPlain(true)}
            className={`${cover} ${rolling && !plain ? "" : "opacity-0"}`}
          />
          <video
            ref={living}
            muted
            playsInline
            disablePictureInPicture
            onPlaying={(e) => {
              if (toLoop) return setAlive(true);
              e.currentTarget.pause();
              e.currentTarget.currentTime = 0;
            }}
            className={`${cover} transition-opacity duration-500 ${alive ? "opacity-100" : "opacity-0"}`}
          />
        </>
      )}
    </>
  );
});

/** The world of the chosen version. Another choice comes in over the one before, still dark, and then lights up. */
export const LiveWorld = memo(function LiveWorld({ tier, lit = true, running = true, position = "object-[50%_30%]", lazy = false }: {
  tier: Tier;
  lit?: boolean;
  running?: boolean;
  position?: string;
  lazy?: boolean;
}) {
  const [stack, setStack] = useState([{ tier, id: 0 }]);
  const top = stack[stack.length - 1];
  if (top.tier !== tier) setStack([...stack.slice(-2), { tier, id: top.id + 1 }]);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <div className="world-breathe absolute inset-0">
        {stack.map((w) => (
          <div
            key={w.id}
            className={`absolute inset-0 ${w.id ? "world-in" : ""}`}
            onAnimationEnd={(e) => e.animationName === "worldIn" && setStack((s) => s.filter((x) => x.id >= w.id))}
          >
            <World tier={w.tier} lit={lit} running={running && w.id === top.id} position={position} lazy={lazy} />
          </div>
        ))}
      </div>
    </div>
  );
});
