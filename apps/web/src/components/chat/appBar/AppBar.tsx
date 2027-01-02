/**
 * The app bar: a project's header, read left to right. At its start the switcher, two places side
 * by side on one ground: the project and its Mate, the one the person stands on raised. The raised
 * Mate is a menu of its own, its settings, its app on main as a second level and its workspace's
 * pages; the Mate's crews follow it,
 * and in a crewmate's conversation that crewmate stands raised in their place. At its end what the
 * person acts on: the Mate's work, which opens as a panel (`TasksPanel`) with the project's release
 * at its foot; off the Mate its place leads to the Board, then Release opens the release's card. On
 * the Board, whose Merged lane offers the release, the same press stands pressed in, and lets go
 * back to where the reader came from.
 *
 * As its column narrows the presses fold to their marks by the column's own width, never the
 * window's: first the tasks' words, then the project's name.
 *
 * It draws `mateBar`'s answer and decides nothing; the panel's rows, the crews' card and the
 * release's card come in as slots.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { crewsSaid as crewsSaidOf } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import {
  MATE_BAR_WORDS,
  type BarHere,
  type MateBar,
  type MateBarRelease,
  type ReleaseOpens,
} from "@t3tools/client-runtime/zerops/mateBar";
import {
  ChevronDownIcon,
  FolderIcon,
  GlobeIcon,
  MailIcon,
  RocketIcon,
  SettingsIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Sheet, SheetPopup, SheetTrigger } from "~/components/ui/sheet";
import { Text } from "~/components/ui/text";
import { LeaveDialogContext } from "~/components/zerops/gitBrowser/GitBrowserLink";
import { CrewLights, type CrewsPart } from "~/components/zerops/crew/CrewLights";
import { MateFace, type MateFaceProps } from "~/components/zerops/primitives";
import type { MateFaceCue } from "~/zerops/mateMoments.logic";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useFoldsForAsk } from "~/zerops/inFront";

import { RELEASE_MARK } from "./releaseMark";
import { tasksPanelView } from "./tasksPanel.logic";
import { TasksPanel, type ReleaseCardShown, type TasksPanelContent } from "./TasksPanel";
import { registerThreadSyncSlot } from "../threadSyncSlot";

/** A face as the bar wears it. */
export interface BarFace {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: MateMarkState;
  /** The moments it greets, first the one that wins (`mateFace`'s and the header's own). */
  readonly cues?: ReadonlyArray<MateFaceCue> | undefined;
  /** Its state is read: only then does it greet a change. */
  readonly known?: boolean | undefined;
  readonly restarting?: boolean | undefined;
}

/**
 * Which of the bar's popups stands open on its first frame: the design harness opens one;
 * `appOnMain` is the Mate's menu with its app on main open.
 */
type AppBarOpen =
  | "mate"
  | "appOnMain"
  | "crewmate"
  | "crew"
  | "tasks"
  | "release"
  | { readonly task: number };

