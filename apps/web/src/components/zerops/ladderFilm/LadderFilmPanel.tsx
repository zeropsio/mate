import { useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ArrowRightIcon, CheckIcon, PauseIcon, PlayIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import { useReducedMotion } from "~/lib/reducedMotion";

import { ACTS, GAINS, OPENING_LABEL, PLACE, PRESS, SCENES, TECHNICAL_LABEL } from "./copy";
import type { ScenePlace } from "./copy";
import { FilmDrawing } from "./FilmDrawing";
import { FILM_COLORS } from "./palette";
import { FILM_DURATION, filmEmphasis, filmTrack } from "./timeline";
import "~/styles/motion-ladder-film.css";

const LADDER = ["draft", "preview", "stage", "production"] as const;
const CUE_BADGES: Record<
  ScenePlace | "merged",
  { readonly label: string; readonly press?: "accept" | "merge" | "release" }
> = {
  draft: { label: PLACE.draft },
  preview: { label: PLACE.preview, press: "accept" },
  merged: { label: "App code", press: "merge" },
  production: { label: PLACE.production, press: "release" },
};
const SCENE_CUES = {
  draft: ["draft"],
  preview: ["draft", "preview"],
  production: ["preview", "merged", "production"],
} as const satisfies Record<ScenePlace, readonly (keyof typeof CUE_BADGES)[]>;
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
      <div className="absolute inset-x-0 top-60.5 flex items-center justify-center gap-0.5 text-2xs leading-4 font-medium whitespace-nowrap text-(--lf-muted) @min-[720px]/ladder-film:top-auto @min-[720px]/ladder-film:bottom-3.25">
        {LADDER.map((place) => {
          const current = place === "stage" ? undefined : filmTrack(`place-${place}`);
          return (
            <span
              className="relative isolate inline-flex items-center gap-1.5 px-2 py-0.5"
              key={place}
            >
              {current === undefined ? (
                <Dot hollow size="sm" />
              ) : (
                <>
                  <span className="absolute inset-0 -z-10 rounded-full bg-card" style={current} />
                  <span className="grid">
                    <Dot
                      className="col-start-1 row-start-1"
                      size="sm"
                      style={{ color: "var(--lf-dim-mark)" }}
                      tone="current"
                    />
                    <Dot
                      className="col-start-1 row-start-1"
                      size="sm"
                      style={{ ...current, color: `var(--lf-${place})` }}
                      tone="current"
                    />
                  </span>
                </>
              )}
              {PLACE[place]}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function FilmCue({ place }: { readonly place: ScenePlace }) {
  const cues = SCENE_CUES[place];
  return (
    <Text className="grid w-fit" render={<div />} variant="label">
      {cues.map((cue) => {
        const { label, press } = CUE_BADGES[cue];
        const color = cue === "merged" ? "var(--lf-muted)" : `var(--lf-${cue})`;
        return (
          <span
            className="col-start-1 row-start-1 inline-flex items-center gap-1.5 justify-self-start"
            key={cue}
            style={cues.length === 1 ? undefined : filmTrack(`place-${cue}`)}
          >
            {press === undefined ? null : (
              <>
                <span
                  className="rounded-full px-1.5 py-px"
                  style={filmEmphasis(`cue-${press}-wash`)}
                >
                  {PRESS[press]}
                </span>
                <ArrowRightIcon className="size-3" />
              </>
            )}
            <span
              className="inline-flex items-center gap-1.5 rounded-full py-0.75 pe-2.5 ps-2 text-(--lf-ink)"
              style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, var(--card))` }}
            >
              {cue === "merged" ? null : <Dot size="sm" style={{ color }} tone="current" />}
              {label}
            </span>
          </span>
        );
      })}
    </Text>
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
        className="relative flex min-h-[496px] flex-col overflow-hidden text-start text-card-foreground @min-[720px]/ladder-film:h-[320px] @min-[720px]/ladder-film:min-h-0"
        data-ladder-film=""
        data-ladder-film-frame={frame}
        style={style}
      >
        <div className="z-10 order-last mt-auto flex items-center gap-2.5 px-5 pt-2 pb-1.5 @min-[720px]/ladder-film:absolute @min-[720px]/ladder-film:bottom-3.5 @min-[720px]/ladder-film:start-[calc(4.55%-4px)] @min-[720px]/ladder-film:p-0">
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
                  onClick={() => seekTo(paused ? scene.still : scene.start + 0.75)}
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

        <div
          aria-labelledby={`${panelId}-${selected.id}`}
          className="pt-70 @min-[720px]/ladder-film:pt-0"
          id={panelId}
          role="tabpanel"
        >
          <ol className="sr-only">
            {SCENES.map((scene) => (
              <li key={scene.id}>
                {scene.id === "scene-1" ? `${OPENING_LABEL}. ` : ""}
                {scene.headline} {scene.line ?? GAINS.join(" ")}
                {scene.technical === undefined ? "" : ` ${TECHNICAL_LABEL}. ${scene.technical}`}
              </li>
            ))}
          </ol>
          <div aria-hidden="true" className="pointer-events-none" key={trackKey}>
            <FilmPicture />
            <div className="grid px-6 @min-[720px]/ladder-film:absolute @min-[720px]/ladder-film:start-[4.55%] @min-[720px]/ladder-film:top-0 @min-[720px]/ladder-film:h-69 @min-[720px]/ladder-film:w-[36.82%] @min-[720px]/ladder-film:items-center @min-[720px]/ladder-film:px-0">
              {SCENES.map((scene, index) => (
                <div className="col-start-1 row-start-1" key={scene.id}>
                  <div
                    // The last copy track's end repeats the complete film. A seek or unmount
                    // cancels the track, so neither leaves scheduled work behind.
                    onAnimationEnd={index === SCENES.length - 1 ? () => seekTo(0) : undefined}
                    style={filmTrack(`scene-copy-${index + 1}`)}
                  >
                    {typeof scene.kicker === "string" ? (
                      <Text render={<div />} variant="label">
                        {scene.kicker}
                      </Text>
                    ) : (
                      <FilmCue place={scene.kicker.place} />
                    )}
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
                    {scene.technical === undefined ? null : (
                      <div className="mt-4" style={filmTrack(`technical-${index + 1}`)}>
                        <Text render={<div />} variant="label">
                          {TECHNICAL_LABEL}
                        </Text>
                        <Text className="mt-1" render={<p />} variant="note">
                          {scene.technical}
                        </Text>
                      </div>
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
