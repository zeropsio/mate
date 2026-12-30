/**
 * One computer's own part of the Your computers page, under the list: what the Mate has going on
 * there right now (what runs, the app it opened, live) and what it made there (`ComputerActivity`),
 * then what it can do there (`CanDo`). A computer that is away keeps this shape: only its first row
 * says so, with the way to connect it again.
 *
 * A click on the app's window is sent as a click at a pixel of the captured window; printable keys
 * are gathered and sent as one piece of text once the person pauses. A click or typing here is the
 * person's own go-ahead, so it reaches the app even while someone works on the computer.
 */
import type {
  ComputerLines,
  ComputerMade,
  ComputerPicture,
  ComputerPress,
  ComputerRun,
  ComputerSystem,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import { clockWords, dayWords, sameDay } from "@t3tools/shared/dateWords";
import { allowWords, listedName } from "@t3tools/shared/macAccess";
import { agoWords, elapsedWords } from "@t3tools/shared/timeWords";
import {
  AppWindowIcon,
  BoxIcon,
  CirclePauseIcon,
  CircleStopIcon,
  FileVideoIcon,
  FolderIcon,
  ImageIcon,
  ClockIcon,
  DoorClosedIcon,
  MoonIcon,
  MousePointerClickIcon,
  RouteIcon,
  UsersIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { prefersReducedMotion } from "../../lib/reducedMotion";
import { useHourClock } from "../../hooks/useHourClock";
import { cn } from "../../lib/utils";
import type { DoorPresses } from "../../zerops/computerDoor";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { ExpandedImageDialog } from "../chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../chat/ExpandedImagePreview";
import { PanelGroup, PanelRows } from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { PictureFrame } from "../ui/picture-frame";
import { RealName } from "../ui/real-name";
import { Row } from "../ui/row";
import { Skeleton } from "../ui/skeleton";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "../ui/tooltip";
import {
  appPlainName,
  type DoorGives,
  givesWords,
  makeWindowInput,
  updateNeededWords,
  whenWords,
  type ComputerActed,
  type ComputerMay,
  type WindowRefusal,
} from "./computer.logic";
import { DoorRow, letIn, useDoorStands } from "./ZeropsComputerDoor";
import { LiveFrameViewer, type LiveFrameKey } from "./LiveFrameViewer";
import { ConnectSteps, READ_ONLY_KEEPS_OUT, YOURS } from "./ZeropsComputerConnect";

/** How long typing pauses before what was typed goes to the app. */
const TYPING_PAUSE_MS = 150;

/**
 * The room an open app's window and the newest picture stand in: a screen's shape, and never wider
 * than 672 px, so a wide panel does not blow a picture up past its page.
 */
const STAGE_ASPECT = 16 / 10;

/** A system as it names itself. */
export const COMPUTER_SYSTEM_NAME: Record<ComputerSystem, string> = {
  mac: "macOS",
  windows: "Windows",
  linux: "Linux",
};

/** When an away computer comes back by itself, and what is left where it does not. */
const COMES_BACK =
  "It comes back by itself when it wakes or you sign in. If it doesn't, connect it again.";

/** What a Stop leaves there: an opened app is the person's, and Windows doesn't say what a run left behind. */
const STAYS: Record<ComputerSystem, string> = {
  mac: " Apps it opened stay open.",
  windows: " What it left in the background may still run.",
  linux: "",
};

/** A key that types a character: one printable character, without a shortcut's modifier. */
function typedText(key: LiveFrameKey): string | undefined {
  return key.key.length === 1 && !key.metaKey && !key.ctrlKey ? key.key : undefined;
}

/** What a press asks of one computer. */
export type ComputerAct = (act: ComputerPress) => Promise<ComputerActed>;

/**
 * One picture made there, as the Mate answered (its `data` absent where the computer is away or the
 * picture gone), or the read failed, which the command reports itself.
 */
export type ReadPicture = (
  path: string,
) => Promise<
  { readonly kind: "read"; readonly picture: ComputerPicture } | { readonly kind: "failed" }
>;

/**
 * A part of the page that comes and goes with the work: it opens and folds over a fifth of a
 * second, with what it held drawn until it is shut, so nothing under it jumps. Two of one height
 * that trade places keep their sum, so what stands under them stays where it is. What stands when
 * the page is first drawn is simply there (`arrives` opens one that joins a list later), and
 * nothing travels for a person who asked for less motion.
 */
export function Fold({
  show,
  arrives = false,
  onGone,
  children,
}: {
  readonly show: boolean;
  /** It joins what already stands, so it opens from nothing instead of being placed. */
  readonly arrives?: boolean;
  /** Told once it has shut. */
  readonly onGone?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const [at, setAt] = useState<"gone" | "opening" | "open" | "closing">(() =>
    !show ? "gone" : arrives && !prefersReducedMotion() ? "opening" : "open",
  );
  // What it held last, drawn while it shuts.
  const [kept, setKept] = useState(children);
  if (show && kept !== children) setKept(children);
  if (show && (at === "gone" || at === "closing")) {
    setAt(prefersReducedMotion() ? "open" : "opening");
  }
  if (!show && (at === "open" || at === "opening")) {
    setAt(prefersReducedMotion() ? "gone" : "closing");
  }
  const gone = at === "gone";
  const toldGone = useEffectEvent(() => onGone?.());
  useEffect(() => {
    if (gone) toldGone();
  }, [gone]);
  if (gone) return null;
  const open = at === "open" || at === "opening";
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 transition-[grid-template-rows,opacity] duration-200 ease-out-strong",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        at === "opening" && "starting:grid-rows-[0fr] starting:opacity-0",
      )}
      inert={!open}
      onTransitionEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        setAt((now) => (now === "opening" ? "open" : now === "closing" ? "gone" : now));
      }}
    >
      {/* Clipped only while it travels: at rest a focus ring reaches past its edge. */}
      <div className={cn("min-h-0 min-w-0", at !== "open" && "overflow-hidden")}>
        {show ? children : kept}
      </div>
    </div>
  );
}

