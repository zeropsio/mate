/**
 * The Design tab as it stands, drawn from its inputs alone: the way in (no design yet, the styles to
 * start from, the project's designs) or one design open with its canvas. `DesignPanel` gives it the
 * Mate's data; the kit's flow gives it fixtures.
 */
import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import { designStanding } from "@t3tools/client-runtime/zerops/designStanding";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import {
  AppWindowIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  FileUpIcon,
  MessageSquareTextIcon,
  PlusIcon,
  SquareDashedIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { EllipsisIcon } from "lucide-react";
import type { DesignAct } from "./DesignActs";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Group, GroupSeparator } from "~/components/ui/group";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import type { DesignSource } from "../source";
import type { MateAwayLine } from "~/zerops/mateRecovery.logic";
import { chooseDesignFile, designFileOf, NOT_A_DESIGN_FILE } from "../io/fileChoice";
import { ScreenPicture } from "./ScreenPicture";
import { stylePageFiles } from "./designFiles";
import { useStandingOrder } from "./designOrder";
import { goneWords } from "./goneWords";
import { StylePicker, type PickedStyle, type ProjectLook } from "./StylePicker";
import { SYSTEM_PICK, SystemCard } from "./SystemCard";
import type { AppSystemOffer } from "~/zerops/designs/appSystem";

export type { DesignListView };

/** How a new design starts: a style's theme and sample, words for the Mate, or a blank screen. */
export type DesignStart = {
  readonly name: string;
} & (
  | { readonly kind: "style"; readonly style: string }
  | { readonly kind: "words" }
  | { readonly kind: "empty" }
  /** The app's theme, its components and its first page, brought in once the canvas stands. */
  | { readonly kind: "app" }
  /** A Figma or pen.dev file, brought in once the canvas stands; the design named by it. */
  | { readonly kind: "file"; readonly file: File }
  /** The app's design system: its theme and the pages drawn from it, whole from the first write. */
  | {
      readonly kind: "system";
      readonly app: { readonly file: string; readonly css: string } | null;
    }
);

/** The way in's own pages: the Mate's designs, and a new one (its name and the wall it starts from). */
export type DesignWayIn = "list" | "start";

type ListedDesign = Extract<DesignListView, { readonly state: "known" }>["designs"][number];

/** What a design's card in the list is given: the screens the list says it has, and a way to say its pages. */
export interface DesignCardShown {
  readonly screens: number;
  readonly onPages: (pages: number) => void;
}

