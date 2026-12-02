import { ConversationOpeningAvatar, ConversationOpeningYields } from "./ConversationOpeningStage";
import { useAtomValue } from "@effect/atom-react";
import { environmentActivitiesAtom } from "../../zerops/mateActivityAtoms";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { ChevronDownIcon } from "lucide-react";
import {
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import { ThreadArchiveBlockedError, useThreadActions } from "~/hooks/useThreadActions";
import { useThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useCrew, useMateCrew } from "~/zerops/crew/useCrew";
import { openCrewView } from "~/zerops/crew/crewTab";
import { useOpenReview } from "~/zerops/review";
import { useNowMs } from "~/zerops/useNowMs";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import {
  crewStripModels,
  crewStripStanding,
  type CrewStripStanding,
} from "../zerops/crew/CrewStrip.logic";
import { crewRowThread } from "../zerops/crew/CrewRows.logic";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useKnownMate, useZeropsMate } from "~/zerops/useZeropsMates";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import {
  Menu,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewmateMenu } from "../zerops/crew/CrewmateMenu";
import { crewFaces } from "~/zerops/crew/crewDigest";
import { MateDot } from "../zerops/MateDot";
import { MateOwnerMark } from "../zerops/MateOwnerMark";
import { MateFace, MateFaceAsMark } from "../zerops/primitives";
import { ownerBadge, ownerMark, type BadgeSeat } from "../zerops/SidebarMateRow.logic";
import {
  alsoWorkingLine,
  crewmateAccessibleName,
  crewStandingForm,
  foldCrew,
  lineChats,
  lineCrew,
  lineLeaving,
  lineMate,
  lineMotion,
  lineStage,
  mateChats,
  sameLineStage,
  type CrewRoom,
  type CrewStandingWidths,
  type LineChats,
  type LineCrewmate,
  type LineMate,
  type LineStage,
} from "./ConversationStrip.logic";
import { LineMotion } from "./ConversationStripMotion";
import { ConversationCrewStanding } from "./ConversationCrewStanding";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";

/** Between two faces of the crew (`gap-0.5`). */
const CREW_GAP_PX = 2;

const isArchiveBlocked = Schema.is(ThreadArchiveBlockedError);

/** Why a chat mid-turn keeps its close. */
const CLOSE_HELD = "Stop the agent before closing this chat";

/**
 * A crewmate's face at 20 px: at rest while it is only remembered, and a slot
 * of its size while its tint is not known yet.
 */
function CrewmateFace({ crewmate }: { readonly crewmate: LineCrewmate }) {
  if (crewmate.tint === null) return <span aria-hidden="true" className="size-5 shrink-0" />;
  return (
    // Its mark on the corner, as the menu's faces wear theirs: it comes and goes in place.
    <span className="relative flex shrink-0">
      <MateFace
        greets
        known={crewmate.known}
        size={20}
        state={crewmate.face}
        tint={crewmate.tint}
      />
      {crewmate.mark == null ? null : (
        <MateDot ground="toolbar" place="corner" tone={crewmate.mark} />
      )}
    </span>
  );
}

/** Who a crewmate is, on hover: its name, whose crew it is on, and its job's first sentence. */
function CrewmateTooltip({ crewmate }: { readonly crewmate: LineCrewmate }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span>
        <span className="font-medium">{crewmate.name}</span>
        {crewmate.role}
      </span>
      {crewmate.job === null ? null : <span className="text-muted-foreground">{crewmate.job}</span>}
    </span>
  );
}

/**
 * The Mate's chats, from the ⌄ after its name — only while it holds more than
 * one: the main one first and marked, the one on screen checked, and *Close
 * this chat* for one on screen that is not the main one.
 */