/**
 * A list's rows with the ones that just left kept in their places, marked as leaving, until their
 * fold has shut (`drop`): a row that ends folds away where it stood. A row that `joined` after the
 * list was first drawn arrives; the ones it was drawn with are placed.
 */
function useLingering<Item extends { readonly id: string }>(items: ReadonlyArray<Item>) {
  const [rows, setRows] = useState(() =>
    items.map((item) => ({ item, here: true, joined: false })),
  );
  const [last, setLast] = useState(items);
  if (last !== items) {
    setLast(items);
    setRows([
      ...rows.map((row) => {
        const now = items.find((item) => item.id === row.item.id);
        return now === undefined ? { ...row, here: false } : { ...row, item: now, here: true };
      }),
      ...items
        .filter((item) => !rows.some((row) => row.item.id === item.id))
        .map((item) => ({ item, here: true, joined: true })),
    ]);
  }
  const drop = (id: string) =>
    setRows((held) => held.filter((row) => row.here || row.item.id !== id));
  return { rows, drop };
}

/** A group of the page, 28 px under what stands before it; the room folds with it. */
export function Part({ children }: { readonly children: ReactNode }) {
  return <div className="pt-7">{children}</div>;
}

/** Something the Mate has running there: what it called it, how long so far, and its Stop. */
function RunRow({
  run,
  now,
  busy,
  refused,
  stop = "Stop",
  onStop,
}: {
  readonly run: ComputerRun;
  readonly now: number;
  readonly busy: boolean;
  /** Why the last press did not stop it. */
  readonly refused: string | undefined;
  /** What its press says: one of several ways to stop on a page that has them. */
  readonly stop?: string | undefined;
  readonly onStop: () => void;
}) {
  return (
    <Row
      control={
        <Button
          aria-busy={busy || undefined}
          aria-label={`Stop ${run.label}`}
          disabled={busy}
          onClick={onStop}
          size="sm"
          variant="secondary"
        >
          <SpinnerOver waitsFor={busy ? `Stopping ${run.label}` : undefined}>{stop}</SpinnerOver>
        </Button>
      }
      controlStays
      data-zerops-computer-run=""
      lead={
        <LogoTile>
          <Spinner aria-hidden="true" role="presentation" />
        </LogoTile>
      }
      line={
        refused ??
        `Running for ${elapsedWords(Math.max(0, now - run.startedAt), { style: "clock", notation: "units" })}`
      }
      lineWraps={refused !== undefined}
      title={run.label}
    />
  );
}

/**
 * The app the Mate opened there: its name, and what a click in its window does now. Where the
 * computer kept the last one back it says why, with the press that sends what was typed again.
 */
function AppRow({
  one,
  mateName,
  refusal,
  sending,
  onAgain,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly refusal: WindowRefusal | undefined;
  /** What was typed is on its way again. */
  readonly sending: boolean;
  readonly onAgain: () => void;
  readonly onAct: ComputerAct;
}) {
  const letting = useComputerPress(onAct, `${mateName} did not answer. Try again.`);
  const goesOn = one.goAhead !== undefined;
  const waits = one.inUse && !goesOn;
  return (
    <Row
      control={
        refusal?.typed === true ? (
          <Button
            aria-busy={sending || undefined}
            disabled={sending}
            onClick={onAgain}
            size="sm"
            variant="secondary"
          >
            <SpinnerOver waitsFor={sending ? "Sending what you typed" : undefined}>
              Send what you typed
            </SpinnerOver>
          </Button>
        ) : waits && one.takesGoAhead === true ? (
          <LetItClick letting={letting} mateName={mateName} />
        ) : undefined
      }
      data-zerops-computer-app=""
      lead={
        <LogoTile>
          <AppWindowIcon />
        </LogoTile>
      }
      line={
        one.frame === undefined
          ? `Opening on ${one.computer.name}`
          : refusal !== undefined
            ? refusal.words
            : one.inUse
              ? goesOn
                ? "Click or type in it to use it yourself."
                : (letting.refused ??
                  `${mateName}'s clicks wait while you use ${YOURS[one.computer.system]}. Yours here go through.`)
              : "Click or type in it to use it yourself."
      }
      lineWraps
      title={appPlainName(one.app ?? "")}
    />
  );
}