export interface DesignPanelViewProps {
  readonly mate: string;
  /** The way to the Mate's settings, where it is updated; null where none leads there. */
  readonly mateSettings: ReactNode;
  readonly list: DesignListView;
  /** The design this tab holds; null: the way in. */
  readonly open: DesignSource | null;
  readonly wayIn: DesignWayIn;
  readonly onWayIn: (page: DesignWayIn) => void;
  /** The name typed for a new design on its start, kept while the page is away: it starts with it. */
  readonly newName: string;
  readonly onNewName: (name: string) => void;
  /** Why the last design started from a file did not stand: said on the list until the next start. */
  readonly told?: string | null | undefined;
  readonly onOpen: (path: string) => void;
  /** Renames, duplicates or deletes a design from its card; absent where the person may not. */
  readonly onAct?: ((path: string, act: DesignAct) => void) | undefined;
  /**
   * Answers why it could not, or null once the design stands. Absent for one who only looks at
   * a colleague's Mate: nothing to start there.
   */
  readonly onStart?: ((start: DesignStart) => Promise<string | null>) | undefined;
  /** This conversation's code is known: "From your app" can start from it (else it waits). */
  readonly fromApp?: boolean;
  /** The app's own theme as read for "Your app's design system"; absent: being read. */
  readonly system?: AppSystemOffer | null | undefined;
  /** The project's design system, where it stands already: the card opens it. */
  readonly systemAt?: string | null | undefined;
  /** Whether a new design stands on that system, and the switch; absent where none stands. */
  readonly onSystem?: { readonly on: boolean; readonly set: (on: boolean) => void } | undefined;
  /** The open design's canvas. */
  readonly canvas: ReactNode;
  /**
   * A new design's file is still coming in: the list stays as it stood, unseen under its canvas,
   * so that if the file does not come the list is back with every picture drawn, never anew.
   */
  readonly keepsList?: boolean;
  /** The person looking, by their Zerops user id: what they deleted says You. */
  readonly personId?: string | null | undefined;
  /** Makes the open design again what it was; answers why it could not, null once it is. */
  readonly onBringBack?: ((id: string) => Promise<string | null>) | undefined;
  /** A colleague's design asked here before this Mate has it: said so until it is listed. */
  readonly onItsWay?: { readonly name: string; readonly from: string | null } | null | undefined;
  /** Moves a design found elsewhere into the project; answers why it could not, or null once there. */
  /** Absent for one who only looks: a design only this Mate has is shown, never moved. */
  readonly onMove?: ((path: string) => Promise<string | null>) | undefined;
  /** The faces of whoever drew a design last. */
  readonly drawers: (design: ListedDesign) => ReactNode;
  /**
   * A design's first pages, small, for its card in the list: `screens` sheets wait until it is
   * read, and it tells its card how many pages it has (`onPages`).
   */
  readonly picture: (path: string, card: DesignCardShown) => ReactNode;
  /** The project's saved looks, first on the wall a new design starts from. */
  readonly looks: ReadonlyArray<ProjectLook>;
  /** Its Mate is away: what its link says, and the press that brings it back (`mateAwayLine`). */
  readonly away?: MateAwayLine | null | undefined;
  /**
   * The Mate away before it listed its designs: the project's are read through HQ, are the list
   * (`read`), or could not be (`none`).
   */
  readonly listSaved?: "reading" | "read" | "none" | undefined;
  /**
   * The Mate's own list is still to come while the project's stands: New design and each design's
   * acts stand in their places, waiting in their presses, so nothing moves when they can be pressed.
   */
  readonly waiting?: boolean | undefined;
  readonly now: number;
}

export function DesignPanelView(props: DesignPanelViewProps) {
  const root = useRef<HTMLDivElement>(null);
  // The style picked, growing from its card into the room its design's canvas takes.
  const [grown, setGrown] = useState<GrownStyle | null>(null);
  const grow = (picked: PickedStyle | null) => {
    const room = root.current?.getBoundingClientRect();
    if (picked === null || room === undefined) return setGrown(null);
    setGrown({
      picked,
      from: {
        x: picked.from.x - room.x,
        y: picked.from.y - room.y,
        width: picked.from.width,
        height: picked.from.height,
      },
      room: { width: room.width, height: room.height },
    });
  };
  // The canvas stands under it once its design is read: then the picture gives way.
  const stands = props.open !== null && props.open.state !== "reading";
  return (
    <div className="relative flex min-h-0 flex-1 flex-col" ref={root}>
      {props.onItsWay ? (
        <OnItsWay {...props} coming={props.onItsWay} />
      ) : props.open !== null ? (
        <OpenDesign {...props} source={props.open} />
      ) : null}
      {/* In the same place whether shown or kept, so keeping it never draws it anew. */}
      {props.onItsWay || props.open !== null ? (
        props.keepsList === true ? (
          <div
            className="@container invisible absolute inset-0 -z-10 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 pt-5 pb-4"
            inert
          >
            <WayIn {...props} onGrow={grow} />
          </div>
        ) : null
      ) : (
        <div className="@container flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-5 pb-4">
          <WayIn {...props} onGrow={grow} />
        </div>
      )}
      {grown === null ? null : (
        <StyleGrowing grown={grown} leaving={stands} onGone={() => setGrown(null)} />
      )}
    </div>
  );
}

/** How long a started design may take to open before its grown picture gives the wall back. */
const STANDS_WITHIN_MS = 8000;

interface GrownStyle {
  readonly picked: PickedStyle;
  /** Its card's picture and the panel's room, in the panel's own pixels. */
  readonly from: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly room: { readonly width: number; readonly height: number };
}

const NO_ASSETS = () => null;
const NO_DESIGNS: ReadonlyArray<ListedDesign> = [];
/** The app's theme not given: being read. */
const READING: AppSystemOffer = { kind: "reading" };