export interface AppBarViewProps {
  readonly bar: MateBar;
  /** The current Mate; without one its part, its crews and its tasks are absent. */
  readonly mate: BarFace | null;
  /** The place the person stands on: the project's part stands raised on its pages and its Board. */
  readonly here: BarHere;
  /**
   * In a crewmate's conversation, the crewmate, by its crew and handle: it is the place the reader
   * stands on, raised by name among its crew with its own menu (`menu`; on a phone `sheet`), and the
   * Mate's part goes to the Mate's own conversation (`onMate`).
   */
  readonly crewmate?:
    | {
        readonly crewId: string;
        readonly handle: string;
        readonly said: string;
        /** Its own items; `null` where the reader is offered none. */
        readonly menu: ReactNode | null;
        readonly sheet?: ((close: () => void) => ReactNode) | undefined;
      }
    | null
    | undefined;
  readonly project: { readonly name: string } | null;
  /** After the Mate's name in its own conversation: its services that never built. */
  readonly notBuilt?: ReactNode;
  /** The Mate's work panel: its rows' presses, where they open, its places and its Board. */
  readonly tasks: TasksPanelContent;
  /** The Mate's settings; `null` where its project's Mates do not list it. */
  readonly onSettings?: (() => void) | null | undefined;
  /** Marks its last answer unread; `null` where it has answered nothing yet. */
  readonly onMarkUnread?: (() => void) | null | undefined;
  /**
   * The Mate's app on main as its card's pop draws it (`MateMainPreviewPop`): its menu's second
   * level, on a phone whole in its sheet; `null` where the Mate stands in no project.
   */
  readonly appOnMain?: ReactNode | null | undefined;
  /**
   * The crews' card: the crew that stands whole, person by person, and the Mate's others; in a
   * crewmate's conversation, with that crewmate marked and its own presses. `close` shuts it as a
   * press opens another conversation.
   */
  readonly crewPopover: ((close: () => void) => ReactNode) | null;
  /** The workspace's pages; `null` where the person is offered none. */
  readonly panelMenu: ReactNode | null;
  /** The same pages on a phone, as a sheet's rows; `close` shuts the sheet as one opens. */
  readonly panelSheet?: ((close: () => void) => ReactNode) | undefined;
  /** Goes to the Board; on the Board, back to the page it was opened from. */
  readonly onBoard: () => void;
  /** Goes to the project's page. */
  readonly onProject?: (() => void) | undefined;
  /** A right press on the project: its acts, as its row in the left menu lists them. */
  readonly onProjectMenu?: ((event: MouseEvent<HTMLElement>) => void) | undefined;
  /** The release's card, `close` shutting it as a press leads elsewhere; `null`: no Release here. */
  readonly releaseCard: ((shown: ReleaseCardShown) => ReactNode) | null;
  /** Opens what has a sheet of its own (a roll back, a first Put live), from its press. */
  readonly onReleaseSheet?:
    | ((opens: Exclude<ReleaseOpens, { readonly kind: "card" }>, from: HTMLElement | null) => void)
    | undefined;
  /** Goes to the Mate's own conversation. */
  readonly onMate?: (() => void) | undefined;
  readonly open?: AppBarOpen | undefined;
  /**
   * The Mate's tasks were asked for from off its conversation (`useOpenMateTasks`): the panel
   * opens, and `onTasksAskTaken` clears the ask, once, where the bar draws its tasks.
   */
  readonly tasksAsked?: boolean | undefined;
  readonly onTasksAskTaken?: (() => void) | undefined;
  /**
   * Holds the Mate's own face where a conversation's opening hands its face over
   * (`ConversationOpeningAvatar`); without it, the face stands as it is.
   */
  readonly mateFaceSlot?: ((face: ReactElement<MateFaceProps>) => ReactNode) | undefined;
}

/** A popup takes focus into itself only when a key opened it: a press opens it calm. */
const keyboardOpens = (openType: string) => openType === "keyboard";

/** The crews' card opens once the pointer rests on them, and stays while it crosses into it. */
const CARD_OPENS_MS = 120;
const CARD_CLOSES_MS = 160;

/** How the crews' card stands: under what, on which side of it, and what it draws. */
interface CrewsStand {
  readonly align: "center" | "start";
  readonly anchor: ComponentProps<typeof PopoverPopup>["anchor"];
  readonly card: AppBarViewProps["crewPopover"];
}

const PLACE_PRESS = "group/place flex min-w-0";
/** The Mate the reader is with keeps its name whole where names have room: the project's gives way. */
const MATE_PRESS = "group/place flex min-w-0 @md/app-bar:shrink-0";
/** A place drawn as its mark alone keeps its width. */
const MARK_PRESS = "group/place flex shrink-0";

function BarMateFace({
  face,
  size,
  ring,
  still = false,
}: {
  readonly face: BarFace;
  readonly size: 20 | 24 | 124;
  /** It works itself: the turning ring. Its crewmates, beside it, wear their own. */
  readonly ring?: boolean | undefined;
  /** It wears its state and plays nothing: a mark on the work's drawing, not the Mate at work. */
  readonly still?: boolean | undefined;
}) {
  return (
    <MateFace
      className={still ? "animate-none! **:animate-none!" : undefined}
      cues={still ? undefined : face.cues}
      greets={!still && face.known !== undefined}
      known={face.known ?? true}
      restarting={still ? undefined : face.restarting}
      ring={ring}
      shape={face.shape}
      size={size}
      state={face.state}
      tint={face.tint}
      // Looking over the rule in the Mate's empty panel, it is large and alone: its eyes follow.
      tracks={size === 124}
    />
  );
}

/**
 * The place the reader stands on, raised with a ⌄: a menu of what is its own (`menu`), then its
 * Mate's pages; on a phone the same as a sheet of finger-sized rows. Its name alone where
 * the reader is offered none of them. Any other place on the bar is one press that goes there.
 */