/**
 * The open app's window, live, in a room that never changes size: the window fits in it whole, in
 * its middle, so nothing moves when its picture arrives, when it is resized there or when another
 * app takes its place.
 */
function AppStage({
  one,
  onType,
  onPause,
  onClick,
}: {
  readonly one: ComputerView;
  readonly onType: (text: string, bounds: NonNullable<ComputerView["frame"]>["bounds"]) => void;
  /** The person paused: what they typed goes to the app. */
  readonly onPause: () => void;
  readonly onClick: (
    x: number,
    y: number,
    bounds: NonNullable<ComputerView["frame"]>["bounds"],
  ) => void;
}) {
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { frame } = one;
  const name = appPlainName(one.app ?? "");
  const where = one.computer.name;
  // A window narrower than the room stands in its middle, as tall as the room.
  const share =
    frame === undefined ? 100 : Math.min(100, (frame.width / frame.height / STAGE_ASPECT) * 100);
  return (
    <div className="max-w-2xl p-1" data-zerops-computer-window="">
      <PictureFrame
        aria-busy={frame === undefined || undefined}
        aria-label={frame === undefined ? `${name} is opening on ${where}` : undefined}
        className="flex aspect-[16/10] w-full items-center justify-center"
        render={<div />}
        size="control"
        waiting={frame === undefined}
      >
        {frame === undefined ? null : (
          <div style={{ width: `${String(share)}%` }}>
            <LiveFrameViewer
              alt={`${name} on ${where}`}
              boxClassName="relative w-full outline-ring has-focus-visible:outline-2 has-focus-visible:-outline-offset-2"
              frame={frame}
              inputDisabled={false}
              inputLabel={`${name} on ${where}: click or type to use it`}
              onKey={(kind, key) => {
                const text = typedText(key);
                if (kind !== "down" || text === undefined) return;
                onType(text, frame.bounds);
                clearTimeout(typingTimerRef.current);
                // Fires even once the panel closed, so what was typed last still reaches the app.
                typingTimerRef.current = setTimeout(onPause, TYPING_PAUSE_MS);
              }}
              onPointer={(kind, point) => {
                if (kind !== "press") return;
                clearTimeout(typingTimerRef.current);
                onClick(Math.round(point.x), Math.round(point.y), frame.bounds);
              }}
            />
          </div>
        )}
      </PictureFrame>
    </div>
  );
}

/** The open app: its row, and its window under it, which the person uses as their own. */
function OpenApp({
  one,
  mateName,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly onAct: ComputerAct;
}) {
  const [refusal, setRefusal] = useState<WindowRefusal | undefined>(undefined);
  const [sending, setSending] = useState(false);
  const [input] = useState(() => makeWindowInput(one.app ?? "", setRefusal));
  const again = () => {
    setSending(true);
    void input.flush(onAct).finally(() => setSending(false));
  };
  return (
    <>
      <AppRow
        mateName={mateName}
        onAct={onAct}
        onAgain={again}
        one={one}
        refusal={refusal}
        sending={sending}
      />
      <AppStage
        onClick={(x, y, bounds) => void input.click(onAct, x, y, bounds)}
        onPause={() => void input.flush(onAct)}
        onType={input.type}
        one={one}
      />
    </>
  );
}

/** Why a press did not go through; `unheard` where the Mate itself did not take it. */
const whyNot = ({ took, refused }: ComputerActed, unheard: string): string | undefined =>
  refused ?? (took ? undefined : unheard);

/**
 * A press its row or button waits for: busy until the Mate answered, then why it did not go through.
 * `unheard` is said where the Mate itself did not take it.
 */
export function useComputerPress(onAct: ComputerAct, unheard: string) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const run = (doing: () => Promise<ComputerActed>) => {
    setBusy(true);
    setRefused(undefined);
    void doing()
      .then((acted) => setRefused(whyNot(acted, unheard)))
      .finally(() => setBusy(false));
  };
  return { busy, refused, run, press: (act: ComputerPress) => run(() => onAct(act)) };
}

/** A computer of a system, spoken of from elsewhere, and where the connector stands on it. */
export const THERE: Record<
  ComputerSystem,
  {
    readonly called: string;
    readonly sign: ReactNode;
    /** Where the same sign lets a Mate in again. */
    readonly letIn: ReactNode;
  }
> = {
  mac: {
    called: "that Mac",
    sign: "from the Zerops Mate Connector in its menu bar",
    letIn: "from the Zerops Mate Connector in its menu bar",
  },
  windows: {
    called: "that PC",
    sign: "from the Zerops Mate Connector beside its clock",
    letIn: "from the Zerops Mate Connector beside its clock",
  },
  linux: {
    called: "that computer",
    sign: (
      <>
        with <code className="whitespace-nowrap">mate-connector lend</code> in its terminal
      </>
    ),
    letIn: (
      <>
        with <code className="whitespace-nowrap">mate-connector let-in</code> in its terminal
      </>
    ),
  },
};