function MateChatsMenu({
  mateName,
  chats,
  onOpen,
  onClose,
}: {
  readonly mateName: string;
  readonly chats: LineChats;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onClose: (chat: NonNullable<LineChats["close"]>) => void;
}) {
  const open = chats.chats.find((chat) => chat.open)?.threadId ?? "";
  const { close } = chats;
  const whose = `${mateName}'s chats`;
  return (
    <span className="me-1.5 flex shrink-0">
      <Menu>
        <MenuTrigger
          render={
            <Button aria-label={whose} data-conversation-chats size="icon-xs" variant="sidebar" />
          }
        >
          <ChevronDownIcon aria-hidden="true" className="size-3.5" />
        </MenuTrigger>
        <MenuPopup align="start" width="md">
          <MenuRadioGroup
            onValueChange={(value: string) => {
              const chat = chats.chats.find((each) => each.threadId === value);
              if (chat !== undefined && !chat.open) onOpen(chat.threadId);
            }}
            value={open}
          >
            <MenuGroupLabel>{whose}</MenuGroupLabel>
            {chats.chats.map((chat) => (
              <MenuRadioItem key={chat.threadId} value={chat.threadId} variant="check">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="min-w-0 truncate">{chat.title}</span>
                  {chat.main ? (
                    <Text className="shrink-0" variant="note">
                      main
                    </Text>
                  ) : null}
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          {close === null ? null : (
            <>
              <MenuSeparator />
              <MenuItem disabled={close.busy} onClick={() => onClose(close)}>
                Close this chat
              </MenuItem>
            </>
          )}
        </MenuPopup>
      </Menu>
    </span>
  );
}

/**
 * The Mate, leading the line: its face at 24 and its name at 16/600 in ink,
 * and what its chat is about on the name's hover. While its own chat is open
 * a double-click renames that chat, and — with a crew — it stands on the
 * menu's selected band; with a crewmate's chat on screen it is the same
 * without the band, and a press opens its own chat. A Mate with no crew is
 * never on the band.
 */
function MatePill({
  mate,
  crew,
  chats,
  onOpen,
  onCloseChat,
  onRename,
  trailing,
  owner,
}: {
  readonly mate: LineMate;
  /** It has a crew: the band says which conversation is on screen. */
  readonly crew: boolean;
  readonly chats: LineChats | null;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onCloseChat: (chat: NonNullable<LineChats["close"]>) => void;
  readonly onRename: (() => void) | null;
  /** What stands right after its name (`ChatHeader`). */
  readonly trailing?: ReactNode;
  /** Whose Mate it is, on its face's corner as on its row in the menu (`ownerBadge`). */
  readonly owner?: BadgeSeat | null | undefined;
}) {
  const band = crew && mate.open;
  const opens = crew && !mate.open && mate.threadId !== null;
  // The header's face is carried to the opening stage, outside the header: it takes its mark along.
  const asMark = useContext(MateFaceAsMark);
  // Its row's face, playing what the row's plays: each Mate's line is drawn anew (its `key`), so
  // the face greets only what changes while it is on screen, and only once it is read.
  const face = useMemo(
    () => (
      <MateFace
        cues={mate.cues}
        greets
        known={mate.known ?? false}
        mark={asMark}
        restarting={mate.restarting}
        shape={mate.shape}
        size={24}
        state={mate.face}
        tint={mate.tint}
      />
    ),
    [asMark, mate.cues, mate.known, mate.restarting, mate.shape, mate.face, mate.tint],
  );
  const name = (
    <Text className="max-w-48 shrink-0" truncate variant="headline">
      {mate.name}
    </Text>
  );
  const press = (
    <Button
      aria-current={mate.open ? "page" : undefined}
      aria-label={mate.open ? mate.name : (mate.tooltip ?? mate.name)}
      className="flex h-8 shrink-0"
      data-conversation-mate-press
      onClick={() => {
        if (opens && mate.threadId !== null) onOpen(mate.threadId);
      }}
      onDoubleClick={(event: ReactMouseEvent) => {
        if (!mate.open || onRename === null) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        onRename();
      }}
      variant="bare"
    >
      <span
        className={cn(
          "flex items-center gap-2.5 ps-2",
          chats === null ? "pe-3" : "pe-1",
          !opens && "cursor-default",
        )}
      >
        {owner == null ? (
          <ConversationOpeningAvatar>{face}</ConversationOpeningAvatar>
        ) : (
          // The badge stands beside the face's slot, never in it: the opening stage moves its own
          // face into the slot, and the cut holds for whichever face stands there.
          <span className="relative flex shrink-0">
            {/* The owner's 12 px mark on the 24 px face's corner, cut out of the face with a 2 px
                gap all round, as the menu's row wears it. */}
            <span className="flex [mask-image:radial-gradient(circle_8px_at_20px_20px,transparent_7.5px,currentColor_8px)]">
              <ConversationOpeningAvatar>{face}</ConversationOpeningAvatar>
            </span>
            <MateOwnerMark className="top-3.5 left-3.5 size-3 text-5xs" seat={owner} />
          </span>
        )}
        {/* The opening stage says the Mate while it waits: its name here holds its place unsaid. */}
        <ConversationOpeningYields>{name}</ConversationOpeningYields>
      </span>
    </Button>
  );
  const nameHover = mate.tooltip;
  return (
    <div
      // A control's corners, on the menu's selected band while its chat is open; the band coming and
      // going changes no width.
      className="flex h-8 min-w-0 shrink-0 items-center rounded-control data-opens:hover:bg-sidebar-row-hover"
      data-conversation-mate
      data-on={band ? "" : undefined}
      data-opens={opens ? "" : undefined}
    >
      {/* One tree with or without a hover, so the press never remounts as one comes or goes. */}
      <Tooltip disabled={nameHover === null}>
        <TooltipTrigger render={press} />
        {nameHover === null ? null : (
          <TooltipPopup align="start" side="bottom">
            {nameHover}
          </TooltipPopup>
        )}
      </Tooltip>
      {chats === null ? null : (
        <MateChatsMenu chats={chats} mateName={mate.name} onClose={onCloseChat} onOpen={onOpen} />
      )}
      {/* What waits on the person (its Review, a task's state) arrives with the conversation, as the
          name does: it never stands in the header ahead of what it is about. */}
      {trailing === undefined || trailing === null ? null : (
        <ConversationOpeningYields>{trailing}</ConversationOpeningYields>
      )}
    </div>
  );
}

/**
 * The pill's press, over its seat: pressing it opens the crewmate's menu.
 * Transparent — the band under the seat is the pill's ground.
 */
function PillPress({
  crewmate,
  menu,
}: {
  readonly crewmate: LineCrewmate;
  readonly menu: ReactNode;
}) {
  return (
    <Menu>
      <MenuTrigger
        disabled={menu === null}
        render={
          <Button
            aria-current="page"
            aria-label={crewmateAccessibleName(crewmate)}
            className="absolute inset-0"
            data-conversation-crewmate={crewmate.handle}
            data-current="true"
            variant="bare"
          />
        }
      />
      {menu}
    </Menu>
  );
}

/** A face's press, over its seat: pressing it opens the crewmate's chat; who it is on hover. */
function FacePress({
  crewmate,
  folded,
  onOpen,
}: {
  readonly crewmate: LineCrewmate;
  readonly folded: boolean;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  const threadId = crewmate.threadId;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={crewmateAccessibleName(crewmate)}
            className="absolute inset-0 size-auto min-h-0"
            data-conversation-crewmate={crewmate.handle}
            onClick={() => {
              if (threadId !== null) onOpen(threadId);
            }}
            size="icon-md"
            tabIndex={folded ? -1 : undefined}
            variant="sidebar"
          />
        }
      />
      <TooltipPopup align="start" side="bottom">
        <CrewmateTooltip crewmate={crewmate} />
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * A crewmate's name at 14/500 and its ⌄: in the pill while its chat is on
 * screen, and for a moment after — out of the line's flow, where it stood —
 * while it folds back into the face (`ConversationStripMotion.tsx`). It
 * starts at the face's edge and clips there, so what folds back goes behind
 * it; its words sit in a window the motion slides open and shut, the ⌄
 * riding at the window's edge.
 */
function SeatName({ name, leaving }: { readonly name: string; readonly leaving: boolean }) {
  return (
    <span
      aria-hidden={leaving ? "true" : undefined}
      className={cn(
        "pointer-events-none flex min-w-0 items-center gap-2 overflow-hidden ps-2",
        leaving ? "absolute inset-y-0 start-6" : "relative",
      )}
      data-conversation-label={leaving ? "leaving" : "open"}
    >
      <span className="min-w-0 overflow-hidden" data-conversation-name="">
        <Text className="block" truncate variant="heading" data-conversation-name-text="">
          {name}
        </Text>
      </span>
      <ChevronDownIcon
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground"
        data-conversation-chevron=""
      />
    </span>
  );
}

/**
 * One crewmate's place on the line for as long as it is on it: its face at
 * 20 in a 28 px seat, and — while its chat is on screen — its name and ⌄
 * beside it, the seat a pill on the band. The seat is one element whichever
 * it is, its face and name drawn once, so a switch turns a face into the pill
 * and back without drawing either again; only the press over it changes —
 * the pill's opens its menu, a face's opens its chat.
 */
function CrewSeat({
  crewmate,
  folded,
  squeezed,
  leaving,
  menu,
  onOpen,
}: {
  readonly crewmate: LineCrewmate;
  /** Folded into *N more*: out of the line, kept only to be measured. */
  readonly folded: boolean;
  /**
   * The line holds nothing else of the crew, not even *N more*: the pill's
   * name gives way. Otherwise it keeps its width, so what is measured is what
   * it needs, and the other faces fold first.
   */
  readonly squeezed: boolean;
  /** Its chat was just left: its name folds back into its face. */
  readonly leaving: boolean;
  /** The pill's menu: its popup, or `null` while its crew is not read. */
  readonly menu: ReactNode;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  const open = crewmate.open;
  return (
    <span
      className={cn(
        "relative flex h-7 items-center rounded-control",
        open ? "ps-1 pe-2" : "px-1",
        open && squeezed ? "min-w-15.5" : "shrink-0",
        folded && "invisible absolute start-0 top-0",
      )}
      data-conversation-seat={crewmate.handle}
    >
      {open ? (
        <PillPress crewmate={crewmate} menu={menu} />
      ) : (
        <FacePress crewmate={crewmate} folded={folded} onOpen={onOpen} />
      )}
      <span aria-hidden="true" className="pointer-events-none relative flex">
        <CrewmateFace crewmate={crewmate} />
      </span>
      {open || leaving ? <SeatName leaving={!open} name={crewmate.name} /> : null}
    </span>
  );
}

/**
 * *N more* at the crew's end, opening what folded: each with its face and
 * name. Drawn unseen while nothing folds, so its room is known before it is
 * needed.
 */
function MoreCrew({
  folded,
  shown,
  onOpen,
}: {
  readonly folded: ReadonlyArray<LineCrewmate>;
  /** Drawn in the line; unseen otherwise, still measured. */
  readonly shown: boolean;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            className={cn("h-7", !shown && "invisible absolute start-0 top-0")}
            data-conversation-more
            size="xs"
            tabIndex={shown ? undefined : -1}
            variant="sidebar"
          />
        }
      >
        {/* Unseen while nothing folds, it holds a count's room. */}
        <span className="tabular-nums">{folded.length === 0 ? 9 : folded.length} more</span>
        <ChevronDownIcon aria-hidden="true" className="size-3.5" />
      </MenuTrigger>
      <MenuPopup align="end">
        {folded.map((crewmate) => (
          <MenuItem
            disabled={crewmate.threadId === null}
            key={crewmate.handle}
            onClick={() => {
              if (crewmate.threadId !== null) onOpen(crewmate.threadId);
            }}
          >
            <CrewmateFace crewmate={crewmate} />
            <span className="min-w-0 flex-1 truncate">{crewmate.name}</span>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/**
 * The crew's room on the line, measured before paint and again whenever the
 * line or a seat changes size — a panel opening, a name settling. A folded
 * seat stays in the line, out of the flow and unseen, so its width is always
 * known.
 */
function useCrewRoom(): {
  readonly ref: (line: HTMLElement | null) => void;
  readonly room: CrewRoom | null;
  /** Each form of the crew's standing, with its gap; `null` while it has none. */
  readonly standing: CrewStandingWidths | null;
} {
  const [line, setLine] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState<CrewRoom | null>(null);
  const [standing, setStanding] = useState<CrewStandingWidths | null>(null);
  useLayoutEffect(() => {
    if (line === null) return;
    const widthOf = (selector: string) =>
      line.querySelector(selector)?.getBoundingClientRect().width ?? 0;
    const measure = () => {
      const widths = new Map<string, number>();
      for (const seat of line.querySelectorAll<HTMLElement>("[data-conversation-seat]")) {
        widths.set(seat.dataset.conversationSeat ?? "", seat.getBoundingClientRect().width);
      }
      const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
      const next: CrewRoom = {
        // The run's words take what is left, so only the gap before them is the line's.
        width:
          line.getBoundingClientRect().width -
          widthOf("[data-conversation-mate]") -
          widthOf("[data-conversation-divider]") -
          2 * gap -
          (line.querySelector("[data-conversation-run]") === null ? 0 : gap),
        widths,
        gap: CREW_GAP_PX,
        more: widthOf("[data-conversation-more]") + CREW_GAP_PX,
      };
      setRoom((previous) => (sameRoom(previous, next) ? previous : next));
      const measured =
        line.querySelector("[data-conversation-standing-measure]") === null
          ? null
          : {
              full: widthOf('[data-conversation-standing-measure="full"]') + gap,
              compact: widthOf('[data-conversation-standing-measure="compact"]') + gap,
            };
      setStanding((previous) =>
        previous?.full === measured?.full && previous?.compact === measured?.compact
          ? previous
          : measured,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(line);
    for (const child of line.querySelectorAll(
      "[data-conversation-mate], [data-conversation-seat], [data-conversation-standing-measure]",
    )) {
      observer.observe(child);
    }
    return () => observer.disconnect();
  });
  return { ref: setLine, room, standing };
}

function sameRoom(left: CrewRoom | null, right: CrewRoom): boolean {
  if (left === null || left.width !== right.width || left.more !== right.more) return false;
  if (left.widths.size !== right.widths.size) return false;
  for (const [key, width] of right.widths) if (left.widths.get(key) !== width) return false;
  return true;
}

interface ConversationStripViewProps {
  readonly mate: LineMate;
  /** The Mate's chats, while it holds more than one. */
  readonly chats: LineChats | null;
  /** The crew, the lead first; `null` for a Mate with no crew. */
  readonly crew: ReadonlyArray<LineCrewmate> | null;
  /** The rename field, over the line from the Mate's name while its chat is renamed. */
  readonly renameField: ReactNode;
  /** What stands right after the line (`ConversationStripProps.trailing`). */
  readonly trailing?: ReactNode;
  /** Whose Mate it is, on its face's corner (`MatePill`'s `owner`). */
  readonly owner?: BadgeSeat | null | undefined;
  /** The open crewmate's menu: its popup, or `null` while its crew is not read. */
  readonly renderCrewmateMenu: (crewmate: LineCrewmate) => ReactNode;
  /**
   * After the faces (`ConversationCrewStanding`): what needs you, the crew's plan and its run, with
   * the Crew tab's place and its presses; `null` while the crew's feed has not answered.
   */
  readonly standing?: {
    readonly read: CrewStripStanding;
    readonly tabOpen: boolean;
    readonly onOpenTab: () => void;
    readonly onReview: (taskId: string, from: HTMLElement) => void;
  } | null;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onCloseChat: (chat: NonNullable<LineChats["close"]>) => void;
  readonly onRename: (() => void) | null;
}

/**
 * The top of a conversation, one line: the Mate, then — with a crew — a
 * divider and the crew's faces, the crewmate on screen a pill on the band;
 * where the line runs out, faces other than the one on screen fold into
 * *N more*. A face's state and a remembered crew turning live change no
 * width. Switching conversations is one move (`lineMotion`): the band
 * travels, the seats between slide, the name left folds back into its face
 * and the one opened opens out of its own (`ConversationStripMotion.tsx`).
 */
export function ConversationStripView({
  mate,
  chats,
  crew,
  trailing,
  owner,
  renameField,
  renderCrewmateMenu,
  standing = null,
  onOpen,
  onCloseChat,
  onRename,
}: ConversationStripViewProps) {
  const { ref, room, standing: standingWidths } = useCrewRoom();
  const form = crewStandingForm(crew ?? [], room, standingWidths);
  const { visible, folded, more } = foldCrew(crew ?? [], crew === null ? null : form.room);
  const shown = new Set(visible);
  // Which names are folding back into their faces: the one whose chat was
  // just left, for as long as its fold runs.
  const stage = lineStage(mate, crew);
  const [moved, setMoved] = useState<{
    readonly stage: LineStage;
    readonly leaving: ReadonlyArray<string>;
  }>({ stage, leaving: [] });
  if (!sameLineStage(moved.stage, stage)) {
    const motion = lineMotion(moved.stage, stage, { reducedMotion: false });
    setMoved({ stage, leaving: lineLeaving(moved, stage, motion) });
  }
  const leaving = new Set(moved.leaving);
  const onNameFolded = (handle: string) =>
    setMoved((current) =>
      current.leaving.includes(handle)
        ? { ...current, leaving: current.leaving.filter((each) => each !== handle) }
        : current,
    );
  return (
    // The header's own line: the Mate's face on the header's face column, its
    // band reaching into the gutter, and behind everything on it.
    <nav
      aria-label="Conversations"
      className={cn(
        "relative isolate -ms-2 flex min-w-0 flex-1 items-center",
        crew !== null && "gap-3.5",
      )}
      data-conversation-strip
      ref={ref}
    >
      <LineMotion onFolded={onNameFolded} stage={stage} />
      <MatePill
        chats={chats}
        crew={crew !== null}
        mate={mate}
        onCloseChat={onCloseChat}
        onOpen={onOpen}
        onRename={onRename}
        owner={owner}
        trailing={trailing}
      />
      {crew === null ? null : (
        <>
          <Separator
            aria-hidden="true"
            className="h-4 shrink-0"
            data-conversation-divider
            orientation="vertical"
          />
          <div
            aria-label="Crew"
            className="relative flex min-w-0 items-center gap-0.5"
            data-conversation-crew
            role="group"
          >
            {crew.map((crewmate) => (
              <CrewSeat
                crewmate={crewmate}
                folded={!shown.has(crewmate)}
                key={crewmate.handle}
                leaving={leaving.has(crewmate.handle)}
                menu={crewmate.open ? renderCrewmateMenu(crewmate) : null}
                onOpen={onOpen}
                squeezed={folded.length > 0 && !more}
              />
            ))}
            <MoreCrew folded={folded} onOpen={onOpen} shown={more} />
          </div>
          {standing === null ? null : (
            <ConversationCrewStanding
              crew={crew}
              mateName={mate.name}
              onOpen={onOpen}
              onOpenTab={standing.onOpenTab}
              onReview={standing.onReview}
              compact={form.compact}
              standing={standing.read}
              tabOpen={standing.tabOpen}
            />
          )}
        </>
      )}
      {renameField}
    </nav>
  );
}

interface ConversationStripProps {
  readonly environmentId: EnvironmentId;
  readonly watching?: boolean;
  /** The chat on screen; `null` for one being started. */
  readonly currentThreadId: ThreadId | null;
  /** The chat on screen, when it is a crewmate's: whose, and its title. */
  readonly crewChat: { readonly handle: string; readonly title: string } | null;
  /** What the chat on screen is about, when it is the Mate's own: its hover. */
  readonly subject: string | null;
  readonly renameField: ReactNode;
  /** What stands right after the line: what waits on the person in its project (`ChatHeader`). */
  readonly trailing?: ReactNode;
  /** Renames the Mate's chat on screen; `null` where it cannot be renamed. */
  readonly onRename: (() => void) | null;
  /** *Change its job*: the crew's Crewmate editor on that crewmate. */
  readonly onEditJob: (handle: string) => void;
  /** *Change the brief*: the crew's Brief editor. */
  readonly onEditBrief: () => void;
}

/**
 * The line where a Mate lives: its chats read off the thread shells, its crew
 * off the crew's feed — or, until the feed answers, the crew HQ holds of it
 * (`useMateCrew`) — and its presses: opening a chat, closing one
 * of the Mate's, and a crewmate's menu. Nothing where no Mate lives.
 */
export function ConversationStrip({
  environmentId,
  watching = false,
  currentThreadId,
  crewChat,
  subject,
  renameField,
  trailing,
  onRename,
  onEditJob,
  onEditBrief,
}: ConversationStripProps) {
  // Read, or remembered until read: a reload's header wears the Mate's face from its first frame.
  const mate = useKnownMate(environmentId) ?? null;
  const shells = useThreadShells();
  const { view, snapshot } = useCrew(environmentId);
  const projectId = useMateOfEnvironment(environmentId)?.projectId;
  // Until its feed answers, the crew HQ holds of the Mate, at rest.
  const held = useMateCrew(projectId ?? null).crew;
  const router = useRouter();
  const { archiveThread } = useThreadActions();
  const chats = useMemo(
    () => mateChats(shells.filter((thread) => thread.environmentId === environmentId)),
    [environmentId, shells],
  );
  // The header's own events, then its Mate's face — the one its row in the menu wears (`mateFace`).
  const opened = useMateHeaderCues({ environmentId, currentThreadId });
  const face = useMateFaceFacts(environmentId, mate);
  const activityByThread = useAtomValue(environmentActivitiesAtom(environmentId));
  // Whose Mate it is, as its row in the menu wears it: a colleague's picture, the viewer's own
  // nothing, and nothing while HQ has not named its owner (`ownerBadge`).
  const viewer = useZeropsSessionOptional()?.user?.id;
  const owner = zeropsMateOwnerOf(useHqProjectPerson(projectId ?? "")?.owner, viewer);
  const badge =
    owner === undefined
      ? null
      : ownerBadge({ kind: "person", mark: ownerMark(owner) }, owner.isViewer);
  // Each crewmate's Crew tab row, read once: its face, its mark and what it needs are the row's.
  const mateName = mate?.name ?? "";
  const models = useMemo(
    () =>
      view === null || snapshot === null || view.status !== "applied"
        ? null
        : crewStripModels({
            snapshot,
            view,
            mateName,
            threadOf: (handle) => {
              const shell = view.crewmates.find((row) => row.crewmate.handle === handle)?.shell;
              return crewRowThread(
                shell ?? null,
                shell == null ? undefined : activityByThread.get(shell.id),
                undefined,
              );
            },
          }),
    [activityByThread, mateName, snapshot, view],
  );
  // The run's minutes move on while it works on its own; nothing ticks otherwise.
  const nowMs = useNowMs(snapshot?.run?.state === "running");
  const tabRef = currentThreadId === null ? null : scopeThreadRef(environmentId, currentThreadId);
  const tabOpen = useRightPanelStore((state) => {
    const panel = selectThreadRightPanelState(state.byThreadKey, tabRef);
    return (
      panel.isOpen &&
      panel.surfaces.find((surface) => surface.id === panel.activeSurfaceId)?.kind === "crew"
    );
  });
  const openReview = useOpenReview();
  if (mate === null) return null;

  const lined = lineCrew({
    view,
    remembered: held === null ? undefined : { faces: crewFaces(held, false) },
    crewChat,
    mateName: mate.name,
    connected: mate.connected,
    activityByThread,
    models,
  });
  // A colleague's crew asks nothing of the viewer: only what is broken keeps its mark.
  const crew =
    watching && lined !== null
      ? lined.map((crewmate) =>
          crewmate.mark === "attention" ? { ...crewmate, mark: null } : crewmate,
        )
      : lined;
  const read =
    models === null || snapshot === null || view === null
      ? null
      : crewStripStanding({
          snapshot,
          models,
          handles: view.crewmates.map((row) => row.crewmate.handle),
          workingCount: view.workingCount,
          mateName: mate.name,
          nowMs,
        });

  const open = (threadId: ThreadId) => {
    void router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
  };

  // Closing the chat on screen lands on the main chat, never on a new one:
  // the move happens first, so archiving does not start a replacement.
  const close = async (chat: NonNullable<LineChats["close"]>) => {
    if (chat.busy) return;
    const main = chats[0];
    if (main !== undefined) {
      await router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, main.id)),
        replace: true,
      });
    }
    const result = await archiveThread(scopeThreadRef(environmentId, chat.threadId), {
      toast: { title: "Chat closed", description: `‘${chat.title}’ is under Archived.` },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      const blocked = isArchiveBlocked(error);
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: blocked ? CLOSE_HELD : "Couldn't close the chat",
          description: blocked ? undefined : String(error),
        }),
      );
    }
  };

  const shownMate = lineMate({
    mate,
    face,
    chats,
    crewChatOpen: crewChat !== null,
    subject,
  });
  const shownChats = lineChats(chats, currentThreadId, activityByThread);
  return (
    // Another Mate's line is a line of its own: it is drawn anew, never travelled into.
    <ConversationStripView
      chats={watching && shownChats !== null ? { ...shownChats, close: null } : shownChats}
      crew={crew}
      key={environmentId}
      renderCrewmateMenu={(crewmate) =>
        watching || !crewmate.known ? null : (
          <CrewmateMenu
            environmentId={environmentId}
            handle={crewmate.handle}
            mateName={mate.name}
            onEditBrief={onEditBrief}
            onEditJob={onEditJob}
          />
        )
      }
      mate={{ ...shownMate, cues: [...opened, ...(shownMate.cues ?? [])] }}
      standing={
        read === null || tabRef === null
          ? null
          : {
              read: watching ? { ...read, needs: [] } : read,
              tabOpen,
              onOpenTab: () => openCrewView(tabRef, null),
              onReview: (taskId, from) =>
                openReview({ kind: "crew-task", environmentId, taskId }, { from }),
            }
      }
      onCloseChat={(chat) => void close(chat)}
      onOpen={open}
      onRename={onRename}
      owner={badge}
      renameField={renameField}
      trailing={trailing}
    />
  );
}

/**
 * What Send's hover says while you type in one of a Mate's chats and it works in another: both
 * change the same files. Nothing is refused: it only says so — the line it once was over the
 * composer went (S6, the owner's pick on the "Composer Strips" board, 2026-10-12).
 */
export function useAlsoWorkingHint({
  environmentId,
  currentThreadId,
  typing,
}: {
  readonly environmentId: EnvironmentId;
  readonly currentThreadId: ThreadId | null;
  readonly typing: boolean;
}): string | null {
  const whoLivesHere = useZeropsMate(environmentId);
  const shells = useThreadShells();
  const activityByThread = useAtomValue(environmentActivitiesAtom(environmentId));
  const mateName = whoLivesHere.kind === "mate" ? whoLivesHere.mate.name : null;
  return useMemo(() => {
    if (mateName === null) return null;
    return alsoWorkingLine({
      mateName,
      chats: mateChats(shells.filter((thread) => thread.environmentId === environmentId)),
      currentThreadId,
      typing,
      activityByThread,
    });
  }, [currentThreadId, environmentId, mateName, shells, typing, activityByThread]);
}
