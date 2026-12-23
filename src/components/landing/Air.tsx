import { memo } from "react";
import { useOnScreen } from "./Trailers";

/** What drifts in the air of each world: sparks of the candles, petals of the tree, snow over the palace. Placed by number, so the server and the browser agree. */
export const Air = memo(function Air({ kind, count = 14 }: { kind: "spark" | "petal" | "snow"; count?: number }) {
  const [box, near] = useOnScreen<HTMLDivElement>(0);
  return (
    <div ref={box} data-running={near} className={`air air-${kind}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ left: `${(i * 61.8 + 7) % 100}%`, top: `${(i * 38.2 + 5) % 92}%`, animationDelay: `${-((i * 2.7) % 13)}s`, animationDuration: `${10 + ((i * 3.1) % 7)}s`, scale: `${0.6 + ((i * 0.37) % 0.8)}` }} />
      ))}
    </div>
  );
});

export const AIR = { "1d": "spark", "2d": "petal", "3d": "snow" } as const;