/**
 * A picked style's picture grows from its card to where its first screen will stand, on the
 * canvas's ground, and holds there while the Mate writes the design; the canvas then stands under
 * it and it fades. A spinner waits where the canvas's bar will be.
 */
function StyleGrowing(props: {
  readonly grown: GrownStyle;
  readonly leaving: boolean;
  readonly onGone: () => void;
}) {
  const { picked, from, room } = props.grown;
  const layer = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  // Where a first fit puts a screen: the room less its margin, as wide as it goes.
  const pad = Math.min(96, Math.max(24, Math.min(room.width, room.height) * 0.08));
  const width = Math.min(room.width - pad * 2, ((room.height - pad * 2 - 48) * 16) / 10);
  const height = (width * 10) / 16;
  const left = (room.width - width) / 2;
  const top = Math.max(pad, (room.height - 48 - height) / 2);
  // It grows once its picture has drawn, so the card is seen to leave its place: until then the
  // wall stands as it was. A picture that takes long grows empty rather than hold the press.
  const [drawn, setDrawn] = useState(picked.body === null);
  useEffect(() => {
    if (drawn) return;
    const timer = setTimeout(() => setDrawn(true), 450);
    return () => clearTimeout(timer);
  }, [drawn]);
  useLayoutEffect(() => {
    if (!drawn || prefersReducedMotion()) return;
    const timing = { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" };
    ground.current?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    picture.current?.animate(
      [
        {
          transform: `translate(${from.x - left}px, ${from.y - top}px) scale(${from.width / width})`,
        },
        { transform: "none" },
      ],
      timing,
    );
    // Once, as it starts to grow.
  }, [drawn]); // eslint-disable-line react-hooks/exhaustive-deps
  const { leaving, onGone } = props;
  useEffect(() => {
    if (!leaving) return;
    const element = layer.current;
    if (element === null || prefersReducedMotion()) return onGone();
    const fade = element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: "ease-out",
      fill: "forwards",
    });
    fade.onfinish = onGone;
    return () => fade.cancel();
  }, [leaving, onGone]);
  return (
    <div
      aria-busy="true"
      aria-label={`Starting from ${picked.name}`}
      className={`absolute inset-0 z-10 overflow-hidden ${drawn ? "" : "invisible"}`}
      ref={layer}
      role="status"
    >
      <div className="absolute inset-0 bg-muted" ref={ground} />
      <div
        className="absolute origin-top-left overflow-hidden ring-1 ring-foreground/10"
        ref={picture}
        style={{ left, top, width, height }}
      >
        {picked.body === null ? null : (
          <ScreenPicture
            assetUrl={NO_ASSETS}
            className="size-full"
            onDrawn={() => setDrawn(true)}
            design={stylePageFiles(picked.body.theme)}
            text={picked.body.sample}
            title={picked.name}
          />
        )}
      </div>
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <Toolbar aria-label="Starting" size="stage">
          <span className="grid size-7 place-items-center">
            <Spinner aria-label={`Starting from ${picked.name}`} />
          </span>
        </Toolbar>
      </div>
    </div>
  );
}

/**
 * The list of designs takes a Figma or pen.dev file dropped on it as a press of From a file: while
 * one is carried over it, it says it will take it.
 */
