import { Fragment, useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CheckIcon, PauseIcon, PlayIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { useReducedMotion } from "~/lib/reducedMotion";

import { ACTS, GAINS, PLACE, PRESS, SCENES } from "./copy";
import { FilmDrawing } from "./FilmDrawing";
import { FILM_COLORS } from "./palette";
import { FILM_DURATION, filmEmphasis, filmTrack } from "./timeline";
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
const MID_HIGHLIGHT = 44.32;

type Frame = (typeof SCENES)[number]["id"] | "mid-highlight" | "reduced-motion";

function FilmPicture() {
  return (
    <div className="absolute inset-x-0 top-0 h-67 bg-(--lf-ground) @min-[720px]/ladder-film:start-[44.55%] @min-[720px]/ladder-film:h-full">
      {(["draft", "preview", "production"] as const).map((place) => (
        <div
          className="absolute inset-0"
          key={place}
          style={{
            ...filmTrack(`ground-${place}`),
            backgroundColor: `color-mix(in srgb, var(--lf-${place}) 14%, var(--card))`,
          }}
        />
      ))}
      <FilmDrawing />
      <div className="absolute inset-x-0 top-60.5 flex items-center justify-center text-3xs leading-4 font-medium whitespace-nowrap @min-[720px]/ladder-film:top-auto @min-[720px]/ladder-film:bottom-3.25 @min-[720px]/ladder-film:text-2xs">
        {LADDER.map(({ place, press }, index) => (
          <Fragment key={place}>
            {press === null ? null : (
              <span
                className="inline-flex items-center gap-px text-3xs font-normal text-(--lf-quiet) before:h-px before:w-0.75 before:bg-(--lf-dim-mark) after:h-px after:w-0.75 after:bg-(--lf-dim-mark) @min-[720px]/ladder-film:gap-0.5 @min-[720px]/ladder-film:before:w-1.5 @min-[720px]/ladder-film:after:w-1.5"
                style={filmTrack(`ladder-press-${index}`)}
              >
                <span
                  className="rounded-full px-0.5 py-px @min-[720px]/ladder-film:px-1"
                  style={filmEmphasis(`ladder-wash-${index}`)}
                >
                  {press}
                </span>
              </span>
            )}
            {place === "stage" ? (
              <span className="inline-flex items-center gap-1 px-px py-0.5 font-normal text-(--lf-quiet) @min-[720px]/ladder-film:px-1.25">
                <span className="size-[7px] rounded-full border border-dashed border-(--lf-quiet)" />
                {PLACE.stage}
                <span className="hidden text-3xs @min-[720px]/ladder-film:inline">optional</span>
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-full px-1.25 py-0.5 text-(--lf-quiet) @min-[720px]/ladder-film:gap-1.25 @min-[720px]/ladder-film:px-2"
                style={filmTrack(`ladder-name-${index + 1}`)}
              >
                <svg aria-hidden="true" className="shrink-0 overflow-visible" height="7" width="7">
                  <circle
                    cx="3.5"
                    cy="3.5"
                    fill="var(--lf-dim-mark)"
                    r="3.5"
                    style={filmTrack(`ladder-mark-${index + 1}`)}
                  />
                  <circle
                    cx="3.5"
                    cy="3.5"
                    fill="none"
                    opacity="0"
                    r="4.25"
                    stroke={`var(--lf-${place})`}
                    strokeWidth="1.5"
                    style={filmEmphasis(`ladder-ring-${index + 1}`, "center")}
                  />
                </svg>
                {PLACE[place]}
              </span>
            )}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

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
      frame === "mid-highlight"
        ? MID_HIGHLIGHT
        : frame === undefined
          ? elapsed % FILM_DURATION
          : (SCENES.find((scene) => scene.id === frame)?.start ?? 0),
    revision: 0,
  }));
  const selected = SCENES.findLast((scene) => scene.start <= seek.seconds) ?? SCENES[0];
  const emphasize = frame === "mid-highlight" && seek.revision === 0 && !prefersReducedMotion;
  const seconds = held && !emphasize ? selected.still : seek.seconds;
  // Recreate just the animated layers on a seek. The focused tab and the panel stay mounted.
  const trackKey = `${seek.revision}-${held}`;
  const panelId = useId();
  const style = {
    ...FILM_COLORS,
    "--lf-delay": `-${seconds}s`,
    "--lf-play-state": held || paused ? "paused" : "running",
    "--lf-emphasis": held && !emphasize ? "none" : undefined,
  } as CSSProperties;

  function seekTo(seconds: number) {
    setSeek((current) => ({ seconds, revision: current.revision + 1 }));
  }

  return (
    <div className="mx-auto w-full max-w-[55rem] min-w-0 flex-none @container/ladder-film">
      <section
        aria-label="How work flows in Mate"
        className="relative h-[496px] overflow-hidden text-start text-card-foreground @min-[720px]/ladder-film:h-[320px]"
        data-ladder-film=""
        data-ladder-film-frame={frame}
        style={style}
      >
        <div className="absolute end-3.5 bottom-1.5 start-5 z-10 flex items-center gap-2.5 @min-[720px]/ladder-film:end-auto @min-[720px]/ladder-film:bottom-3.5 @min-[720px]/ladder-film:start-[calc(4.55%-4px)]">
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
            <FilmPicture />
            <div className="absolute inset-x-6 top-70 @min-[720px]/ladder-film:end-auto @min-[720px]/ladder-film:start-[4.55%] @min-[720px]/ladder-film:top-0 @min-[720px]/ladder-film:h-69 @min-[720px]/ladder-film:w-[36.82%]">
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
                    <Text render={<div />} variant="label">
                      {scene.place === undefined ? (
                        scene.kicker
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full py-0.75 pe-2.5 ps-2 text-(--lf-ink)"
                          style={{
                            backgroundColor: `color-mix(in srgb, var(--lf-${scene.place}) 22%, var(--card))`,
                          }}
                        >
                          <span
                            className="size-[7px] shrink-0 rounded-full"
                            style={{ backgroundColor: `var(--lf-${scene.place})` }}
                          />
                          {scene.kicker}
                        </span>
                      )}
                    </Text>
                    <h3 className="mt-1.5 text-title leading-6.5 font-semibold tracking-tight @min-[720px]/ladder-film:mt-2 @min-[720px]/ladder-film:text-display @min-[720px]/ladder-film:leading-7.5">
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
                        className="mt-2 font-mono text-2xs leading-4 tracking-tight text-(--lf-developer) @min-[720px]/ladder-film:mt-2.5 @min-[720px]/ladder-film:leading-4.25"
                        style={filmTrack(`scene-developer-${index + 1}`)}
                      >
                        {scene.developer}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