/** What the person lent it for is over: since when, and where it is lent again, which is only there. */
function OverRow({
  over,
  now,
  system,
  mateName,
  stopped,
  running,
}: {
  /** 0 where the computer can't say when. */
  readonly over: number;
  readonly now: number;
  readonly system: ComputerSystem;
  readonly mateName: string;
  /** Stopped too: lending it again ends both. */
  readonly stopped: boolean;
  readonly running: boolean;
}) {
  const clock = useHourClock();
  const { called, sign } = THERE[system];
  return (
    <Row
      data-zerops-computer-over=""
      lead={
        <LogoTile>
          <ClockIcon />
        </LogoTile>
      }
      line={
        <>
          {`${stopped ? "" : "Nothing new starts there. "}Lend it again at ${called}, `}
          {sign}
          {`.${stopped ? ` That lets ${mateName} go on too.` : ""}${running ? " What runs finishes." : ""}`}
        </>
      }
      lineWraps
      title={over === 0 ? "No longer lent" : `No longer lent since ${whenWords(over, now, clock)}`}
    />
  );
}

/** The person stopped the Mate there: since when, and the press that lets it go on. */
function StoppedRow({
  stopped,
  there,
  now,
  system,
  mateName,
  onAct,
  onLetIn,
  gives,
}: {
  /** The Stop, named by when it was pressed. */
  readonly stopped: number;
  /** They pressed it at the computer itself. */
  readonly there: boolean;
  readonly now: number;
  readonly system: ComputerSystem;
  readonly mateName: string;
  readonly onAct: ComputerAct;
  /** Where the computer's door is in force this browser's signed yes ends a Stop; null: only the computer does. */
  readonly onLetIn: (() => Promise<ComputerActed>) | null | undefined;
  /** What that yes gives the Mate. */
  readonly gives: DoorGives | undefined;
}) {
  const clock = useHourClock();
  const { busy, refused, press, run } = useComputerPress(
    onAct,
    `${mateName} did not answer. Try again.`,
  );
  const at = sameDay(stopped, now)
    ? `at ${clockWords(stopped, "time", clock)}`
    : `on ${dayWords(stopped, "day")}`;
  return (
    <Row
      control={
        onLetIn === null ? undefined : (
          <Button
            aria-busy={busy || undefined}
            disabled={busy}
            onClick={() =>
              onLetIn === undefined ? press({ kind: "go-on", stopped }) : run(onLetIn)
            }
            size="sm"
            variant="secondary"
          >
            <SpinnerOver waitsFor={busy ? `Letting ${mateName} go on` : undefined}>
              {`Let ${mateName} go on`}
            </SpinnerOver>
          </Button>
        )
      }
      data-zerops-computer-stopped=""
      lead={
        <LogoTile>
          <CircleStopIcon />
        </LogoTile>
      }
      line={
        refused ??
        `Nothing new starts there until you let it go on${onLetIn === null ? "" : ", here or"} at ${THERE[system].called}. What it changed or sent stays.${STAYS[system]}${gives === undefined ? "" : ` ${givesWords(gives, mateName, now, clock)}`}`
      }
      lineWraps
      title={`Stopped ${at}${there ? `, at ${THERE[system].called}` : ""}`}
    />
  );
}

/** It still comes over the Zerops VPN and can have a way of its own: the press that gives it one. */
function MoveRow({ mateName, onAct }: { readonly mateName: string; readonly onAct: ComputerAct }) {
  const { busy, refused, press } = useComputerPress(
    onAct,
    `${mateName} did not answer. Try again.`,
  );
  return (
    <Row
      control={
        <Button
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => press({ kind: "move" })}
          size="sm"
          variant="secondary"
        >
          <SpinnerOver waitsFor={busy ? "Switching" : undefined}>Switch</SpinnerOver>
        </Button>
      }
      data-zerops-computer-moves=""
      lead={
        <LogoTile>
          <RouteIcon />
        </LogoTile>
      }
      line={
        refused ??
        `The connector can now reach ${mateName} by itself. Switch it here, and you can turn that VPN off.`
      }
      lineWraps
      title="It still uses the Zerops VPN"
    />
  );
}

/** While the person uses the computer the Mate's clicks wait: the press that lets it click now. */
function LetItClick({
  mateName,
  letting,
}: {
  readonly mateName: string;
  readonly letting: ReturnType<typeof useComputerPress>;
}) {
  return (
    <Button
      aria-busy={letting.busy || undefined}
      disabled={letting.busy}
      onClick={() => letting.press({ kind: "go-ahead", on: true })}
      size="sm"
      variant="secondary"
    >
      <SpinnerOver waitsFor={letting.busy ? `Letting ${mateName} click` : undefined}>
        Let it click now
      </SpinnerOver>
    </Button>
  );
}

/** The same with no app open: they can let it before it opens one, as a call asks them to. */
function ClicksWaitRow({
  one,
  mateName,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly onAct: ComputerAct;
}) {
  const letting = useComputerPress(onAct, `${mateName} did not answer. Try again.`);
  return (
    <Row
      control={<LetItClick letting={letting} mateName={mateName} />}
      data-zerops-computer-clicks-wait=""
      lead={
        <LogoTile>
          <MousePointerClickIcon />
        </LogoTile>
      }
      line={
        letting.refused ??
        `${mateName} only looks at apps while you use ${YOURS[one.computer.system]}.`
      }
      lineWraps
      title="Clicks wait now"
    />
  );
}

