/**
 * The open design on its canvas, and as it was: a person looks at an earlier state in its place,
 * brings that back, or goes back to now. What stands on the canvas stays until what was asked for
 * stands whole behind it, so the canvas changes once. The design itself keeps its session meanwhile
 * (its view, what is selected, its undo), so back to now is the canvas they left.
 */
import { MANIFEST_FILE, readManifest, withNotesOf } from "@t3tools/shared/design/format";
import { failureWords } from "@t3tools/shared/failureWords";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";

import { backToNow } from "../canvas/canvasFocus";
import type { DesignSessionStore, LookedView } from "../designSession";
import { lookingAt } from "../people/RoomMarks";
import { HistoryCard, HistoryStands, historyStanding } from "../history/HistoryCard";
import { handsSince, stepOfLook } from "../history/historyRows";
import type { DesignLibrary, DesignSource } from "../source";
import { PastLine, pastShortWords, pastWords } from "./DesignPast";
import { DrawnDesign, type DrawnDesignProps } from "./DrawnDesign";

/** A sitting of the design's history as it is looked at. */
export interface PastState {
  readonly id: string;
  /** ISO time it was last drawn at. */
  readonly at: string;
}

interface Then {
  readonly state: PastState;
  readonly source: DesignSource;
  /** What the design's screens measured as it was read: about what they measured then. */
  readonly heights?: ReadonlyMap<string, number>;
}

/**
 * What the canvas shows, `now` or an earlier state, and what was asked to take its place: first
 * read (no `source` yet), then drawn out of sight.
 */
export interface Looking {
  readonly shows: "now" | Then;
  readonly next: "now" | Then | Pick<Then, "state"> | null;
}

const NOW: Looking = { shows: "now", next: null };
const nothing = () => undefined;

const asked = ({ shows, next }: Looking) => next ?? shows;
const isRead = (one: Then | Pick<Then, "state">): one is Then => "source" in one;
/** What is drawn behind what stands, once there is something to draw. */
const behind = ({ next }: Looking): "now" | Then | null =>
  next !== null && (next === "now" || isRead(next)) ? next : null;
const idOf = (one: "now" | Pick<Then, "state">) => (one === "now" ? "now" : one.state.id);

interface LookedAtProps extends Omit<DrawnDesignProps, "past" | "heights" | "onStands"> {
  readonly now: number;
  /** Whose work went in after a state, by name: bringing it back takes that along. */
  readonly since?: ((id: string) => ReadonlyArray<string>) | undefined;
  /** What happened to the design, for the card that lists it; absent: no card. */
  readonly history?: ComponentProps<typeof HistoryCard>["history"] | undefined;
  /** The Mate's container restarts: an earlier state asked for waits for it. */
  readonly restarting?: boolean | undefined;
  /** Makes the design again what it was; answers why it could not, null once it is. */
  readonly onBringBack: (id: string) => Promise<string | null>;
}

