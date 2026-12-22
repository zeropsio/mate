/**
 * The app bar: a project's header, read left to right. At its start the switcher, two places side
 * by side on one ground: the project and its Mate, the one the person stands on raised. The raised
 * Mate is a menu of its own, its settings, its app on main as a second level and its workspace's
 * pages; the Mate's crews follow it,
 * and in a crewmate's conversation that crewmate stands raised in their place. At its end what the
 * person acts on: the Mate's work, which opens as a panel (`TasksPanel`) and off the Mate lead to
 * the Board, then Release, which opens the release's card.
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
  type ReleaseWaitMark,
  type ReleaseOpens,
} from "@t3tools/client-runtime/zerops/mateBar";
import {
  CheckIcon,
  ChevronDownIcon,
  FolderIcon,
  GlobeIcon,
  RocketIcon,
  SettingsIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
  GripIcon,
} from "lucide-react";
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { PlaceSwitch, PlaceSwitchItem } from "~/components/ui/place-switch";
import { Popover, PopoverPopup, PopoverTrigger, type PopoverHandle } from "~/components/ui/popover";
import type { CrewsCardFrom } from "./crewsCard";
import { Row } from "~/components/ui/row";
import { Sheet, SheetPopup, SheetTrigger } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { LeaveDialogContext } from "~/components/zerops/gitBrowser/GitBrowserLink";
import { FaceCluster, MateFace, type MateFaceProps } from "~/components/zerops/primitives";
import type { MateFaceCue } from "~/zerops/mateMoments.logic";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { tasksPanelView } from "./tasksPanel.logic";
import { TasksPanel, type TasksPanelContent } from "./TasksPanel";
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
type AppBarOpen = "mate" | "appOnMain" | "crew" | "tasks" | "release" | { readonly task: number };

export interface AppBarViewProps {
  readonly bar: MateBar;
  /** The current Mate; without one its part, its crews and its tasks are absent. */
  readonly mate: BarFace | null;
  /** The place the person stands on: the project's part stands raised on its pages and its Board. */
  readonly here: BarHere;
  /**
   * In a crewmate's conversation, the crewmate: it stands raised in the crews' place and opens
   * the crews' card, and the Mate's part goes to the Mate's own conversation (`onMate`).
   */
  readonly crewmate?: (BarFace & { readonly said: string }) | null | undefined;
  readonly project: { readonly name: string } | null;
  /** The Mate's work panel: its rows' presses, where they open, its places and its Board. */
  readonly tasks: TasksPanelContent;
  /** The Mate's settings; `null` where its project's Mates do not list it. */
  readonly onSettings?: (() => void) | null | undefined;
  /**
   * The Mate's app on main as its card's pop draws it (`MateMainPreviewPop`): its menu's second
   * level, on a phone whole in its sheet; `null` where the Mate stands in no project.
   */
  readonly appOnMain?: ReactNode | null | undefined;
  /**
   * The crews' card: each of the Mate's crews and what it does; in a crewmate's conversation,
   * with that crewmate marked and its own presses.
   */
  readonly crewPopover: ReactNode;
  /**
   * The handle that lets the crew line over the composer open the same card (`crewsCardHandle`);
   * absent where nothing else opens it.
   */
  readonly crewsHandle?: PopoverHandle<CrewsCardFrom> | undefined;
  /** The workspace's pages; `null` where the person is offered none. */
  readonly panelMenu: ReactNode | null;
  /** The same pages on a phone, as a sheet's rows; `close` shuts the sheet as one opens. */
  readonly panelSheet?: ((close: () => void) => ReactNode) | undefined;
  /** Goes to the Board. */
  readonly onBoard: () => void;
  /** Goes to the project's page. */
  readonly onProject?: (() => void) | undefined;
  /** The release's card, `close` shutting it as a press leads elsewhere; `null`: no Release here. */
  readonly releaseCard:
    | ((shown: { readonly tag: string | undefined; readonly close: () => void }) => ReactNode)
    | null;
  /** Opens what has a sheet of its own (a roll back, a first Put it live), from its press. */
  readonly onReleaseSheet?:
    | ((opens: Exclude<ReleaseOpens, { readonly kind: "card" }>, from: HTMLElement) => void)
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