/** The person let the Mate click and type while they use the computer: their words, until when, and End. */
function GoAheadRow({
  goAhead: { said },
  mateName,
  onAct,
}: {
  readonly goAhead: NonNullable<ComputerView["goAhead"]>;
  readonly mateName: string;
  readonly onAct: ComputerAct;
}) {
  const { busy, refused, press } = useComputerPress(
    onAct,
    `${mateName} did not answer. Try again.`,
  );
  const ends =
    said === undefined
      ? `It ends once ${mateName} has left apps alone for ten minutes.`
      : "It ends with this turn.";
  return (
    <Row
      control={
        <Button
          aria-busy={busy || undefined}
          aria-label={`End, and ${mateName}'s clicks wait again`}
          disabled={busy}
          onClick={() => press({ kind: "go-ahead", on: false })}
          size="sm"
          variant="secondary"
        >
          <SpinnerOver waitsFor={busy ? "Ending it" : undefined}>End</SpinnerOver>
        </Button>
      }
      controlStays
      data-zerops-computer-go-ahead={said === undefined ? "pressed" : "said"}
      lead={
        <LogoTile>
          <MousePointerClickIcon />
        </LogoTile>
      }
      line={refused ?? (said === undefined ? ends : `You said “${said}” ${ends}`)}
      lineWraps
      title={`${mateName} may click now`}
    />
  );
}

/**
 * What goes on there right now, in one card: each thing running with its Stop, then the open app,
 * live. Stopped by the person, it says so first, with the press that lets the Mate go on; lent for a time
 * that is over, it says that and where it is lent again; let to
 * click while they use the computer, it says that, with the press that ends it. With nothing going on
 * its one row says so; for a computer that is away it says when it comes back, with the way to connect
 * it again; while the Mate still looks for it, its shape.
 */