/** The canvas as `looking` says: the design, or an earlier state of it under the line saying so. */
export function DesignLookedAt({
  looking,
  onLook,
  onStands,
  now,
  history,
  restarting = false,
  since,
  onBringBack,
  ...drawn
}: LookedAtProps & {
  readonly looking: Looking;
  readonly onLook: (state: PastState | null) => void;
  /** What was asked for stands behind what stood: it takes its place. */
  readonly onStands?: (() => void) | undefined;
}) {
  const { source } = drawn;
  const wanted = asked(looking);
  /** The line says what was asked for; going back to now, what still stands meanwhile. */
  const said = wanted !== "now" ? wanted : looking.shows === "now" ? null : looking.shows;
  const reading = looking.next !== null && wanted !== "now";
  const words =
    said === null
      ? null
      : pastWords({
          at: said.state.at,
          now,
          reading,
          waitsFor:
            restarting || source.state === "away"
              ? `${drawn.mate ?? "The Mate"} is ${restarting ? "restarting" : "away"}`
              : undefined,
        });
  const homeless = said !== null && isRead(said) ? notesWithoutPage(source, said.source) : 0;
  // Whose work bringing it back takes along: a saved state's from the project, a step's from the
  // session's own steps after it.
  const sinceThen = (id: string) => {
    const step = stepOfLook(id);
    if (step === undefined) return since?.(id);
    const steps = drawn.session?.getState().undo;
    return steps === undefined || history === undefined
      ? undefined
      : handsSince(steps, step, history.mate);
  };
  // While an earlier state is looked at the corner is its line, the sign inside it.
  const line =
    said === null || words === null ? undefined : (
      <PastLine
        key={said.state.id}
        leaving={wanted === "now"}
        notesWithoutPage={homeless}
        onBringBack={source.mayEdit ? () => onBringBack(said.state.id) : undefined}
        onNow={() => onLook(null)}
        reading={reading}
        since={sinceThen(said.state.id)}
        short={pastShortWords(said.state.at, now)}
        words={words}
      />
    );
  // Nothing is drawn on the design as it is under a line that says it is being read as it was.
  const plain = looking.shows === "now" && looking.next === null;
  // A look is only a look: ⌘Z and ⇧⌘Z under it bring the design back to now and do nothing else,
  // nothing changing unseen beneath it; the next one takes back.
  const looked = said !== null;
  useEffect(() => {
    if (!looked) return;
    const key = (event: KeyboardEvent) => {
      if (!backToNow(event)) return;
      event.preventDefault();
      event.stopPropagation();
      onLook(null);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [looked, onLook]);
  const present = useMemo(() => (plain ? source : { ...source, mayEdit: false }), [plain, source]);
  const canvases = [looking.shows, behind(looking)].filter((canvas) => canvas !== null);
  const { session } = drawn;
  // The history stands over every canvas shown here, and each keeps clear of it.
  const hears = useCallback((told: () => void) => session?.subscribe(told) ?? nothing, [session]);
  const listed = useSyncExternalStore(hears, () =>
    history === undefined ? null : historyStanding(session),
  );
  const foot = useSyncExternalStore(hears, () => session?.getState().insetBottom ?? 0);
  const over = useMemo(
    () => ({ card: listed === "card", foot: listed === "sheet" ? foot : 0, session }),
    [listed, foot, session],
  );
  return (
    <div className="relative min-h-0 flex-1">
      <HistoryStands value={over}>
        {canvases.map((canvas, at) => {
          const hidden = at > 0;
          const stands = hidden ? onStands : undefined;
          return (
            <div
              className={hidden ? "invisible absolute inset-0 flex" : "absolute inset-0 flex"}
              inert={hidden}
              key={idOf(canvas)}
            >
              {canvas === "now" ? (
                <DrawnDesign {...drawn} onStands={stands} past={line} source={present} />
              ) : (
                <DesignThen
                  drawn={drawn}
                  library={source.library ?? null}
                  onStands={stands}
                  past={line}
                  present={source}
                  then={canvas}
                />
              )}
            </div>
          );
        })}
      </HistoryStands>
      {session === undefined || history === undefined ? null : (
        <HistoryCard
          history={history}
          looked={wanted === "now" ? null : wanted.state.id}
          now={now}
          onLook={onLook}
          reading={reading}
          session={session}
        />
      )}
    </div>
  );
}

/** Notes on a page the design has now and did not have then: they stay without it. */
const notesWithoutPage = (now: DesignSource, then: DesignSource): number =>
  readManifest(now.files.get(MANIFEST_FILE)?.text ?? null).notes.filter(
    ({ screen }) => screen !== null && now.files.has(screen) && !then.files.has(screen),
  ).length;

/** The design as it was and as it would come back: with the notes and their pictures of now. */
function withTalk(then: DesignSource, now: DesignSource): DesignSource {
  const [was, is] = [then, now].map(({ files }) => files.get(MANIFEST_FILE)?.text ?? null);
  const text = withNotesOf(was!, is!);
  if (text === null || text === was) return then;
  const pictures = readManifest(text).notes.flatMap(({ picture }) => {
    const asset =
      picture === null || then.assets.has(picture) ? undefined : now.assets.get(picture);
    return asset === undefined ? [] : [[picture!, asset] as const];
  });
  const list = { file: MANIFEST_FILE, revision: text, text };
  return {
    ...then,
    files: new Map(then.files).set(MANIFEST_FILE, list),
    ...(pictures.length === 0 ? {} : { assets: new Map([...then.assets, ...pictures]) }),
  };
}

/** The design as it was, only to look at. */
function DesignThen(props: {
  readonly drawn: DrawnDesignProps;
  readonly then: Then;
  /** The design as it is: its notes stand on the earlier state too. */
  readonly present: DesignSource;
  /** The library it draws from today: its own state then is not known. */
  readonly library: DesignLibrary | null;
  readonly past: ReactNode;
  readonly onStands: (() => void) | undefined;
}) {
  const { library, then, present } = props;
  const source = useMemo(
    (): DesignSource => ({ ...withTalk(then.source, present), library }),
    [library, present, then],
  );
  // It stands where the person looks at now, at their zoom, to be compared with now (2.18).
  const [opensAt] = useState((): LookedView | undefined => {
    const now = props.drawn.session;
    const look = now === undefined ? null : lookingAt(now);
    return now === undefined || look === null ? undefined : { page: now.getState().page, look };
  });
  return (
    <DrawnDesign
      {...props.drawn}
      opensAt={opensAt}
      keeps={undefined}
      onBuild={undefined}
      asked={null}
      heights={then.heights}
      onAsk={undefined}
      onPoint={nothing}
      onSession={undefined}
      onStands={props.onStands}
      past={props.past}
      room={undefined}
      session={undefined}
      sign={undefined}
      source={source}
    />
  );
}

export function DesignInTime({
  readPast,
  held,
  ...props
}: Omit<LookedAtProps, "session"> & {
  /** Reads the design as it was; fails with why it could not. */
  readonly readPast: (id: string) => Promise<DesignSource>;
  /** The session the design had when it was last here: it goes on in it. */
  readonly held?: DesignSessionStore | undefined;
}) {
  const [looking, setLooking] = useState<Looking>(NOW);
  const [session, setSession] = useState<DesignSessionStore | null>(held ?? null);
  /** The same, for what a read says once it ends. */
  const standing = useRef<DesignSessionStore | null>(null);
  // A place asked for on the canvas is one in the design as it is.
  if (props.asked !== null && asked(looking) !== "now") setLooking(NOW);

  /** Asks for `wanted` in place of what stands; what stands already needs nothing. */
  const askFor = (wanted: Exclude<Looking["next"], null>) => {
    setLooking(({ shows }) => ({
      shows,
      next: idOf(shows) === idOf(wanted) ? null : wanted,
    }));
  };
  const look = (state: PastState | null) => {
    if (state === null) {
      askFor("now");
      return;
    }
    const reading = { state };
    askFor(reading);
    // A step of this sitting is made from the session's own steps, here, and written nowhere.
    const step = stepOfLook(state.id);
    if (step !== undefined) {
      const files = session?.getState().filesAt(step) ?? null;
      if (files === null) {
        askFor("now");
        session?.getState().say("That step was built on since, so it cannot be shown alone.");
        return;
      }
      const heights = session?.getState().heights;
      setLooking((current) =>
        current.next === reading
          ? {
              ...current,
              next: {
                state,
                source: { ...props.source, files, hands: [], mayEdit: false },
                ...(heights === undefined ? {} : { heights }),
              },
            }
          : current,
      );
      return;
    }
    readPast(state.id).then(
      (source) => {
        const heights = standing.current?.getState().heights;
        const next = { state, source, ...(heights === undefined ? {} : { heights }) };
        setLooking((current) => (current.next === reading ? { ...current, next } : current));
      },
      (error: unknown) => {
        setLooking((current) => (current.next === reading ? { ...current, next: null } : current));
        standing.current?.getState().say(failureWords(error, "It could not be read as it was."));
      },
    );
  };
  /** A step looked at made the design's own again: one step of the person's, undone as one. */
  const bringStepBack = (step: number | null): string | null => {
    const state = session?.getState();
    const files = state?.filesAt(step) ?? null;
    if (state === undefined || files === null)
      return "That step was built on since, so it cannot be brought back alone.";
    const write = () => {
      const now = session!.getState();
      const names = new Set([...now.files.keys(), ...files.keys()]);
      const changes = [...names].flatMap((file) => {
        const then = files.get(file)?.text ?? null;
        return (now.files.get(file)?.text ?? null) === then
          ? []
          : [{ file, apply: () => then, refused: "It could not be brought back." }];
      });
      if (changes.length > 0) now.changeDesign({ files: changes });
    };
    // The design is drawn on again once it stands as it is, out from under the line.
    if (state.mayEdit) write();
    else {
      const stop = session!.subscribe((now) => {
        if (!now.mayEdit) return;
        stop();
        write();
      });
    }
    return null;
  };
  return (
    <DesignLookedAt
      {...props}
      looking={looking}
      onBringBack={async (id) => {
        const step = stepOfLook(id);
        const why = step === undefined ? await props.onBringBack(id) : bringStepBack(step);
        if (why === null) askFor("now");
        return why;
      }}
      onLook={look}
      onSession={(store) => {
        standing.current = store;
        setSession(store);
        props.onSession?.(store);
      }}
      onStands={() => {
        setLooking((current) => {
          const shows = behind(current);
          return shows === null ? current : { shows, next: null };
        });
      }}
      session={session ?? undefined}
    />
  );
}
