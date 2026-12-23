/**
 * The open design on its canvas, and as it was: a person looks at an earlier state in its place,
 * brings that back, or goes back to now. The design itself keeps its session meanwhile (its view,
 * what is selected, its undo), so back to now is the canvas they left.
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { useMemo, useRef, useState, type ReactNode } from "react";

import type { DesignSessionStore } from "../designSession";
import type { DesignSource } from "../source";
import { PastLine } from "./DesignPast";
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
}

/** What the canvas shows. `meanwhile`: the earlier state still on it while another is read. */
export type Looking =
  | { readonly kind: "now" }
  | { readonly kind: "reading"; readonly state: PastState; readonly meanwhile: Then | null }
  | ({ readonly kind: "then" } & Then);

const NOW: Looking = { kind: "now" };
const nothing = () => undefined;

interface LookedAtProps extends Omit<DrawnDesignProps, "past" | "sign"> {
  readonly now: number;
  /** The corner's sign: `shown` is the state looked at, `onLook` looks at one, null for now. */
  readonly sign: (look: {
    readonly shown: string | null;
    readonly onLook: (state: PastState | null) => void;
  }) => ReactNode;
  /** Makes the design again what it was; answers why it could not, null once it is. */
  readonly onBringBack: (id: string) => Promise<string | null>;
}

/** The canvas as `looking` says: the design, or an earlier state of it under the line saying so. */
export function DesignLookedAt({
  looking,
  onLook,
  now,
  sign,
  onBringBack,
  ...drawn
}: LookedAtProps & {
  readonly looking: Looking;
  readonly onLook: (state: PastState | null) => void;
}) {
  const { source } = drawn;
  const then =
    looking.kind === "then" ? looking : looking.kind === "reading" ? looking.meanwhile : null;
  const { library } = source;
  const past = useMemo(
    () => (then === null ? null : { ...then.source, library: library ?? null }),
    [library, then],
  );
  // Nothing is drawn on the design as it is under a line that says it is being read as it was.
  const present = useMemo(
    () => (looking.kind === "now" ? source : { ...source, mayEdit: false }),
    [looking.kind, source],
  );
  const corner = sign({ shown: looking.kind === "now" ? null : looking.state.id, onLook });
  const line =
    looking.kind === "now" ? undefined : (
      <PastLine
        at={looking.state.at}
        key={looking.state.id}
        now={now}
        onBringBack={source.mayEdit ? () => onBringBack(looking.state.id) : undefined}
        onNow={() => onLook(null)}
        reading={looking.kind === "reading"}
      />
    );
  if (then !== null && past !== null)
    return (
      <DrawnDesign
        {...drawn}
        acts={undefined}
        asked={null}
        key={`then:${then.state.id}`}
        onAsk={undefined}
        onPoint={nothing}
        onSession={undefined}
        past={line}
        room={undefined}
        session={undefined}
        sign={corner}
        source={past}
      />
    );
  return <DrawnDesign {...drawn} key="now" past={line} sign={corner} source={present} />;
}

export function DesignInTime({
  readPast,
  ...props
}: Omit<LookedAtProps, "session"> & {
  /** Reads the design as it was; fails with why it could not. */
  readonly readPast: (id: string) => Promise<DesignSource>;
}) {
  const [looking, setLooking] = useState<Looking>(NOW);
  const [session, setSession] = useState<DesignSessionStore | null>(null);
  /** The same, for what a read says once it ends. */
  const standing = useRef<DesignSessionStore | null>(null);
  // A place asked for on the canvas is one in the design as it is.
  if (props.asked !== null && looking.kind !== "now") setLooking(NOW);

  const look = (state: PastState | null) => {
    if (state === null) {
      setLooking(NOW);
      return;
    }
    const meanwhile = looking.kind === "then" ? looking : null;
    const reading: Looking = { kind: "reading", state, meanwhile };
    setLooking(reading);
    readPast(state.id).then(
      (source) => {
        setLooking((current) => (current === reading ? { kind: "then", state, source } : current));
      },
      (error: unknown) => {
        setLooking((current) => (current === reading ? NOW : current));
        standing.current?.getState().say(failureWords(error, "It could not be read as it was."));
      },
    );
  };
  return (
    <DesignLookedAt
      {...props}
      looking={looking}
      onBringBack={async (id) => {
        const why = await props.onBringBack(id);
        if (why === null) setLooking(NOW);
        return why;
      }}
      onLook={look}
      onSession={(store) => {
        standing.current = store;
        setSession(store);
        props.onSession?.(store);
      }}
      session={session ?? undefined}
    />
  );
}