function RightNow({
  one,
  mateName,
  lines,
  again: instead,
  level,
  door,
  entries,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly lines: ComputerLines | undefined;
  readonly again: ReactNode | undefined;
  readonly level: ComputerMay | undefined;
  readonly door: DoorPresses | undefined;
  readonly entries: ReactNode;
  readonly onAct: ComputerAct;
}) {
  const now = useSecondsNowMs(one.runs.length > 0);
  // A Stop pressed stays busy until its run leaves the list, or until the computer or the Mate kept it back.
  const [stops, setStops] = useState<ReadonlyMap<string, "busy" | { readonly refused: string }>>(
    () => new Map(),
  );
  const [again, setAgain] = useState(false);
  const runs = useLingering(one.runs);
  const stop = (run: string) => {
    setStops((held) => new Map(held).set(run, "busy"));
    void onAct({ kind: "stop", run }).then((acted) => {
      const refused = whyNot(acted, `${mateName} did not answer. Try again.`);
      if (refused !== undefined) setStops((held) => new Map(held).set(run, { refused }));
    });
  };
  const { name, stopped, loan } = one.computer;
  const over = loan?.over;
  const away = one.presence === "away";
  const here = one.presence === "here";
  const stands = useDoorStands(one, door);
  // A Stop with nothing else in its way keeps its own row; both have one yes, on the door's.
  const shut =
    here && stands.is !== "open" && (stands.is !== "closed" || stands.reasons.length > 0);
  // Back and away again, it offers the way to connect it anew, folded.
  if (!away && again) setAgain(false);
  return (
    <PanelGroup data-zerops-computer-now={one.presence} title="Right now">
      <PanelRows>
        <Fold show={here && one.updateNeeded === true}>
          <Row
            data-zerops-computer-update-needed=""
            lead={
              <LogoTile>
                <DoorClosedIcon />
              </LogoTile>
            }
            line={`Somebody may have come into ${mateName}'s server, and the connector there is too old to close for that. ${mateName} leaves ${THERE[one.computer.system].called} alone until it updates. ${updateNeededWords(one, THERE[one.computer.system].called)}${one.computer.asksAgain === true ? ` ${ASKS_AGAIN}` : ""}`}
            lineWraps
            title={`Update Mate on ${THERE[one.computer.system].called}`}
          />
        </Fold>
        <Fold show={shut}>
          <DoorRow
            door={door}
            entries={entries}
            mateName={mateName}
            now={now}
            onAct={onAct}
            one={one}
            stands={stands}
          />
        </Fold>
        <Fold show={here && stopped !== undefined && !shut}>
          {stopped === undefined ? null : (
            <StoppedRow
              mateName={mateName}
              onLetIn={
                stands.is !== "closed"
                  ? undefined
                  : stands.asked === undefined
                    ? null
                    : letIn(door, one.id, stands.asked, onAct)
              }
              gives={stands.is === "closed" ? stands.gives : undefined}
              now={now}
              onAct={onAct}
              stopped={(stands.is === "closed" ? stands.stopped : undefined) ?? stopped}
              system={one.computer.system}
              there={one.computer.stoppedHere === true}
            />
          )}
        </Fold>
        <Fold show={here && over !== undefined}>
          {over === undefined ? null : (
            <OverRow
              mateName={mateName}
              now={now}
              over={over}
              stopped={stopped !== undefined}
              running={one.runs.length > 0}
              system={one.computer.system}
            />
          )}
        </Fold>
        <Fold show={here && one.goAhead !== undefined}>
          {one.goAhead === undefined ? null : (
            <GoAheadRow goAhead={one.goAhead} mateName={mateName} onAct={onAct} />
          )}
        </Fold>
        <Fold
          show={
            here &&
            !shut &&
            stopped === undefined &&
            over === undefined &&
            one.app === undefined &&
            one.computer.apps === "on" &&
            one.inUse &&
            one.takesGoAhead === true &&
            one.goAhead === undefined
          }
        >
          <ClicksWaitRow mateName={mateName} onAct={onAct} one={one} />
        </Fold>
        {/* One of these rows stands at a time, or the rows of what runs: they trade places. */}
        <Fold show={one.presence === "asking"}>
          <Row
            aria-busy
            aria-label={`Looking for ${name}`}
            lead={<Skeleton className="size-8" />}
            line={<Skeleton className="my-1.5 block h-2.5 w-44 max-w-full" />}
            role="status"
            title={<Skeleton className="block h-3 w-28" />}
          />
        </Fold>
        <Fold show={away}>
          <Row
            control={
              again ? undefined : (
                <Button onClick={() => setAgain(true)} size="sm" variant="secondary">
                  Connect again
                </Button>
              )
            }
            data-zerops-computer-away=""
            lead={
              <LogoTile>
                <MoonIcon />
              </LogoTile>
            }
            line={COMES_BACK}
            lineWraps
            title="Wake it, or connect it again"
          />
          <Fold show={again}>
            {instead ?? (
              <ConnectSteps again={name} asks lines={lines} system={one.computer.system} />
            )}
          </Fold>
        </Fold>
        {runs.rows.map(({ item: run, here: running, joined }) => {
          const pressed = stops.get(run.id);
          return (
            <Fold arrives={joined} key={run.id} onGone={() => runs.drop(run.id)} show={running}>
              <RunRow
                busy={pressed === "busy"}
                now={now}
                onStop={() => stop(run.id)}
                refused={pressed === "busy" ? undefined : pressed?.refused}
                run={run}
                stop={level === undefined ? undefined : "Stop this"}
              />
            </Fold>
          );
        })}
        <Fold show={here && one.updateWaits === true && one.updateNeeded !== true}>
          <Row
            data-zerops-computer-update-waits=""
            lead={
              <LogoTile>
                <ClockIcon />
              </LogoTile>
            }
            line={`A newer Zerops Mate Connector starts there once your Mates have nothing running.${one.computer.asksAgain === true ? ` ${ASKS_AGAIN}` : ""}`}
            lineWraps
            title="An update is waiting"
          />
        </Fold>
        <Fold show={here && one.moves !== undefined}>
          <MoveRow mateName={mateName} onAct={onAct} />
        </Fold>
        <Fold
          show={
            here &&
            !shut &&
            one.updateNeeded !== true &&
            stopped === undefined &&
            over === undefined &&
            one.app === undefined &&
            one.runs.length === 0
          }
        >
          <Row
            data-zerops-computer-quiet=""
            lead={
              <LogoTile>
                <CirclePauseIcon />
              </LogoTile>
            }
            line={
              level === "unknown"
                ? undefined
                : level === "files"
                  ? `Ask ${mateName} for a file, or leave it one in the folder.`
                  : level !== undefined
                    ? `Ask ${mateName} to work with the programs you have there.`
                    : one.computer.apps === "on"
                      ? `Ask ${mateName} to render, build or open an app there.`
                      : `Ask ${mateName} to render or build something there.`
            }
            lineWraps
            title={level === "files" ? "Ready for files" : "Nothing running"}
          />
        </Fold>
        <Fold show={here && over === undefined && one.app !== undefined}>
          {/* What was typed for one app never goes to the next. */}
          <OpenApp key={one.app} mateName={mateName} onAct={onAct} one={one} />
        </Fold>
      </PanelRows>
    </PanelGroup>
  );
}

/** Why a Mac asks for what the person allowed before, said before it does. */
const ASKS_AGAIN =
  "Your Mac took every update for a new app, so it asks you once more; from now on, updates keep what you allow.";

const JPEG = (base64: string) => `data:image/jpeg;base64,${base64}`;

const MADE_MARK = { picture: ImageIcon, video: FileVideoIcon, model: BoxIcon } as const;

/** Something made there that the page can draw: a picture that came with its small preview. */
type MadeToSee = ComputerMade & { readonly preview: string };
const toSee = (item: ComputerMade): item is MadeToSee =>
  item.kind === "picture" && item.preview !== undefined;