const PLACE_PRESS = "group/place flex min-w-0";
/** A place drawn as its mark alone keeps its width; the raised Mate's name gives way. */
const MARK_PRESS = "group/place flex shrink-0";

function BarMateFace({ face, size }: { readonly face: BarFace; readonly size: 20 | 24 | 56 }) {
  return (
    <MateFace
      cues={face.cues}
      greets={face.known !== undefined}
      known={face.known ?? true}
      restarting={face.restarting}
      shape={face.shape}
      size={size}
      state={face.state}
      tint={face.tint}
    />
  );
}

/**
 * The raised Mate: a menu of its settings, its app on main as a second level and its workspace's
 * pages, on a phone a sheet of finger-sized rows with the app on main whole under the settings;
 * its name alone where the reader is offered none of them. As `launcher`, the workspace's pages
 * alone, named so, from a place that is not the Mate's (a crewmate's conversation). A press in the
 * app on main that leads elsewhere (a tile, the tasks) closes the menu or sheet holding it.
 */
function MatePlaceMenu({
  mate,
  look,
  open,
  openMain = false,
  onSettings,
  appOnMain,
  panelMenu,
  panelSheet,
  launcher,
}: {
  readonly mate: BarFace;
  readonly look: (chevron: boolean) => ReactNode;
  readonly open: boolean;
  /** Its app on main stands open too, on the first frame (the menu's second level). */
  readonly openMain?: boolean;
  readonly launcher?: string | undefined;
} & Pick<AppBarViewProps, "onSettings" | "appOnMain" | "panelMenu" | "panelSheet">) {
  const phone = useMediaQuery("max-sm");
  const [sheetOpen, setSheetOpen] = useState(open);
  const [menuOpen, setMenuOpen] = useState(open);
  const label = launcher ?? MATE_BAR_WORDS.mateMenu(mate.name);
  const settings = onSettings ?? null;
  const main = appOnMain ?? null;
  if (settings === null && main === null && panelMenu === null)
    return (
      <span aria-current="page" aria-label={mate.name} className="flex min-w-0">
        {look(false)}
      </span>
    );
  const press = (
    <Button
      aria-current={launcher === undefined ? "page" : undefined}
      aria-label={label}
      className={PLACE_PRESS}
      variant="bare"
    />
  );
  if (phone && panelSheet !== undefined)
    return (
      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <SheetTrigger render={press}>{look(true)}</SheetTrigger>
        <SheetPopup
          aria-label={label}
          grab
          initialFocus={keyboardOpens}
          showCloseButton={false}
          side="bottom"
        >
          {settings === null && main === null ? null : (
            <div className="grid px-2">
              {settings === null ? null : (
                <Row
                  lead={<SettingsIcon />}
                  onClick={() => {
                    setSheetOpen(false);
                    settings();
                  }}
                  pressable
                  render={<button type="button" />}
                  size="touch"
                  title={MATE_BAR_WORDS.settings(mate.name)}
                />
              )}
              {main === null ? null : (
                // A phone has no second level: it stands whole under the settings, its heading
                // saying how it stands, as wide as the sheet.
                <LeaveDialogContext value={() => setSheetOpen(false)}>
                  <div className="grid grid-cols-1 px-2 pt-2 pb-3">{main}</div>
                </LeaveDialogContext>
              )}
            </div>
          )}
          {panelMenu === null ? null : panelSheet(() => setSheetOpen(false))}
        </SheetPopup>
      </Sheet>
    );
  return (
    <Menu onOpenChange={setMenuOpen} open={menuOpen}>
      <MenuTrigger render={press}>{look(true)}</MenuTrigger>
      <MenuPopup align="start" sideOffset={8} width="sm">
        {settings === null ? null : (
          <MenuItem density="roomy" onClick={settings}>
            <SettingsIcon />
            {MATE_BAR_WORDS.settings(mate.name)}
          </MenuItem>
        )}
        {main === null ? null : (
          <MenuSub defaultOpen={openMain}>
            <MenuSubTrigger density="roomy">
              <GlobeIcon />
              {MAIN_PREVIEW_WORDS.section}
            </MenuSubTrigger>
            <MenuSubPopup aria-label={MAIN_PREVIEW_WORDS.title(mate.name)} width="fit">
              <LeaveDialogContext value={() => setMenuOpen(false)}>
                <div className="p-2">{main}</div>
              </LeaveDialogContext>
            </MenuSubPopup>
          </MenuSub>
        )}
        {panelMenu === null ? null : (
          <>
            {settings === null && main === null ? null : <MenuSeparator />}
            <MenuGroup>
              <MenuGroupLabel>{MATE_BAR_WORDS.setUp(mate.name)}</MenuGroupLabel>
              {panelMenu}
            </MenuGroup>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** A release, or a roll back, that just landed: a check in Production's ink. */
function ReleasedMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-4 items-center justify-center rounded-full bg-success-foreground text-primary-foreground"
    >
      <CheckIcon className="size-3 text-primary-foreground" />
    </span>
  );
}

/** The Release button's mark before its word, where its state has one. */
const RELEASE_MARK: Readonly<Record<MateBarRelease["look"], ReactNode>> = {
  rest: null,
  offered: null,
  current: null,
  releasing: <Spinner aria-hidden="true" size="sm" tone="busy" />,
  rollingBack: <Spinner aria-hidden="true" size="sm" tone="busy" />,
  released: <ReleasedMark />,
  rolledBack: <ReleasedMark />,
  failed: <TriangleAlertIcon aria-hidden="true" className="size-4 text-status-failed-text" />,
};

/**
 * What waits for a release: the count of changes, in the Needs-you tone (the kit's warning, as
 * Overview's Needs you counts it) where the release waits for the reader to make it, in the neutral
 * count where it waits for someone else's. No count where none would be true; a run or a failure
 * says itself in the mark and the word, red only for the failure.
 */
function ReleaseCount({ waits }: { readonly waits: ReleaseWaitMark | null }) {
  if (waits === null || waits.count === null) return null;
  return (
    <span
      aria-hidden="true"
      className="contents"
      data-zerops-release-waits={waits.can ? "can" : "waits"}
    >
      <BarCount>
        <Badge count tone={waits.can ? "warning" : "neutral"}>
          {String(waits.count)}
        </Badge>
      </BarCount>
    </span>
  );
}

/**
 * Release's place while HQ has said nothing of the application's releases: its own box at rest,
 * unseen, so the work button beside it stands where it will (it jumped 124 px left as Release came).
 */
function ReleaseRoom() {
  return (
    <span aria-hidden="true" className="invisible flex">
      <Button tabIndex={-1} variant="secondary">
        <RocketIcon />
        <span className="hidden @md/app-bar:inline">{MATE_BAR_WORDS.release.rest}</span>
        <span className="size-3.5" />
      </Button>
    </span>
  );
}

/** Whether the bar was drawn once: a count that mounts after that arrived while the person looked. */
const BarDrawnContext = createContext<{ readonly current: boolean } | null>(null);

/**
 * A count in the bar. One that comes after the bar was drawn opens its room as it fades in, so what
 * stands beside it slides over and never jumps; one drawn with the bar is simply there.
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

/** The button's words to a screen reader: its word, then what waits. */
const releaseLabel = (release: MateBarRelease): string => {
  const word =
    release.version === undefined
      ? MATE_BAR_WORDS.release[release.look]
      : `${MATE_BAR_WORDS.release[release.look]} ${release.version}`;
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
  // A release that waits for the reader inks the rocket as its count: something waits for you.
  const glyph = mark ?? (
    <RocketIcon
      aria-hidden="true"
      className={release.waits?.can === true ? "text-status-attention-text" : undefined}
    />
  );
  const words = (
    <>
      {glyph}
      {/* A failed release says so at every width: its mark alone names nothing. */}
      {release.look === "failed" ? (
        <span className="@md/app-bar:hidden">{MATE_BAR_WORDS.releaseFailedShort}</span>
      ) : null}
      <span className="hidden @md/app-bar:inline">{MATE_BAR_WORDS.release[release.look]}</span>
      {/* What just went live, quietly beside the word; the card names it whole. */}
      {release.version === undefined ? null : (
        <Text className="hidden @md/app-bar:inline" render={<span />} variant="meta">
          {release.version}
        </Text>
      )}
      {/* On a phone that word takes the count's room: how many wait stands in the card and its name. */}
      <span className={release.look === "failed" ? "hidden @md/app-bar:contents" : "contents"}>
        <ReleaseCount waits={release.waits} />
      </span>
    </>
  );
  const press = (
    <Button
      aria-description={release.said}
      aria-label={releaseLabel(release)}
      className="group/release [--mark-ground:var(--color-popover)]"
      variant="secondary"
    />
  );
  if (opens.kind !== "card")
    return (
      <Button
        aria-description={release.said}
        aria-label={releaseLabel(release)}
        className="[--mark-ground:var(--color-popover)]"
        onClick={(event) => onReleaseSheet?.(opens, event.currentTarget)}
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
        width="lg"
      >
        {/* A site opened beside the chat from its tiles closes it, so the panel shows. */}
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
  tasks,
  onSettings = null,
  appOnMain = null,
  crewPopover,
  crewsHandle,
  panelMenu,
  panelSheet,
  onBoard,
  onProject,
  releaseCard,
  onReleaseSheet,
  onMate,
  open,
  tasksAsked = false,
  onTasksAskTaken,
  mateFaceSlot,
}: AppBarViewProps) {
  const opensTask = typeof open === "object" ? open.task : undefined;
  const [tasksOpen, setTasksOpen] = useState(open === "tasks" || opensTask !== undefined);
  const [tasksFrom, setTasksFrom] = useState<HTMLElement | null>(null);
  const crews = bar.crew;
  const onProjectPlace = here === "project" || here === "board";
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
  const drawnRef = useRef(false);
  useEffect(() => {
    drawnRef.current = true;
  }, []);

  const mateLook = (current: BarFace) => {
    const face = <BarMateFace face={current} size={20} />;
    // A face's shape sits high in its square; a pixel down centres it on the press's line.
    return (
      <span className="flex size-5 shrink-0 translate-y-px">
        {crewmate === null && mateFaceSlot !== undefined ? mateFaceSlot(face) : face}
      </span>
    );
  };

  // Opened from the crew line over the composer, the card stands over the line at its start.
  const crewsCard = (align: "center" | "start", from: CrewsCardFrom | undefined) => (
    <PopoverPopup
      align={from === "line" ? "start" : align}
      collisionPadding={8}
      initialFocus={keyboardOpens}
      padding="none"
      side={from === "line" ? "top" : "bottom"}
      sideOffset={from === "line" ? 8 : 10}
    >
      {crewPopover}
    </PopoverPopup>
  );

  // The Mate's crews after it; in a crewmate's conversation, that crewmate raised in their place.
  const crewPlace =
    mate === null ? null : crewmate !== null ? (
      <Popover defaultOpen={open === "crew"} handle={crewsHandle}>
        {({ payload }) => (
          <>
            <PopoverTrigger
              aria-current="page"
              aria-label={crewmate.said}
              closeDelay={CARD_CLOSES_MS}
              delay={CARD_OPENS_MS}
              openOnHover
              render={<Button className={PLACE_PRESS} variant="bare" />}
            >
              <PlaceSwitchItem raised>
                <BarMateFace face={crewmate} size={20} />
                <span className="hidden max-w-32 truncate @md/app-bar:inline">{crewmate.name}</span>
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
              </PlaceSwitchItem>
            </PopoverTrigger>
            {crewsCard("start", payload)}
          </>
        )}
      </Popover>
    ) : crews === null || onProjectPlace ? null : (
      <Popover defaultOpen={open === "crew"} handle={crewsHandle}>
        {({ payload }) => (
          <>
            <PopoverTrigger
              aria-label={crewsSaidOf(mate.name, crews.crewmates)}
              closeDelay={CARD_CLOSES_MS}
              delay={CARD_OPENS_MS}
              openOnHover
              render={<Button className={MARK_PRESS} variant="bare" />}
            >
              <PlaceSwitchItem>
                <FaceCluster
                  corner={crews.cluster.corner === "asks" ? "asks" : null}
                  faces={crews.cluster.faces}
                  ground="muted"
                  size={20}
                />
                {crews.cluster.more === 0 ? null : (
                  <Text className="hidden @md/app-bar:inline" render={<span />} variant="meta">
                    {`+${String(crews.cluster.more)}`}
                  </Text>
                )}
              </PlaceSwitchItem>
            </PopoverTrigger>
            {crewsCard("center", payload)}
          </>
        )}
      </Popover>
    );

  const boardPress = (
    <Button
      aria-current={here === "board" ? "page" : undefined}
      aria-label={MATE_BAR_WORDS.taskBoard}
      data-pressed={here === "board" ? "" : undefined}
      onClick={onBoard}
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
      >
        <PlaceSwitch label={mate === null ? "Project" : "Project and Mate"}>
          {project === null ? null : (
            <Button
              aria-current={onProjectPlace ? "page" : undefined}
              aria-label={MATE_BAR_WORDS.projectSaid(project.name, bar.version)}
              className={
                onProjectPlace || mate === null
                  ? PLACE_PRESS
                  : cn(MARK_PRESS, "@md/app-bar:min-w-0 @md/app-bar:shrink")
              }
              onClick={onProject}
              variant="bare"
            >
              <PlaceSwitchItem raised={onProjectPlace}>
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
                <PlaceSwitchItem data-app-bar-mate="" raised>
                  {mateLook(mate)}
                  {/* On the narrowest phone its face stands for it, so the chevron keeps its place. */}
                  <span className="hidden max-w-40 truncate @xs/app-bar:inline">{mate.name}</span>
                  {chevron ? (
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-data-popup-open/place:rotate-180 motion-reduce:transition-none"
                    />
                  ) : null}
                </PlaceSwitchItem>
              )}
              appOnMain={appOnMain}
              mate={mate}
              onSettings={onSettings}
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
              variant="bare"
            >
              <PlaceSwitchItem data-app-bar-mate="">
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
          {crewPlace}
          {/* In a crewmate's conversation the Mate's part goes back to its own; its workspace's pages
            open from beside the crewmate. */}
          {mate !== null && crewmate !== null && panelMenu !== null ? (
            <MatePlaceMenu
              launcher={MATE_BAR_WORDS.setUp(mate.name)}
              look={() => (
                <PlaceSwitchItem>
                  <GripIcon aria-hidden="true" className="size-4 shrink-0" />
                </PlaceSwitchItem>
              )}
              mate={mate}
              onSettings={null}
              open={false}
              panelMenu={panelMenu}
              panelSheet={panelSheet}
            />
          ) : null}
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
                aria-label={MATE_BAR_WORDS.workSaid(mate.name, openTasks, waits)}
                className="[--mark-ground:var(--color-popover)]"
                data-pressed={tasksOpen ? "" : undefined}
                onClick={(event) => {
                  setTasksFrom(event.currentTarget);
                  setTasksOpen(true);
                }}
                variant="secondary"
              >
                {/* Its count alone: that something waits on the reader is the Needs you count's to say. */}
                <SquareKanbanIcon aria-hidden="true" />
                <span className="hidden @2xl/app-bar:inline">{MATE_BAR_WORDS.work(mate.name)}</span>
                {openTasks === 0 ? null : (
                  <span className="hidden @2xl/app-bar:inline-flex">
                    <BarCount>
                      <Badge count tone="neutral">
                        {String(openTasks)}
                      </Badge>
                    </BarCount>
                  </span>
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
                face={(size) => <BarMateFace face={mate} size={size} />}
                from={tasksFrom}
                mateName={mate.name}
                projectName={project?.name ?? null}
                onOpenChange={setTasksOpen}
                open={tasksOpen}
                opensOn={opensTask}
              />
            </>
          )}
          {releaseCard === null ? null : bar.release === null ? (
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
