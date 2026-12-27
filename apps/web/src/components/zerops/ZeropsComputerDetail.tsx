/**
 * One computer's own part of the Your computers page, under the list: what the Mate has going on
 * there right now (what runs, the app it opened, live) and what it made there (`ComputerActivity`),
 * then what it can do there (`CanDo`, which before any computer is connected says what one of the
 * chosen system will start with). A computer that is away keeps this shape: only its first row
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
import { allowWords, listedName } from "@t3tools/shared/macAccess";
import { agoWords, elapsedWords } from "@t3tools/shared/timeWords";
import {
  AppWindowIcon,
  BoxIcon,
  CirclePauseIcon,
  FileVideoIcon,
  FolderLockIcon,
  FolderOpenIcon,
  ImageIcon,
  MoonIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { prefersReducedMotion } from "../../lib/reducedMotion";
import { cn } from "../../lib/utils";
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
  CONNECTING_PAUSED,
  makeWindowInput,
  systemHoldsFolder,
  type ComputerActed,
  type WindowRefusal,
} from "./computer.logic";
import { LiveFrameViewer, type LiveFrameKey } from "./LiveFrameViewer";
import { ConnectSteps, YOURS } from "./ZeropsComputerConnect";

/** How long typing pauses before what was typed goes to the app. */
const TYPING_PAUSE_MS = 150;

/**
 * The room an open app's window and the newest picture stand in: a screen's shape, and never wider
 * than 672 px, so a wide panel does not blow a picture up past its page.
 */
const STAGE_ASPECT = 16 / 10;

/** A system as it names itself. */
const SYSTEM_NAME: Record<ComputerSystem, string> = {
  mac: "macOS",
  windows: "Windows",
  linux: "Linux",
};

/** A connector that still runs returns by itself once it reaches the project's VPN. */
const AGAIN = CONNECTING_PAUSED ? "start this project's VPN there with zcli" : "connect it again";

/** When an away computer comes back by itself, and when it has to be connected again. */
const COMES_BACK: Record<ComputerSystem, string> = {
  mac: `It comes back by itself when it wakes. If it was restarted or its VPN is off, ${AGAIN}.`,
  windows: `It comes back by itself when it wakes or you sign in. If its VPN is off, ${AGAIN}.`,
  linux: `It comes back by itself when it wakes. If it was restarted or its VPN is off, ${AGAIN}.`,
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
  onStop,
}: {
  readonly run: ComputerRun;
  readonly now: number;
  readonly busy: boolean;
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
          <SpinnerOver waitsFor={busy ? `Stopping ${run.label}` : undefined}>Stop</SpinnerOver>
        </Button>
      }
      controlStays
      data-zerops-computer-run=""
      lead={
        <LogoTile>
          <Spinner aria-hidden="true" role="presentation" />
        </LogoTile>
      }
      line={`Running for ${elapsedWords(Math.max(0, now - run.startedAt), { style: "clock", notation: "units" })}`}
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
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly refusal: WindowRefusal | undefined;
  /** What was typed is on its way again. */
  readonly sending: boolean;
  readonly onAgain: () => void;
}) {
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
              ? `${mateName}'s clicks wait while you use ${YOURS[one.computer.system]}. Yours here go through.`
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
      <AppRow mateName={mateName} onAgain={again} one={one} refusal={refusal} sending={sending} />
      <AppStage
        onClick={(x, y, bounds) => void input.click(onAct, x, y, bounds)}
        onPause={() => void input.flush(onAct)}
        onType={input.type}
        one={one}
      />
    </>
  );
}

/**
 * What goes on there right now, in one card: each thing running with its Stop, then the open app,
 * live. With nothing going on its one row says so; for a computer that is away it says when it
 * comes back, with the way to connect it again; while the Mate still looks for it, its shape.
 */