/** A picture made there, to open: the newest large and whole, another small and filling its tile. */
function MadePicture({
  item,
  large,
  onOpen,
}: {
  readonly item: MadeToSee;
  readonly large: boolean;
  readonly onOpen: (item: MadeToSee) => void;
}) {
  const picture = (
    <Button
      aria-label={`Open ${item.name}`}
      className="block w-full"
      onClick={() => onOpen(item)}
      variant="bare"
    >
      <PictureFrame
        className={large ? "aspect-[16/10] w-full" : "aspect-[4/3] w-full"}
        size={large ? "card" : "control"}
      >
        <img
          alt={item.name}
          className={cn("block size-full", large ? "object-contain" : "object-cover")}
          decoding="async"
          draggable={false}
          src={JPEG(item.preview)}
        />
      </PictureFrame>
    </Button>
  );
  // The large one's name stands under it; a small one's is its tooltip.
  if (large) return picture;
  return (
    <Tooltip>
      <TooltipTrigger render={picture} />
      <TooltipPopup>{item.name}</TooltipPopup>
    </Tooltip>
  );
}

/** A file made there with no picture to show: what kind it is, and its name. */
function MadeFile({ item }: { readonly item: ComputerMade }) {
  const Mark = MADE_MARK[item.kind];
  return (
    <PictureFrame className="aspect-[4/3] w-full" size="control">
      <span className="flex size-full flex-col items-center justify-center gap-1.5 p-2 text-muted-foreground">
        <Mark aria-hidden="true" className="size-4 shrink-0" />
        <TooltipWhole
          render={<Text className="block max-w-full" truncate variant="meta" />}
          whole={item.name}
        >
          <RealName>{item.name}</RealName>
        </TooltipWhole>
      </span>
    </PictureFrame>
  );
}

/** What the Mate's work made there: the newest large with its name and age, the others under it. */
function MadeThere({
  made,
  readPicture,
}: {
  readonly made: ReadonlyArray<ComputerMade>;
  readonly readPicture: ReadPicture;
}) {
  const now = useSecondsNowMs(made.length > 0);
  const [opened, setOpened] = useState<{
    readonly path: string;
    readonly preview: ExpandedImagePreview;
  } | null>(null);
  const open = (item: MadeToSee) => {
    // The small preview stands in the viewer until the large one is read.
    setOpened({
      path: item.path,
      preview: { images: [{ src: JPEG(item.preview), name: item.name }], index: 0 },
    });
    // A picture that cannot be read large keeps its preview there.
    void readPicture(item.path).then((read) => {
      const data = read.kind === "read" ? read.picture.data : undefined;
      if (data === undefined) return;
      setOpened((current) =>
        current?.path === item.path
          ? { ...current, preview: { images: [{ src: JPEG(data), name: item.name }], index: 0 } }
          : current,
      );
    });
  };
  // The newest picture stands large; a file with no picture to show is never drawn large.
  const newest = made.find(toSee);
  const rest = made.filter((item) => item !== newest);
  return (
    <PanelGroup data-zerops-computer-made="" title="Made there">
      <div className="@container flex max-w-2xl flex-col">
        {newest === undefined ? null : (
          <>
            <MadePicture item={newest} large onOpen={open} />
            <Text
              className="flex min-w-0 items-baseline justify-between gap-3 px-0.5 pt-2"
              variant="meta"
            >
              <span className="min-w-0 truncate">
                <RealName>{newest.name}</RealName>
              </span>
              <span className="shrink-0">
                {agoWords(new Date(newest.at).toISOString(), now, { style: "compact" })}
              </span>
            </Text>
          </>
        )}
        <Fold show={rest.length > 0}>
          <div
            className={cn("grid grid-cols-3 gap-2 @md:grid-cols-4", newest !== undefined && "pt-3")}
          >
            {rest.map((item) =>
              toSee(item) ? (
                <MadePicture item={item} key={item.path} large={false} onOpen={open} />
              ) : (
                <MadeFile item={item} key={item.path} />
              ),
            )}
          </div>
        </Fold>
      </div>
      {opened === null ? null : (
        <ExpandedImageDialog onClose={() => setOpened(null)} preview={opened.preview} />
      )}
    </PanelGroup>
  );
}

/** The Mate's own folder there: where it works, and no promise about the person's other files. */
function FolderRow() {
  return (
    <Row
      data-zerops-computer-folder=""
      lead={
        <LogoTile>
          <FolderIcon />
        </LogoTile>
      }
      line="With your programs and graphics card, beside your own work. That's where it works, not a lock on your other files."
      lineWraps
      title="Work in its own folder"
    />
  );
}

/** What an opened app is, and when the Mate clicks in it. */
const YOUR_APPS =
  "Opened apps are your own, with your files and accounts. Clicks wait while you use the Mac, until you say they may go on.";