function FileDrop(props: {
  readonly disabled: boolean;
  readonly onFile: (file: File | null) => void;
  readonly children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const carries = (event: DragEvent) =>
    !props.disabled && event.dataTransfer.types.includes("Files");
  return (
    <div
      className="relative flex flex-1 flex-col gap-5"
      onDragEnter={(event) => {
        if (!carries(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragOver={(event) => {
        if (!carries(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!carries(event)) return;
        event.preventDefault();
        setOver(false);
        props.onFile(event.dataTransfer.files[0] ?? null);
      }}
    >
      {props.children}
      {over ? (
        <div aria-hidden="true" className="pointer-events-none absolute -inset-2 z-10 grid">
          <Card variant="float">
            <span className="m-auto flex flex-col items-center gap-2 text-center">
              <FileUpIcon className="size-6 text-primary" />
              <Text variant="label">A new design from this file</Text>
            </span>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function WayIn(
  props: DesignPanelViewProps & { readonly onGrow: (picked: PickedStyle | null) => void },
) {
  const { list } = props;
  // While the list is in view its rows keep their places (`useStandingOrder`).
  const designs = useStandingOrder(list.state === "known" ? list.designs : NO_DESIGNS);
  // Typed here, and kept by the way in's tab (`newName`) for when this page stands again.
  const [name, typed] = useState(props.newName);
  const setName = (next: string) => {
    typed(next);
    props.onNewName(next);
  };
  const [failure, setFailure] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const away = props.away ?? null;
  // Away, and nothing of the project's to show: said at once; with what brings the Mate back where
  // nothing beside the panel says it.
  if (list.state !== "known" && props.listSaved === "none")
    return (
      <MateAwayWell
        away={away}
        title={`Its designs open once ${props.mate} answers`}
        line={
          away === null
            ? "The project's saves of them can't be read meanwhile."
            : `Its designs open here once ${props.mate} answers.`
        }
      />
    );
  if (list.state === "reading") return <Loading count={2} label="The designs" shape="cards" />;
  if (list.state === "failed") {
    return <Failure cause="The project's designs could not be read." details={list.message} />;
  }
  // Said where it was pressed: a write that could not reach the Mate fails at once.
  const start = (
    begin:
      | { readonly kind: "words" | "empty" | "app" }
      | { readonly kind: "style"; readonly style: string }
      | { readonly kind: "file"; readonly file: File }
      | Omit<Extract<DesignStart, { readonly kind: "system" }>, "name">,
  ) => {
    const begins = props.onStart;
    // Where it cannot start (no home for designs on this Mate) the start says why: never silence.
    if (begins === undefined) return;
    setStarting(true);
    setFailure(null);
    void begins({ ...begin, name: name.trim() })
      .catch((error: unknown) => failureWords(error, "The design could not be started."))
      .then((why) => {
        setStarting(false);
        setFailure(why);
        // It could not start: the grown picture goes, and why is said over the wall.
        if (why !== null) props.onGrow(null);
        else setTimeout(() => props.onGrow(null), STANDS_WITHIN_MS);
      });
  };
  const why = failure ?? (starting ? null : (props.told ?? null));
  const said = why === null ? null : <Failure cause={why} />;
  const none = list.designs.length === 0 && list.elsewhere.length === 0;
  const starts = props.onStart !== undefined;
  const page = !starts ? "list" : none && props.wayIn === "list" ? "start" : props.wayIn;
  const back = none ? undefined : () => props.onWayIn("list");
  if (none && !starts) return <Text variant="description">No designs here yet.</Text>;
  if (page === "start") {
    return (
      <StartDesign
        back={back}
        fromApp={props.fromApp === true}
        kept={list.home !== null}
        looks={props.looks}
        mate={props.mate}
        name={name}
        onName={setName}
        onPick={(picked) => {
          const system = props.system;
          // The project's system stands: its card is the way to it, never to a second one.
          if (picked.id === SYSTEM_PICK && typeof props.systemAt === "string")
            return props.onOpen(props.systemAt);
          props.onGrow(picked);
          if (picked.id !== SYSTEM_PICK) return start({ kind: "style", style: picked.id });
          start({
            kind: "system",
            app: system?.kind === "found" ? { file: system.file, css: system.css } : null,
          });
        }}
        system={props.system ?? READING}
        systemStands={typeof props.systemAt === "string"}
        onSystem={props.onSystem}
        onStart={start}
        said={said}
        starting={starting}
      />
    );
  }
  // A Figma or pen.dev file starts a design of its own, named by it: chosen, or dropped on the list.
  const fromFile = (file: File | null) => {
    if (file === null) return;
    if (designFileOf(file) === null) return setFailure(NOT_A_DESIGN_FILE);
    start({ kind: "file", file });
  };
  const takesFiles = starts && !(props.listSaved === "read" && away !== null);
  return (
    <FileDrop disabled={!takesFiles || starting} onFile={fromFile}>
      <header className="flex items-center gap-3">
        <Text className="flex-1" render={<h2 />} variant="heading">
          Designs
        </Text>
        {props.listSaved === "read" && away !== null ? (
          <AwayLine away={away} />
        ) : starts || props.waiting === true ? (
          <Group>
            <Button
              aria-busy={!starts || undefined}
              disabled={starting || !starts}
              onClick={() => props.onWayIn("start")}
              size="sm"
              variant="primary"
            >
              {starting || !starts ? (
                <Spinner aria-hidden="true" />
              ) : (
                <PlusIcon aria-hidden="true" />
              )}
              New design
            </Button>
            <GroupSeparator />
            <Menu>
              <MenuTrigger
                disabled={starting || !starts}
                render={<Button aria-label="More ways to start" size="icon-sm" variant="primary" />}
              >
                <ChevronDownIcon aria-hidden="true" />
              </MenuTrigger>
              <MenuPopup align="end" side="bottom">
                <MenuItem onClick={() => void chooseDesignFile().then(fromFile)}>
                  <FileUpIcon aria-hidden="true" />
                  From a file…
                </MenuItem>
              </MenuPopup>
            </Menu>
          </Group>
        ) : null}
      </header>
      {said}
      {list.designs.length === 0 ? null : (
        <>
          <KeysToFirstRow />
          {/* Its rows' names stand under the heading's first letter; a row's lit ground hangs
              past it. */}
          <List className="-mx-2.5">
            {designs.map((design, index) => (
              <DesignRow
                design={design}
                first={index === 0}
                mate={props.mate}
                drawers={props.drawers(design)}
                key={design.path}
                now={props.now}
                onAct={
                  props.onAct === undefined ? undefined : (act) => props.onAct?.(design.path, act)
                }
                onOpen={() => props.onOpen(design.path)}
                picture={props.picture}
                waiting={props.waiting === true}
              />
            ))}
          </List>
        </>
      )}
      {list.elsewhere.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <Text render={<h3 />} variant="label">
            {`Only with ${props.mate}`}
          </Text>
          <List className="-mx-2.5">
            {list.elsewhere.map((design) => (
              <ElsewhereRow
                design={design}
                key={design.path}
                onMove={
                  props.onMove === undefined
                    ? undefined
                    : () => props.onMove?.(design.path) ?? Promise.resolve(null)
                }
                onOpen={() => props.onOpen(design.path)}
                picture={props.picture}
              />
            ))}
          </List>
        </section>
      )}
    </FileDrop>
  );
}

/**
 * A new design, one page: its name, then the wall it starts from. From words and Empty are the
 * wall's first two cards, the styles follow; the feels narrow the styles.
 */
function StartDesign(props: {
  readonly mate: string;
  /** Back to the Mate's designs; none while there is no design to go back to. */
  readonly back: (() => void) | undefined;
  readonly name: string;
  readonly onName: (name: string) => void;
  /** The Mate's server keeps designs in the project; an older one has nowhere for a new one. */
  readonly kept: boolean;
  readonly onStart: (begin: { readonly kind: "words" | "empty" | "app" }) => void;
  /** The conversation's code is known: "From your app" can start from it. */
  readonly fromApp: boolean;
  readonly system: AppSystemOffer;
  readonly systemStands: boolean;
  readonly onSystem: DesignPanelViewProps["onSystem"];
  readonly onPick: (picked: PickedStyle) => void;
  readonly starting: boolean;
  readonly said: ReactNode;
  readonly looks: ReadonlyArray<ProjectLook>;
}) {
  const nameId = useId();
  const blocked = props.starting || !props.kept;
  // Come from the list by its press, the name is the first thing typed: its field has the keys.
  // A first design, which stands here by itself, leaves them where they are (the chat's box).
  const nameField = useRef<HTMLInputElement>(null);
  const cameByPress = props.back !== undefined;
  useEffect(() => {
    if (cameByPress) nameField.current?.focus({ preventScroll: true });
  }, [cameByPress]);
  return (
    <StylePicker
      disabled={blocked}
      first={
        <>
          {/* The app's own system leads the wall: its card is drawn from the app itself. It and
              "From your app" stand from the first frame, waiting while the app is read: nothing
              comes later to push the ways to start down under a press. */}
          <SystemCard
            disabled={blocked}
            offer={props.system}
            onPick={props.onPick}
            opens={props.systemStands}
          />
          {/* One place of the wall for the ways that are no style, so its first row shows styles.
              Its one column shrinks with the wall's: a long line never runs its cards out of it. */}
          <div className="grid grid-cols-1 grid-rows-3 gap-4">
            <StartCard
              disabled={blocked || !props.fromApp}
              icon={<AppWindowIcon />}
              line="Its theme, components and a page"
              onClick={() => props.onStart({ kind: "app" })}
              title="From your app"
            />
            <StartCard
              disabled={blocked}
              icon={<MessageSquareTextIcon />}
              line={`${props.mate} draws it`}
              onClick={() => props.onStart({ kind: "words" })}
              title="From words"
            />
            <StartCard
              disabled={blocked}
              icon={<SquareDashedIcon />}
              line="One blank page"
              onClick={() => props.onStart({ kind: "empty" })}
              title="Empty"
            />
          </div>
        </>
      }
      lead={
        <>
          {props.back === undefined ? null : (
            <Button onClick={props.back} size="sm" variant="ghost">
              <ChevronLeftIcon aria-hidden="true" />
              Designs
            </Button>
          )}
          <div className="flex w-72 max-w-full min-w-0 flex-col gap-1.5">
            <Text render={<label htmlFor={nameId} />} variant="label">
              Name your design
            </Text>
            <Input
              id={nameId}
              onChange={(event) => props.onName(event.target.value)}
              placeholder="Untitled"
              ref={nameField}
              value={props.name}
            />
          </div>
          {props.onSystem === undefined ? null : (
            // Beside the name, on its line: what every card below starts on.
            <label className="flex h-9 items-center gap-2">
              <Switch
                checked={props.onSystem.on}
                disabled={blocked}
                onCheckedChange={props.onSystem.set}
              />
              <Text variant="label">On the design system</Text>
            </label>
          )}
        </>
      }
      looks={props.looks}
      onPick={props.onPick}
      said={props.kept ? props.said : <Failure cause={`Update ${props.mate} to draw here.`} />}
    />
  );
}

/** A way to start that is no style, as a card of the wall: its sign, its name, what comes of it. */
function StartCard(props: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly line: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Card
      onClick={props.onClick}
      pressable
      render={<button disabled={props.disabled} type="button" />}
    >
      <span className="flex min-w-0 flex-1 items-center px-2">
        <Row lead={<LogoTile>{props.icon}</LogoTile>} line={props.line} title={props.title} />
      </span>
    </Card>
  );
}

/** A design only this Mate has: it opens as any, and one press makes it the project's. */
function ElsewhereRow(props: {
  readonly design: ListedDesign;
  readonly picture: DesignPanelViewProps["picture"];
  readonly onOpen: () => void;
  readonly onMove: (() => Promise<string | null>) | undefined;
}) {
  const { design } = props;
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pages, setPages] = useState<number | null>(null);
  const moves = props.onMove;
  const move = () => {
    if (moves === undefined) return;
    setMoving(true);
    setFailure(null);
    void moves().then((why) => {
      setMoving(false);
      setFailure(why);
    });
  };
  return (
    <div className="flex min-w-0 flex-col">
      {/* The same row as a design of the project's, with the one press that brings it there. */}
      <Row
        badges={<Text variant="meta">{pages === null ? null : countWords(pages, "page")}</Text>}
        control={
          moves === undefined ? undefined : (
            <Button
              aria-busy={moving}
              disabled={moving}
              onClick={move}
              size="sm"
              variant="secondary"
            >
              {moving ? <Spinner size="xs" /> : null}
              Move to the project
            </Button>
          )
        }
        onPress={props.onOpen}
        pressable
        reading={
          <span className="mt-2 mb-2 block h-28 min-w-0">
            {props.picture(design.path, { screens: design.screens, onPages: setPages })}
          </span>
        }
        title={design.name}
      />
      {failure === null ? null : <Failure cause={failure} />}
    </div>
  );
}

/**
 * Back from a design ("All designs", by Enter too) the keys were on what went with it: the list's
 * first design takes them, never the page's start, nine presses away. Before the person did
 * anything (a page load) they stay where they are.
 */
function KeysToFirstRow() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!navigator.userActivation.hasBeenActive || (active !== null && active !== document.body))
      return;
    mark.current?.nextElementSibling
      ?.querySelector<HTMLElement>("[data-slot=row-press]")
      ?.focus({ preventScroll: true });
  }, []);
  return <span hidden ref={mark} />;
}

/**
 * A design in the list: its name and where it stands on one line, who drew it last and when at
 * the line's end, and under it its screens as a line of sheets. The whole of it opens the design;
 * the first, the one last drawn in, stands taller.
 */
function DesignRow(props: {
  readonly design: ListedDesign;
  readonly mate: string;
  /** Who drew it last. */
  readonly drawers: ReactNode;
  readonly picture: DesignPanelViewProps["picture"];
  readonly now: number;
  /** Its Mate's own list is still to come: its acts stand, waiting in their press. */
  readonly waiting: boolean;
  /** The list's first: its sheets stand taller. */
  readonly first: boolean;
  readonly onOpen: () => void;
  readonly onAct?: ((act: DesignAct) => void) | undefined;
}) {
  const { design } = props;
  // Where it stands, in its word alone (`designStanding`): a colleague sees which is merged.
  const standing = designStanding(design, props.mate, false);
  // Its pages once its card read them: a count of its files would count shapes lying loose.
  const [pages, setPages] = useState<number | null>(null);
  const said = [
    ...(pages === null ? [] : [countWords(pages, "page")]),
    ...(standing === null || !standing.listed ? [] : [standing.word]),
  ].join(" · ");
  return (
    <Row
      badges={<Text variant="meta">{said}</Text>}
      control={
        props.onAct === undefined ? (
          props.waiting ? (
            <Button aria-label={`More for ${design.name}`} disabled size="icon-sm" variant="ghost">
              <EllipsisIcon />
            </Button>
          ) : undefined
        ) : (
          <Menu>
            <MenuTrigger
              render={
                <Button aria-label={`More for ${design.name}`} size="icon-sm" variant="ghost" />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => props.onAct?.("rename")}>Rename</MenuItem>
              <MenuItem onClick={() => props.onAct?.("duplicate")}>Duplicate</MenuItem>
              <MenuItem onClick={() => props.onAct?.("delete")} variant="destructive">
                Delete
              </MenuItem>
            </MenuPopup>
          </Menu>
        )
      }
      meta={
        <span className="flex items-center gap-2">
          {props.drawers}
          {agoWords(design.changedAt, props.now, { style: "compact" })}
        </span>
      }
      onPress={props.onOpen}
      pressable
      reading={
        <span className={`mt-2 mb-2 block min-w-0 ${props.first ? "h-40" : "h-28"}`}>
          {props.picture(design.path, { screens: design.screens, onPages: setPages })}
        </span>
      }
      title={design.name}
    />
  );
}

/** In place of a design that does not stand: why, and the way on. */
/** The Mate's words while it is away, and its press: in the list's head, beside its name. */
function AwayLine({ away }: { readonly away: MateAwayLine }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate">
        <Text variant="remark">{away.words}</Text>
      </span>
      {away.control ?? (away.press === null ? null : <AwayPress press={away.press} />)}
    </span>
  );
}

function AwayPress({ press }: { readonly press: NonNullable<MateAwayLine["press"]> }) {
  return (
    <Button
      aria-busy={press.busy || undefined}
      disabled={press.busy}
      onClick={press.onPress}
      size="sm"
      variant="secondary"
    >
      {press.busy ? <Spinner aria-hidden /> : null}
      {press.label}
    </Button>
  );
}

/**
 * Away with nothing of the project's to draw, on the well: the Mate's words and its press where the
 * panel says them, else only when it opens (`title`).
 */
function MateAwayWell(props: {
  readonly away: MateAwayLine | null;
  readonly title: string;
  readonly line: string;
  readonly onList?: () => void;
}) {
  const { away } = props;
  return (
    <NoDesign
      line={props.line}
      onList={props.onList}
      press={
        away === null
          ? null
          : (away.control ?? (away.press === null ? null : <AwayPress press={away.press} />))
      }
      title={away?.words ?? props.title}
    />
  );
}

function NoDesign(props: {
  /** It comes by itself. */
  readonly waiting?: boolean;
  readonly title: string;
  /** Under the title; absent where the title and its press say it all. */
  readonly line?: string;
  /** Before the way to the list. */
  readonly press?: ReactNode;
  /** The way to the list; absent on the list itself. */
  readonly onList?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-1 p-4">
      <Card className="flex-1" size="md" variant="well">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          {props.waiting === true ? <Spinner aria-hidden size="md" /> : null}
          <Text render={<h2 />} variant="headline">
            {props.title}
          </Text>
          {props.line === undefined ? null : (
            <Text render={<p />} variant="description">
              {props.line}
            </Text>
          )}
          <div className="flex items-center gap-2">
            {props.press}
            {props.onList === undefined ? null : (
              <Button onClick={props.onList} size="sm" variant="secondary">
                All designs
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

/** The asked design, not in this Mate yet: it opens here by itself once it arrives. */
function OnItsWay(
  props: DesignPanelViewProps & {
    readonly coming: { readonly name: string; readonly from: string | null };
  },
) {
  const { coming } = props;
  return (
    <NoDesign
      line={
        coming.from === null
          ? `It opens here as soon as it reaches ${props.mate}.`
          : `It opens here as soon as ${coming.from}'s save reaches ${props.mate}.`
      }
      onList={() => props.onWayIn("list")}
      title={`${coming.name} is on its way`}
      waiting
    />
  );
}

/** A design deleted while it was open: by whom, and brought back whole from here. */
function GoneDesign(props: DesignPanelViewProps & { readonly source: DesignSource }) {
  const { onBringBack, source } = props;
  const [going, setGoing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const back = source.mayEdit ? (source.gone?.back ?? null) : null;
  const words = goneWords(source.gone ?? null, props.personId ?? null);
  const press =
    back === null || onBringBack === undefined ? null : (
      <Button
        aria-busy={going}
        disabled={going}
        onClick={() => {
          setGoing(true);
          setFailure(null);
          void onBringBack(back).then((why) => {
            setGoing(false);
            setFailure(why);
          });
        }}
        size="sm"
      >
        {going ? <Spinner size="xs" /> : null}
        Bring it back
      </Button>
    );
  return (
    <>
      <NoDesign
        line={press === null ? words.line : "Bringing it back returns all of it, for everyone."}
        onList={() => props.onWayIn("list")}
        press={press}
        title={words.title}
      />
      {failure === null ? null : <Failure cause={failure} />}
    </>
  );
}

function OpenDesign(props: DesignPanelViewProps & { readonly source: DesignSource }) {
  const { source } = props;
  const away = props.away ?? null;
  const body =
    source.state === "reading" && source.saved === "none" ? (
      <MateAwayWell
        away={away}
        title={`This design opens once ${props.mate} answers`}
        line={
          away === null
            ? "The project holds no save of it to show meanwhile."
            : `This design opens once ${props.mate} answers.`
        }
        onList={() => props.onWayIn("list")}
      />
    ) : source.state === "behind" ? (
      // Its Mate speaks an older form of designs: it opens by itself once the Mate is updated.
      <NoDesign
        onList={() => props.onWayIn("list")}
        press={props.mateSettings}
        title={`Update ${props.mate} to open this design`}
      />
    ) : source.state === "gone" ? (
      <GoneDesign {...props} />
    ) : source.state === "refused" ? (
      <NoDesign
        line={`Working with ${props.mate} opens it.`}
        onList={() => props.onWayIn("list")}
        title="You can't open this design"
      />
    ) : (
      props.canvas
    );
  return <div className="relative flex min-h-0 flex-1 flex-col">{body}</div>;
}
