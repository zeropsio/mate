import { Fragment, useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CheckIcon, PauseIcon, PlayIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { SeriesSwatch } from "~/components/ui/chart";
import { Text } from "~/components/ui/text";
import { useReducedMotion } from "~/lib/reducedMotion";

import { ACTS, GAINS, PLACE, PRESS, SCENES } from "./copy";
import { FilmDrawing } from "./FilmDrawing";
import { FILM_COLORS } from "./palette";
import { FILM_DURATION, filmTrack } from "./timeline";
import "~/styles/motion-ladder-film.css";

const LADDER = [
  { place: "draft", press: null },
  { place: "preview", press: PRESS.accept },
  { place: "stage", press: PRESS.merge },
  { place: "production", press: PRESS.release },
] as const;
const ACT_SCENES = ACTS.map((act) => ({
  act,
  scenes: SCENES.flatMap((scene, index) => (scene.act === act ? [{ scene, index }] : [])),
}));
const MARK_CLASS = "block size-1.5 shrink-0 rounded-full bg-(--lf-dim-mark)";

type Frame = (typeof SCENES)[number]["id"] | "reduced-motion";

function navigateDots(event: KeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const current = tabs.findIndex((tab) => tab === event.target);
  const last = tabs.length - 1;
  let next: number;
  switch (event.key) {
    case "ArrowLeft":
      next = current <= 0 ? last : current - 1;
      break;
    case "ArrowRight":
      next = current === last ? 0 : current + 1;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = last;
      break;
    default:
      return;
  }
  event.preventDefault();
  tabs[next]?.focus();
  tabs[next]?.click();
}

export function LadderFilmPanel({
  elapsed = 0,
  frame,
}: {
  readonly elapsed?: number;
  readonly frame?: Frame;
}) {
  const prefersReducedMotion = useReducedMotion();
  const held = prefersReducedMotion || frame !== undefined;
  const [paused, setPaused] = useState(false);
  const [seek, setSeek] = useState(() => ({
    seconds:
      frame === undefined
        ? elapsed % FILM_DURATION
        : (SCENES.find((scene) => scene.id === frame)?.start ?? 0),
    revision: 0,
  }));
  const selected = SCENES.findLast((scene) => scene.start <= seek.seconds) ?? SCENES[0];
  // Recreate just the animated layers on a seek. The focused tab and the panel stay mounted.
  const trackKey = `${seek.revision}-${held}`;
  const panelId = useId();
  const style = {
    ...FILM_COLORS,
    "--lf-delay": `-${held ? selected.still : seek.seconds}s`,
    "--lf-play-state": held || paused ? "paused" : "running",
  } as CSSProperties;

  function seekTo(seconds: number) {
    setSeek((current) => ({ seconds, revision: current.revision + 1 }));
  }

  return (
    <div className="mx-auto w-full max-w-[55rem] min-w-0 flex-none @container/ladder-film">
      <section
        aria-label="How work flows in Mate"
        className="relative h-[496px] overflow-hidden border-y border-border bg-card text-start text-card-foreground @min-[720px]/ladder-film:h-[320px] @min-[720px]/ladder-film:rounded-card @min-[720px]/ladder-film:border"
        data-ladder-film=""
        data-ladder-film-frame={frame}
        style={style}
      >
        <div className="absolute end-3.5 bottom-2 start-5 z-10 flex items-center gap-2.5 @min-[720px]/ladder-film:end-5 @min-[720px]/ladder-film:bottom-3.5 @min-[720px]/ladder-film:start-auto">
          {ACT_SCENES.map(({ act, scenes }) => (
            <div
              aria-label={act}
              className="flex items-center"
              key={act}
              onKeyDown={navigateDots}
              role="tablist"
            >
              {scenes.map(({ scene, index }, groupIndex) => (
                <Button
                  aria-controls={panelId}
                  aria-label={`Scene ${index + 1} of ${SCENES.length}: ${scene.headline}`}
                  aria-selected={scene === selected}
                  className="group/dot grid h-7 w-3.5 place-items-center"
                  id={`${panelId}-${scene.id}`}
                  key={scene.id}
                  onClick={() => seekTo(scene.start + 0.75)}
                  role="tab"
                  shape="round"
                  tabIndex={(selected.act === act ? scene === selected : groupIndex === 0) ? 0 : -1}
                  variant="bare"
                >
                  <span
                    aria-hidden="true"
                    className={`${MARK_CLASS} group-hover/dot:outline group-hover/dot:outline-offset-2 group-hover/dot:outline-(--lf-quiet)`}
                    key={trackKey}
                    style={filmTrack(`scene-dot-${index + 1}`)}
                  />
                </Button>
              ))}
            </div>
          ))}
          {held ? null : (
            <Button
              aria-label="Pause"
              aria-pressed={paused}
              className="ms-auto @min-[720px]/ladder-film:ms-1"
              onClick={() => setPaused((value) => !value)}
              shape="round"
              size="icon-sm"
              variant="ghost-muted"
            >
              {paused ? <PlayIcon aria-hidden="true" /> : <PauseIcon aria-hidden="true" />}
            </Button>
          )}
        </div>

        <div aria-labelledby={`${panelId}-${selected.id}`} id={panelId} role="tabpanel">
          <ol className="sr-only">
            {SCENES.map((scene) => (
              <li key={scene.id}>
                {scene.headline} {scene.line ?? GAINS.join(" ")} {scene.developer}
              </li>
            ))}
          </ol>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0" key={trackKey}>
            <div className="absolute inset-x-6 top-[272px] h-46 @min-[720px]/ladder-film:end-auto @min-[720px]/ladder-film:start-[4.55%] @min-[720px]/ladder-film:top-0 @min-[720px]/ladder-film:h-69 @min-[720px]/ladder-film:w-[37.5%]">
              {SCENES.map((scene, index) => (
                <div
                  className="absolute inset-x-0 top-0 @min-[720px]/ladder-film:top-1/2 @min-[720px]/ladder-film:-translate-y-1/2"
                  key={scene.id}
                >
                  <div
                    // The last copy track's end repeats the complete film. A seek or unmount
                    // cancels the track, so neither leaves scheduled work behind.
                    onAnimationEnd={index === SCENES.length - 1 ? () => seekTo(0) : undefined}
                    style={filmTrack(`scene-copy-${index + 1}`)}
                  >
                    <Text className="flex items-center gap-1.5" render={<div />} variant="label">
                      {scene.place === undefined ? null : (
                        <SeriesSwatch color={`var(--lf-${scene.place})`} />
                      )}
                      {scene.kicker}
                    </Text>
                    <h3 className="mt-1.5 text-title leading-tight font-semibold tracking-tight @min-[720px]/ladder-film:mt-2 @min-[720px]/ladder-film:text-display @min-[720px]/ladder-film:leading-8">
                      {scene.headline}
                    </h3>
                    {scene.line === undefined ? (
                      <ul className="mt-2 @min-[720px]/ladder-film:mt-2.5">
                        {GAINS.map((gain, gainIndex) => (
                          <li
                            className="flex items-center gap-2 text-body leading-6"
                            key={gain}
                            style={filmTrack(`gain-${gainIndex + 1}`)}
                          >
                            <CheckIcon className="size-3 shrink-0 text-muted-foreground" />
                            {gain}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Text
                        className="mt-1.5 @min-[720px]/ladder-film:mt-2"
                        render={<p />}
                        variant="description"
                      >
                        {scene.line}
                      </Text>
                    )}
                    {scene.developer === undefined ? null : (
                      <p
                        className="mt-2 font-mono text-2xs tracking-tight text-(--lf-developer) @min-[720px]/ladder-film:mt-2.5"
                        style={filmTrack(`scene-developer-${index + 1}`)}
                      >
                        {scene.developer}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <FilmDrawing />
            <div className="absolute inset-x-0 top-61 flex items-center justify-center text-2xs font-medium whitespace-nowrap @min-[720px]/ladder-film:end-auto @min-[720px]/ladder-film:bottom-5 @min-[720px]/ladder-film:start-[4.55%] @min-[720px]/ladder-film:top-auto">
              {LADDER.map(({ place, press }, index) => (
                <Fragment key={place}>
                  {press === null ? null : (
                    <span
                      className="mx-1 inline-flex items-center gap-1 text-3xs font-normal text-(--lf-quiet) before:h-px before:w-1 before:bg-border after:h-px after:w-1 after:bg-border @min-[720px]/ladder-film:mx-1.5 @min-[720px]/ladder-film:before:w-2 @min-[720px]/ladder-film:after:w-2"
                      style={filmTrack(`ladder-press-${index}`)}
                    >
                      {press}
                    </span>
                  )}
                  <span
                    className="relative inline-flex items-center gap-1 text-(--lf-quiet)"
                    style={place === "stage" ? undefined : filmTrack(`ladder-name-${index + 1}`)}
                  >
                    <span
                      className={MARK_CLASS}
                      style={place === "stage" ? undefined : filmTrack(`ladder-mark-${index + 1}`)}
                    />
                    {PLACE[place]}
                    {place === "stage" ? (
                      <span className="absolute inset-x-0 top-full text-center text-3xs leading-3 font-normal">
                        optional
                      </span>
                    ) : null}
                  </span>
                </Fragment>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