/** Seeing and using apps on a Mac: how it stands, what the system still wants, and the press for it. */
export function useAppsAsk(one: ComputerView, onAct: ComputerAct) {
  // The switch waits from its press until the Mate took it; the state that follows says the rest.
  const [turning, setTurning] = useState(false);
  const setApps = (on: boolean) => {
    setTurning(true);
    void onAct({ kind: "apps", on }).finally(() => setTurning(false));
  };
  const {
    apps,
    appsOffUnkept,
    asksAgain,
    settingUp = false,
    missing,
    stopSharing,
    system,
    listedAs,
  } = one.computer;
  const yours = YOURS[system];
  const here = one.presence === "here";
  const line =
    one.presence === "away"
      ? "Can't change it while it's away."
      : apps === "off" && appsOffUnkept === true
        ? `Off, but ${yours} couldn't save that. It tries again every minute; after a restart, check here what holds.`
        : apps === "off"
          ? `Off. ${yours.charAt(0).toUpperCase()}${yours.slice(1)} asks you before it turns on. ${YOUR_APPS}`
          : apps === "asking"
            ? settingUp
              ? `Getting ${yours} ready for apps. It takes a minute.`
              : `Answer the question on ${yours}.`
            : apps === "blocked"
              ? // The app is in none of the lists before the press has macOS ask for it.
                `${asksAgain === true && one.updateWaits !== true ? `${ASKS_AGAIN} ` : ""}${turning ? "In" : "Press Check again, then in"} System Settings on ${yours}, ${allowWords(listedName(listedAs), missing)}`
              : `It can open apps, look at their windows, click and type. ${YOUR_APPS}${stopSharing === true ? " Stop Sharing in its menu bar turns this off too." : ""}`;
  // What the system still wants from the person wears the mark of what waits on them.
  const asks = here && ((apps === "asking" && !settingUp) || apps === "blocked");
  const waiting = turning || (here && apps === "asking");
  return {
    line: asks ? (
      <Badge dot tone="warning" wrap>
        {line}
      </Badge>
    ) : (
      line
    ),
    waiting,
    again:
      here && apps === "blocked" ? (
        <Button disabled={turning} onClick={() => setApps(true)} size="sm" variant="secondary">
          Check again
        </Button>
      ) : undefined,
    setApps,
  };
}

/** Seeing and using apps: its switch, and what the system still wants from the person. */
export function AppsRow({
  one,
  onAct,
}: {
  readonly one: ComputerView;
  readonly onAct: ComputerAct;
}) {
  const { line, waiting, again, setApps } = useAppsAsk(one, onAct);
  const { apps } = one.computer;
  return (
    <Row
      control={
        <span className="flex items-center gap-3">
          {again}
          <SpinnerOver waitsFor={waiting ? "Waiting for the computer" : undefined}>
            <Switch
              aria-label="See and use apps"
              checked={apps !== "off"}
              disabled={waiting || one.presence !== "here"}
              onCheckedChange={setApps}
            />
          </SpinnerOver>
        </span>
      }
      // With two presses beside them the words would have no room: they stand under them.
      controlStays={again === undefined}
      data-zerops-computer-apps={apps}
      lead={
        <LogoTile>
          <AppWindowIcon />
        </LogoTile>
      }
      line={line}
      lineWraps
      title="See and use apps"
    />
  );
}

/** What the Mate has going on a computer right now, and what it made there. */
export function ComputerActivity({
  one,
  mateName,
  lines,
  again,
  level,
  door,
  entries,
  onAct,
  readPicture,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly lines: ComputerLines | undefined;
  /** What stands in place of the line where the Mate has none that connects it again. */
  readonly again?: ReactNode;
  /** What its person allows, where the page says so. */
  readonly level?: ComputerMay | undefined;
  /** This browser's yes to a computer that closed. */
  readonly door?: DoorPresses | undefined;
  /** The way to who came into the Mate's server. */
  readonly entries?: ReactNode;
  readonly onAct: ComputerAct;
  readonly readPicture: ReadPicture;
}) {
  return (
    <>
      <Part>
        <RightNow
          again={again}
          door={door}
          entries={entries}
          level={level}
          lines={lines}
          mateName={mateName}
          onAct={onAct}
          one={one}
        />
      </Part>
      <Fold show={one.made.length > 0}>
        <Part>
          <MadeThere made={one.made} readPicture={readPicture} />
        </Part>
      </Fold>
    </>
  );
}

/**
 * What the Mate can do on a computer, as a Mate from before levels has it: work in its own folder, and see and use apps where the system
 * has that; and who else in the project reaches the computer.
 */
export function CanDo({
  one,
  mateName,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly onAct: ComputerAct;
}) {
  return (
    <PanelGroup data-zerops-computer-can="" title={`What ${mateName} can do there`}>
      <PanelRows>
        <FolderRow />
        {one.computer.apps === "none" ? null : <AppsRow key={one.id} onAct={onAct} one={one} />}
        <Row
          data-zerops-computer-others=""
          lead={
            <LogoTile>
              <UsersIcon />
            </LogoTile>
          }
          line={`Only you write to your Mate, but they can get into its server through Zerops and could reach your computer from there. ${READ_ONLY_KEEPS_OUT}`}
          lineWraps
          title="Others in this project"
        />
      </PanelRows>
    </PanelGroup>
  );
}

/** A computer's system and its version, as the system names them: "macOS 26.5.2". */
export const systemWords = (one: ComputerView): string =>
  `${COMPUTER_SYSTEM_NAME[one.computer.system]} ${one.computer.version}`;