function PlaceMenu({
  label,
  shrinks = false,
  joins = false,
  look,
  menu,
  sheet,
  panelMenu,
  panelSheet,
  open = false,
}: {
  readonly label: string;
  /** Its name gives way where the bar is short; else it keeps its width. */
  readonly shrinks?: boolean;
  /** Its menu's last rows stand in one group with the pages' first (its app beside Browser). */
  readonly joins?: boolean;
  readonly look: (chevron: ReactNode) => ReactNode;
  readonly menu: ((close: () => void) => ReactNode) | null;
  readonly sheet: ((close: () => void) => ReactNode) | null;
  readonly open?: boolean;
} & Pick<AppBarViewProps, "panelMenu" | "panelSheet">) {
  const phone = useMediaQuery("max-sm");
  const [shown, setShown] = useState(open);
  const close = () => setShown(false);
  useFoldsForAsk(shown, close);
  if (menu === null && panelMenu === null)
    return (
      <span aria-current="page" aria-label={label} className="flex min-w-0">
        {look(null)}
      </span>
    );
  const press = (
    <Button
      aria-current="page"
      aria-label={label}
      className={shrinks ? MATE_PRESS : MARK_PRESS}
      shape="round"
      variant="bare"
    />
  );
  const looks = look(
    <ChevronDownIcon
      aria-hidden="true"
      className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-data-popup-open/place:rotate-180 motion-reduce:transition-none"
    />,
  );
  if (phone && panelSheet !== undefined)
    return (
      <Sheet onOpenChange={setShown} open={shown}>
        <SheetTrigger render={press}>{looks}</SheetTrigger>
        <SheetPopup
          aria-label={label}
          grab
          initialFocus={keyboardOpens}
          showCloseButton={false}
          side="bottom"
        >
          {sheet === null ? null : <div className="grid px-2">{sheet(close)}</div>}
          {panelMenu === null ? null : panelSheet(close)}
        </SheetPopup>
      </Sheet>
    );
  return (
    <Menu onOpenChange={setShown} open={shown}>
      <MenuTrigger render={press}>{looks}</MenuTrigger>
      <MenuPopup align="start" sideOffset={8} width="md">
        {menu === null ? null : menu(close)}
        {panelMenu === null ? null : (
          <>
            {menu === null || joins ? null : <MenuSeparator />}
            {panelMenu}
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

/**
 * The Mate's own place: its settings and its app on main, a second level of its menu, on a phone
 * whole under the settings. A press in the app on main that leads elsewhere (an address, the tasks)
 * closes the menu or sheet holding it.
 */
function MatePlaceMenu({
  mate,
  look,
  open,
  openMain = false,
  onSettings,
  onMarkUnread,
  appOnMain,
  panelMenu,
  panelSheet,
}: {
  readonly mate: BarFace;
  readonly look: (chevron: ReactNode) => ReactNode;
  readonly open: boolean;
  /** Its app on main stands open too, on the first frame (the menu's second level). */
  readonly openMain?: boolean;
} & Pick<
  AppBarViewProps,
  "onSettings" | "onMarkUnread" | "appOnMain" | "panelMenu" | "panelSheet"
>) {
  const settings = onSettings ?? null;
  const markUnread = onMarkUnread ?? null;
  const main = appOnMain ?? null;
  const first = settings !== null || markUnread !== null;
  const own = first || main !== null;
  return (
    <PlaceMenu
      label={own || panelMenu !== null ? MATE_BAR_WORDS.mateMenu(mate.name) : mate.name}
      look={look}
      joins
      menu={
        !own
          ? null
          : (close) => (
              <>
                {settings === null ? null : (
                  <MenuItem density="roomy" onClick={settings}>
                    <SettingsIcon />
                    {MATE_BAR_WORDS.settings(mate.name)}
                  </MenuItem>
                )}
                {markUnread === null ? null : (
                  <MenuItem density="roomy" onClick={markUnread}>
                    <MailIcon />
                    {MATE_BAR_WORDS.markUnread}
                  </MenuItem>
                )}
                {!first || (main === null && panelMenu === null) ? null : <MenuSeparator />}
                {main === null ? null : (
                  <MenuSub defaultOpen={openMain}>
                    <MenuSubTrigger density="roomy">
                      <GlobeIcon />
                      {MAIN_PREVIEW_WORDS.title(mate.name)}
                    </MenuSubTrigger>
                    <MenuSubPopup aria-label={MAIN_PREVIEW_WORDS.title(mate.name)} width="fit">
                      <LeaveDialogContext value={close}>
                        <div className="p-2">{main}</div>
                      </LeaveDialogContext>
                    </MenuSubPopup>
                  </MenuSub>
                )}
              </>
            )
      }
      open={open}
      panelMenu={panelMenu}
      panelSheet={panelSheet}
      shrinks
      sheet={
        !own
          ? null
          : (close) => (
              <>
                {settings === null ? null : (
                  <Row
                    lead={<SettingsIcon />}
                    onClick={() => {
                      close();
                      settings();
                    }}
                    pressable
                    render={<button type="button" />}
                    size="touch"
                    title={MATE_BAR_WORDS.settings(mate.name)}
                  />
                )}
                {markUnread === null ? null : (
                  <Row
                    lead={<MailIcon />}
                    onClick={() => {
                      close();
                      markUnread();
                    }}
                    pressable
                    render={<button type="button" />}
                    size="touch"
                    title={MATE_BAR_WORDS.markUnread}
                  />
                )}
                {main === null ? null : (
                  // A phone has no second level: it stands whole under the settings, its heading
                  // saying how it stands, as wide as the sheet; its own row on the sheet's rows' edge.
                  <LeaveDialogContext value={close}>
                    <div className="grid grid-cols-1 px-3 pt-2 pb-3">{main}</div>
                  </LeaveDialogContext>
                )}
              </>
            )
      }
    />
  );
}

/**
 * Release's place while HQ has said nothing of the application's releases: its own box at rest,
 * unseen, so the work button beside it stands where it will (it jumped 124 px left as Release came).
 */
function ReleaseRoom() {
  return (
    <span aria-hidden="true" className="invisible flex">
      <Button shape="round" size="bar" tabIndex={-1} variant="secondary">
        <RocketIcon />
        <span className="hidden @md/app-bar:inline">{MATE_BAR_WORDS.release.rest}</span>
        <span className="size-3.5" />
      </Button>
    </span>
  );
}

/** Whether the bar has stood past its own reading: a count that mounts after that is news. */
const BAR_READING_MS = 2_000;
const BarDrawnContext = createContext<{ readonly current: boolean } | null>(null);

/**
 * A count in the bar. One that comes to a standing bar opens its room as it fades in, so what
 * stands beside it slides over and never jumps; one the bar reads as it opens is simply there.
 */
function BarCount({ children }: { readonly children: ReactNode }) {
  const drawn = use(BarDrawnContext);
  const [arrives] = useState(() => drawn?.current === true);
  return (
    <span
      className={cn(
        "grid grid-cols-[1fr]",
        arrives &&
          "transition-[grid-template-columns,opacity] duration-200 ease-out-strong motion-reduce:transition-none starting:grid-cols-[0fr] starting:opacity-0",
      )}
    >
      <span className="min-w-0 overflow-clip">{children}</span>
    </span>
  );
}

const releaseWord = (release: MateBarRelease): string =>
  release.word ?? MATE_BAR_WORDS.release[release.look];

/** The button's words to a screen reader: its word, then what waits. */
const releaseLabel = (release: MateBarRelease): string => {
  const said = releaseWord(release);
  const word = release.version === undefined ? said : `${said} ${release.version}`;
  return release.waits === null ? word : `${word}, ${MATE_BAR_WORDS.releaseWaits(release.waits)}`;
};

/** Release: the release's card under it, or at once the sheet of what has no card. */
function ReleasePart({
  release,
  defaultOpen,
  releaseCard,
  onReleaseSheet,
}: {
  readonly release: MateBarRelease;
  readonly defaultOpen: boolean;
  readonly releaseCard: NonNullable<AppBarViewProps["releaseCard"]>;
} & Pick<AppBarViewProps, "onReleaseSheet">) {
  const [open, setOpen] = useState(defaultOpen);
  const close = () => {
    setOpen(false);
  };
  const { opens } = release;
  const mark = RELEASE_MARK[release.look];
  // What waits for a release stays off the button: it reads the same whether or not work waits,
  // and its card says what the next release takes. A run or a failure still says itself.
  const glyph = mark ?? <RocketIcon aria-hidden="true" />;
  const words = (
    <>
      {glyph}
      {/* A failed release says so at every width: its mark alone names nothing. */}
      {release.look === "failed" ? (
        <span className="@md/app-bar:hidden">
          {release.word ?? MATE_BAR_WORDS.releaseFailedShort}
        </span>
      ) : null}
      <span className="hidden @md/app-bar:inline">{releaseWord(release)}</span>
      {/* What just went live, quietly beside the word; the card names it whole. */}
      {release.version === undefined ? null : (
        <Text className="hidden @md/app-bar:inline" render={<span />} variant="meta">
          {release.version}
        </Text>
      )}
    </>
  );
  const described = [release.said, release.detail].filter(Boolean).join(" · ");
  const press = (
    <Button
      aria-description={described}
      aria-label={releaseLabel(release)}
      className="group/release [--mark-ground:var(--color-popover)]"
      shape="round"
      size="bar"
      variant="secondary"
    />
  );
  if (opens.kind !== "card")
    return (
      <Button
        aria-description={described}
        aria-label={releaseLabel(release)}
        className="[--mark-ground:var(--color-popover)]"
        onClick={(event) => onReleaseSheet?.(opens, event.currentTarget)}
        shape="round"
        size="bar"
        variant="secondary"
      >
        {words}
      </Button>
    );
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={press}>
        {words}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 transition-transform duration-200 ease-out-strong group-data-popup-open/release:rotate-180 motion-reduce:transition-none"
        />
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        collisionPadding={8}
        data-zerops-surface="app-bar-release"
        initialFocus={keyboardOpens}
        padding="none"
        sideOffset={8}
        width="xl"
      >
        {/* A site opened beside the chat from it closes it, so the panel shows. */}
        <LeaveDialogContext value={close}>
          {releaseCard({ tag: opens.tag, close })}
        </LeaveDialogContext>
      </PopoverPopup>
    </Popover>
  );
}

export function AppBarView({
  bar,
  mate,
  here,
  crewmate = null,
  project,
  notBuilt = null,
  tasks,
  onSettings = null,
  onMarkUnread = null,
  appOnMain = null,
  crewPopover,
  panelMenu,
  panelSheet,
  onBoard,
  onProject,
  onProjectMenu,
  releaseCard,
  onReleaseSheet,
  onMate,
  open,
  tasksAsked = false,
  onTasksAskTaken,
  mateFaceSlot,
}: AppBarViewProps) {
  const opensTask = typeof open === "object" ? open.task : undefined;
  const [tasksOpen, setTasksOpen] = useState(
    open === "tasks" || opensTask !== undefined || (open === "release" && mate !== null),
  );
  const [tasksFrom, setTasksFrom] = useState<HTMLElement | null>(null);
  const [crewsOpen, setCrewsOpen] = useState(open === "crew");
  const [crewsAt, setCrewsAt] = useState<HTMLElement | null>(null);
  const crewsStand: CrewsStand = {
    align: crewmate === null ? "center" : "start",
    anchor: crewsAt,
    card: crewPopover,
  };
  // The press that shuts the card may open a crewmate's conversation, which redraws the bar it
  // hangs from and the card for that crewmate: it leaves from where it stood, as it was.
  const [crewsLeft, setCrewsLeft] = useState<CrewsStand | null>(null);
  const showCrews = (next: boolean) => {
    const stood = crewsAt?.getBoundingClientRect();
    if (crewsOpen && !next && stood !== undefined)
      setCrewsLeft({ ...crewsStand, anchor: { getBoundingClientRect: () => stood } });
    setCrewsOpen(next);
  };
  const closeCrews = () => showCrews(false);
  const crewsShown = crewsOpen ? crewsStand : (crewsLeft ?? crewsStand);
  // Its tasks' New task dialog is written in too: a portal's input reaches the bar all the same.
  const onInput = useFoldsForAsk(tasksOpen || crewsOpen, () => {
    setTasksOpen(false);
    closeCrews();
  });
  const crews = bar.crew;
  // The Board is the project's: its part stands raised there too.
  const onBoardPlace = here === "board";
  const onProjectPlace = here === "project" || onBoardPlace;
  // Only a bar that draws the Mate's tasks takes the ask: off its conversation it waits for that bar.
  // The ask opens the panel as it comes, and is cleared once taken.
  const takesTasksAsk = tasksAsked && mate !== null && !onProjectPlace;
  const [askTaken, setAskTaken] = useState(false);
  if (takesTasksAsk !== askTaken) {
    setAskTaken(takesTasksAsk);
    if (takesTasksAsk) setTasksOpen(true);
  }
  useEffect(() => {
    if (takesTasksAsk) onTasksAskTaken?.();
  }, [onTasksAskTaken, takesTasksAsk]);
  const tasksView = tasksPanelView(bar);
  const { open: openTasks, waits } = tasksView;
  // In a Mate's conversation the release stands in its work panel; the bar's button stays where
  // there is no panel (a reader with no Mate), but on the project's page, which offers it itself.
  const inPanel = mate !== null && !onProjectPlace;
  const goes =
    releaseCard !== null &&
    bar.release !== null &&
    (bar.release.look === "releasing" ||
      bar.release.look === "rollingBack" ||
      bar.release.look === "failed")
      ? bar.release.look
      : null;
  // Merged changes the reader can release now: the work button says them in place of its tasks.
  const ready =
    releaseCard !== null && bar.release?.look === "offered" && bar.release.waits?.can === true
      ? bar.release.waits
      : null;
  const drawnRef = useRef(false);
  useEffect(() => {
    const standing = setTimeout(() => {
      drawnRef.current = true;
    }, BAR_READING_MS);
    return () => clearTimeout(standing);
  }, []);

  const mateLook = (current: BarFace) => {
    const face = <BarMateFace face={current} ring={current.state === "working"} size={20} />;
    // A face's shape sits high in its square; a pixel down centres it on the press's line.
    return (
      <span className="flex size-5 shrink-0 translate-y-px">
        {crewmate === null && mateFaceSlot !== undefined ? mateFaceSlot(face) : face}
      </span>
    );
  };

  // The Mate's crews after it, off the project's own pages; in a crewmate's conversation that
  // crewmate is its own place among them, and the parts around it open the one card.
  const crewsCard = (part: ReactNode, place: CrewsPart) => (
    <PopoverTrigger
      aria-label={
        mate === null || crews === null ? undefined : crewsSaidOf(mate.name, crews.crewmates)
      }
      closeDelay={CARD_CLOSES_MS}
      delay={CARD_OPENS_MS}
      openOnHover
      render={
        <Button
          className={cn(
            "group/place shrink-0",
            place === "after" ? "hidden @2xl/app-bar:flex" : "flex",
            place === "narrow-before" && "@2xl/app-bar:hidden",
          )}
          shape="round"
          variant="bare"
        />
      }
    >
      <PlaceSwitchItem place={`crews-${place}`}>{part}</PlaceSwitchItem>
    </PopoverTrigger>
  );
  const crewPlace =
    mate === null || crews === null || onProjectPlace ? null : (
      <Popover onOpenChange={showCrews} open={crewsOpen}>
        <span
          className="flex shrink-0 items-center [--mark-ground:var(--place-switch-ground)] [--menu-ground:var(--place-switch-ground)]"
          ref={setCrewsAt}
        >
          <CrewLights
            card={crewsCard}
            crews={crews.crews}
            open={crewmate}
            raise={(look) =>
              crewmate === null ? null : (
                <PlaceMenu
                  label={crewmate.said}
                  look={(chevron) => (
                    <PlaceSwitchItem
                      className="[--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
                      place="crewmate"
                      raised
                    >
                      {look}
                      {chevron}
                    </PlaceSwitchItem>
                  )}
                  menu={crewmate.menu === null ? null : () => crewmate.menu}
                  open={open === "crewmate"}
                  panelMenu={panelMenu}
                  panelSheet={panelSheet}
                  sheet={crewmate.sheet ?? null}
                />
              )
            }
          />
        </span>
        <PopoverPopup
          align={crewsShown.align}
          anchor={crewsShown.anchor}
          collisionPadding={8}
          initialFocus={keyboardOpens}
          // Its list of what is planned may outgrow the window: it stays under the bar and scrolls.
          collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
          padding="none"
          sideOffset={10}
        >
          {crewsShown.card?.(closeCrews)}
        </PopoverPopup>
      </Popover>
    );

  const boardPress = (
    <Button
      aria-label={MATE_BAR_WORDS.taskBoard}
      aria-pressed={onBoardPlace}
      data-pressed={onBoardPlace ? "" : undefined}
      onClick={onBoard}
      shape="round"
      size="bar"
      variant="secondary"
    >
      <SquareKanbanIcon aria-hidden="true" />
      <span className="hidden @2xl/app-bar:inline">{MATE_BAR_WORDS.taskBoard}</span>
    </Button>
  );

  return (
    <BarDrawnContext value={drawnRef}>
      <div
        className="@container/app-bar flex min-w-0 flex-1 items-center justify-between gap-3"
        data-app-bar=""
        onInput={onInput}
      >
        <PlaceSwitch label={mate === null ? "Project" : "Project and Mate"} name="app-bar">
          {project === null ? null : (
            <Button
              aria-current={onBoardPlace ? "true" : onProjectPlace ? "page" : undefined}
              aria-label={MATE_BAR_WORDS.projectSaid(project.name, bar.version)}
              className={
                onProjectPlace || mate === null
                  ? PLACE_PRESS
                  : cn(
                      MARK_PRESS,
                      "@md/app-bar:min-w-0 @md/app-bar:shrink",
                      // Four places are one too many for the narrowest phone: the Mate leads to it.
                      crewmate !== null && "@max-[22rem]/app-bar:hidden",
                    )
              }
              onClick={onProject}
              onContextMenu={onProjectMenu}
              shape="round"
              variant="bare"
            >
              <PlaceSwitchItem place="project" raised={onProjectPlace}>
                <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                <span
                  className={cn(
                    "max-w-48 truncate",
                    // Beside its Mate it gives way first: its folder stands for it.
                    mate !== null && !onProjectPlace && "hidden @md/app-bar:inline",
                  )}
                >
                  {project.name}
                </span>
              </PlaceSwitchItem>
            </Button>
          )}
          {mate === null ? null : here === "mate" ? (
            <MatePlaceMenu
              look={(chevron) => (
                <PlaceSwitchItem data-app-bar-mate="" place="mate" raised>
                  {mateLook(mate)}
                  {/* On the narrowest phone its face stands for it, so the chevron keeps its place;
                      with no crew after it, its name has room on every phone. */}
                  <span
                    className={cn(
                      "hidden max-w-40 truncate",
                      crewPlace === null
                        ? "@min-[14.5rem]/app-bar:inline"
                        : "@min-[17.5rem]/app-bar:inline",
                    )}
                  >
                    {mate.name}
                  </span>
                  {chevron}
                </PlaceSwitchItem>
              )}
              appOnMain={appOnMain}
              mate={mate}
              onSettings={onSettings}
              onMarkUnread={onMarkUnread}
              open={open === "mate" || open === "appOnMain"}
              openMain={open === "appOnMain"}
              panelMenu={panelMenu}
              panelSheet={panelSheet}
            />
          ) : (
            <Button
              aria-label={MATE_BAR_WORDS.back(mate.name)}
              className={MARK_PRESS}
              onClick={onMate}
              shape="round"
              variant="bare"
            >
              <PlaceSwitchItem data-app-bar-mate="" place="mate">
                {mateLook(mate)}
                {onProjectPlace ? (
                  // Off its conversation the Mate is its face; under the pointer or the focus its
                  // name and chevron slide out after it.
                  <span className="-ms-1.5 flex max-w-0 items-center gap-1.5 overflow-hidden opacity-0 transition-[max-width,margin,opacity] duration-200 ease-out-strong group-hover/place:ms-0 group-hover/place:max-w-48 group-hover/place:opacity-100 group-focus-visible/place:ms-0 group-focus-visible/place:max-w-48 group-focus-visible/place:opacity-100 motion-reduce:transition-none">
                    <span className="truncate">{mate.name}</span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  </span>
                ) : (
                  <span className="hidden @md/app-bar:inline">{mate.name}</span>
                )}
              </PlaceSwitchItem>
            </Button>
          )}
          {here === "mate" ? (
            <span className="flex h-7 shrink-0 items-center ps-1.5 empty:hidden">{notBuilt}</span>
          ) : null}
          {crewPlace}
        </PlaceSwitch>
        <div className="relative flex flex-none items-center gap-2 [-webkit-app-region:no-drag]">
          {/* The sync mark's seat hangs in the bar's free middle, outside its row: a sync of a third
              of a second pushed the buttons 28 px aside and let them back. A narrow bar has no free
              middle, and draws none. */}
          <span
            className="absolute inset-y-0 end-full me-3 hidden items-center @md/app-bar:flex"
            data-thread-sync-slot="true"
            ref={registerThreadSyncSlot}
          />
          {mate === null || onProjectPlace ? (
            project === null ? null : (
              boardPress
            )
          ) : (
            <>
              <Button
                aria-expanded={tasksOpen}
                aria-haspopup="dialog"
                aria-label={`${MATE_BAR_WORDS.workSaid(mate.name, openTasks, waits)}${goes === null || bar.release === null ? "" : `, ${releaseWord(bar.release)}`}${ready === null ? "" : `, ${MATE_BAR_WORDS.releaseWaits(ready)}`}`}
                className="[--mark-ground:var(--color-popover)]"
                data-pressed={tasksOpen ? "" : undefined}
                onClick={(event) => {
                  setTasksFrom(event.currentTarget);
                  setTasksOpen(true);
                }}
                shape="round"
                size="bar"
                variant="secondary"
              >
                {/* Its count alone: that something waits on the reader is the Needs you count's to say. */}
                {openTasks === 0 || ready !== null ? (
                  <SquareKanbanIcon aria-hidden="true" />
                ) : (
                  // A red dot on its glyph while the Mate has Drafts or pull requests open, seen from
                  // across the screen; the button's label says how many.
                  <span className="relative inline-flex shrink-0">
                    <SquareKanbanIcon aria-hidden="true" />
                    <Dot corner="top-end" tone="danger" />
                  </span>
                )}
                {/* Beside a crew's people its words come later: a name in the bar is never cut for them. */}
                <span
                  className={cn(
                    "hidden",
                    crews === null ? "@2xl/app-bar:inline" : "@3xl/app-bar:inline",
                  )}
                >
                  {MATE_BAR_WORDS.work(mate.name)}
                </span>
                {ready === null ? null : (
                  // At every width: the bar has no Release button of its own beside it.
                  // Last in the button, it stands as far from its end as from its top and bottom.
                  <span className={cn("flex", bar.unread === undefined && "-me-1.5")}>
                    <BarCount>
                      <span className="flex">
                        <Badge solid tone="info">
                          <RocketIcon aria-hidden="true" className="text-fill-ink" />
                          {ready.count === null ? null : (
                            <span className="tabular-nums">{String(ready.count)}</span>
                          )}
                        </Badge>
                      </span>
                    </BarCount>
                  </span>
                )}
                {openTasks === 0 || ready !== null ? null : (
                  <span
                    className={cn(
                      "hidden",
                      crews === null ? "@2xl/app-bar:flex" : "@3xl/app-bar:flex",
                      goes === null && bar.unread === undefined && "-me-1.75",
                    )}
                  >
                    <BarCount>
                      <span className="flex">
                        <Badge count round tone="neutral">
                          {String(openTasks)}
                        </Badge>
                      </span>
                    </BarCount>
                  </span>
                )}
                {goes === null ? null : (
                  // A release that runs or failed says so on the button that opens it.
                  <BarCount>
                    <span className="flex size-4 items-center justify-center">
                      {RELEASE_MARK[goes]}
                    </span>
                  </BarCount>
                )}
                {bar.unread === undefined ? null : (
                  // HQ sent changes this build could not read: the count beside it is not whole.
                  <TriangleAlertIcon
                    aria-label={bar.unread}
                    className="size-3.5 text-status-attention-text"
                    role="img"
                  />
                )}
              </Button>
              <TasksPanel
                view={tasksView}
                content={tasks}
                face={(size) => <BarMateFace face={mate} size={size} still={size === 20} />}
                from={tasksFrom}
                mateName={mate.name}
                onOpenChange={setTasksOpen}
                open={tasksOpen}
                opensOn={opensTask}
                opensRelease={open === "release"}
                release={
                  releaseCard === null || bar.release === null
                    ? null
                    : {
                        release: bar.release,
                        card: releaseCard,
                        onSheet: (opens) => onReleaseSheet?.(opens, tasksFrom),
                      }
                }
                working={mate.state === "working"}
              />
            </>
          )}
          {releaseCard === null || inPanel || onProjectPlace ? null : bar.release === null ? (
            <ReleaseRoom />
          ) : (
            <ReleasePart
              defaultOpen={open === "release"}
              onReleaseSheet={onReleaseSheet}
              release={bar.release}
              releaseCard={releaseCard}
            />
          )}
        </div>
      </div>
    </BarDrawnContext>
  );
}