function RightNow({
  one,
  mateName,
  lines,
  onAct,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly lines: ComputerLines;
  readonly onAct: ComputerAct;
}) {
  const now = useSecondsNowMs(one.runs.length > 0);
  // A Stop pressed stays busy until its run leaves the list, or until the Mate refused it.
  const [stopping, setStopping] = useState<ReadonlySet<string>>(() => new Set());
  const [again, setAgain] = useState(false);
  const runs = useLingering(one.runs);
  const stop = (run: string) => {
    setStopping((held) => new Set(held).add(run));
    void onAct({ kind: "stop", run }).then(({ took }) => {
      if (took) return;
      setStopping((held) => {
        const next = new Set(held);
        next.delete(run);
        return next;
      });
    });
  };
  const { name } = one.computer;
  const away = one.presence === "away";
  const here = one.presence === "here";
  // Back and away again, it offers the way to connect it anew, folded.
  if (!away && again) setAgain(false);
  return (
    <PanelGroup data-zerops-computer-now={one.presence} title="Right now">
      <PanelRows>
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
              again || CONNECTING_PAUSED ? undefined : (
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
            line={COMES_BACK[one.computer.system]}
            lineWraps
            title={CONNECTING_PAUSED ? "Wake it, or start its VPN" : "Wake it, or connect it again"}
          />
          <Fold show={again}>
            <ConnectSteps again={name} lines={lines} system={one.computer.system} />
          </Fold>
        </Fold>
        {runs.rows.map(({ item: run, here: running, joined }) => (
          <Fold arrives={joined} key={run.id} onGone={() => runs.drop(run.id)} show={running}>
            <RunRow busy={stopping.has(run.id)} now={now} onStop={() => stop(run.id)} run={run} />
          </Fold>
        ))}
        <Fold show={here && one.app === undefined && one.runs.length === 0}>
          <Row
            data-zerops-computer-quiet=""
            lead={
              <LogoTile>
                <CirclePauseIcon />
              </LogoTile>
            }
            line={
              one.computer.apps === "on"
                ? `Ask ${mateName} to render, build or open an app there.`
                : `Ask ${mateName} to render or build something there.`
            }
            lineWraps
            title="Nothing running"
          />
        </Fold>
        <Fold show={here && one.app !== undefined}>
          {/* What was typed for one app never goes to the next. */}
          <OpenApp key={one.app} mateName={mateName} onAct={onAct} one={one} />
        </Fold>
      </PanelRows>
    </PanelGroup>
  );
}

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

/** The Mate's own folder there, and whether the system holds it to that folder. */
function FolderRow({ held, unheld }: { readonly held: boolean; readonly unheld: string }) {
  return (
    <Row
      data-zerops-computer-folder={held ? "held" : "open"}
      lead={<LogoTile>{held ? <FolderLockIcon /> : <FolderOpenIcon />}</LogoTile>}
      line={held ? "It can't open your other files." : unheld}
      lineWraps
      title="Work in its own folder"
    />
  );
}

/** Seeing and using apps: its switch, and what the system still wants from the person. */
function AppsRow({ one, onAct }: { readonly one: ComputerView; readonly onAct: ComputerAct }) {
  // The switch waits from its press until the Mate took it; the state that follows says the rest.
  const [turning, setTurning] = useState(false);
  const setApps = (on: boolean) => {
    setTurning(true);
    void onAct({ kind: "apps", on }).finally(() => setTurning(false));
  };
  const { apps, settingUp = false, missing, system, listedAs } = one.computer;
  const yours = YOURS[system];
  const here = one.presence === "here";
  const line =
    one.presence === "away"
      ? "Can't change it while it's away."
      : apps === "off"
        ? `Off. ${yours.charAt(0).toUpperCase()}${yours.slice(1)} asks you before it turns on.`
        : apps === "asking"
          ? settingUp
            ? `Getting ${yours} ready for apps. It takes a minute.`
            : `Answer the question on ${yours}.`
          : apps === "blocked"
            ? // The app is in none of the lists before the press has macOS ask for it.
              `${turning ? "In" : "Press Check again, then in"} System Settings on ${yours}, ${allowWords(listedName(listedAs), missing)}`
            : "It can open apps, look at their windows, click and type.";
  // What the system still wants from the person wears the mark of what waits on them.
  const asks = here && ((apps === "asking" && !settingUp) || apps === "blocked");
  const waiting = turning || (here && apps === "asking");
  return (
    <Row
      control={
        <span className="flex items-center gap-3">
          {here && apps === "blocked" ? (
            <Button disabled={turning} onClick={() => setApps(true)} size="sm" variant="secondary">
              Check again
            </Button>
          ) : null}
          <SpinnerOver waitsFor={waiting ? line : undefined}>
            <Switch
              aria-label="See and use apps"
              checked={apps !== "off"}
              disabled={waiting || !here}
              onCheckedChange={setApps}
            />
          </SpinnerOver>
        </span>
      }
      // With two presses beside them the words would have no room: they stand under them.
      controlStays={!(here && apps === "blocked")}
      data-zerops-computer-apps={apps}
      lead={
        <LogoTile>
          <AppWindowIcon />
        </LogoTile>
      }
      line={
        asks ? (
          <Badge dot tone="warning" wrap>
            {line}
          </Badge>
        ) : (
          line
        )
      }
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
  onAct,
  readPicture,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly lines: ComputerLines;
  readonly onAct: ComputerAct;
  readonly readPicture: ReadPicture;
}) {
  return (
    <>
      <Part>
        <RightNow lines={lines} mateName={mateName} onAct={onAct} one={one} />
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
 * What the Mate can do on a computer: work in its own folder, held to it or not, and see and use
 * apps where the system has that. Before any computer is connected the same rows say what one of
 * the chosen system starts with, so connecting one changes nothing the person was told.
 */
export function CanDo({
  one,
  system,
  mateName,
  onAct,
}: {
  /** The computer the page stands on; none before one is connected. */
  readonly one: ComputerView | undefined;
  /** The system chosen for the line to paste, where no computer is connected. */
  readonly system: ComputerSystem;
  readonly mateName: string;
  readonly onAct: ComputerAct;
}) {
  const holds = systemHoldsFolder(system);
  return (
    <PanelGroup
      data-zerops-computer-can={one === undefined ? "promise" : ""}
      title={`What ${mateName} can do there`}
    >
      <PanelRows>
        {one !== undefined ? (
          <FolderRow
            held={one.computer.confined}
            unheld={`${one.computer.name} can't hold it to that folder: it could open your other files too.`}
          />
        ) : holds === "where-it-can" ? (
          <Row
            data-zerops-computer-folder="held"
            lead={
              <LogoTile>
                <FolderLockIcon />
              </LogoTile>
            }
            line="It can't open your other files. If your Linux can't hold it there, this page says so."
            lineWraps
            title="Work in its own folder"
          />
        ) : (
          <FolderRow
            held={holds === "always"}
            unheld={`${SYSTEM_NAME[system]} can't hold it to that folder: it could open your other files too.`}
          />
        )}
        {one !== undefined ? (
          one.computer.apps === "none" ? null : (
            <AppsRow key={one.id} onAct={onAct} one={one} />
          )
        ) : system === "mac" ? (
          <Row
            data-zerops-computer-apps="promise"
            lead={
              <LogoTile>
                <AppWindowIcon />
              </LogoTile>
            }
            line="Only once you turn it on here, and your Mac asks you first."
            lineWraps
            title="See and use apps"
          />
        ) : null}
      </PanelRows>
    </PanelGroup>
  );
}

/** A computer's system and its version, as the system names them: "macOS 26.5.2". */
export const systemWords = (one: ComputerView): string =>
  `${SYSTEM_NAME[one.computer.system]} ${one.computer.version}`;
