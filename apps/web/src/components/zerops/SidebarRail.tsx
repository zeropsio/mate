/**
 * The closed menu on a desktop (`SidebarRail.logic.ts`): a 76 px rail of tiles, to the owner's
 * design (pen.dev, "Collapsed sidebar"). On top the open menu's capsule, stood up; the page of all
 * projects, what waits on the viewer counted on its corner; and search. Then one tile per project
 * in the open menu's order — the menu row's own face, or its group's cluster, over the project's
 * name on one line — each with one dot; at the foot credit about to run out, whose Mates it
 * lists, New project and the button that opens the menu again.
 *
 * A group's tile opens and folds its Mates' tiles under it, with the menu's own fold. A tile's card,
 * at once and instant from one tile to the next, names its project and Mate, says its state in
 * words and its last line. Resting on the rail never shows the open menu (the owner, 2026-10-12:
 * "unless we can keep the absolute same order and height of the avatar, it doesn't make sense, so
 * we should do tiles and just not do reveal").
 */
import { useAtomValue } from "@effect/atom-react";
import { rowAppId, rowFace, rowName } from "~/zerops/mateRowFallback";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { Atom } from "effect/reactivity";
import {
  selectMateEnvironments,
  type ZeropsGroupPendingMember,
} from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type { MateComing } from "@t3tools/client-runtime/data";
import {
  MATE_SHAPE_OF_TINT,
  type MateMarkState,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import { leadReading } from "@t3tools/client-runtime/zerops/groupLead";
import { Link } from "@tanstack/react-router";
import { CirclePlusIcon, PanelLeftOpenIcon } from "lucide-react";
import { useMemo, type ComponentProps, type CSSProperties, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import {
  answerAwaitedWords,
  mateBirthFace,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { useMenuFolds } from "~/zerops/menuFolds";
import { useMineMates } from "~/zerops/mateScope";
import { useSidebarReveal } from "~/zerops/sidebarReveal";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import type { ZeropsMateOwner } from "~/zerops/useZeropsMateOwners";
import { useMateRows } from "~/zerops/useMateRows";

import { SidebarContent } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { MateDot } from "./MateDot";
import { useCrewRows } from "./crew/SidebarCrewMinis";
import { mateRunOf } from "./mateFaceLine.logic";
import { MateOwnerMark } from "./MateOwnerMark";
import { RailTip } from "./SidebarRailTip";
import { SeenRow } from "./SeenRow";
import { FACE_CUT, FACE_CUT_KID, FACE_GREY } from "./menuFace";
import { MateFace } from "./primitives";
import {
  mateAutomation,
  comingWaitsOnMaker,
  WAITS_ON_MAKER_LINE,
  ownerBadge,
  ownerMark,
  type BadgeSeat,
} from "./SidebarMateRow.logic";
import { useMateFaceViews } from "./mateFaceLine";
import { ProjectCluster } from "./SidebarProjectCluster";
import {
  comingDot,
  railDotWords,
  railMateDot,
  railTilePress,
  railTiles,
  type RailComing,
  type RailDot,
  type RailTile,
  type RailTileMate,
} from "./SidebarRail.logic";
import { overviewDoor, PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";
import { SidebarNewVersionPill } from "../sidebar/SidebarNewVersionPill";
import { RailCreditMark } from "./SidebarCreditLine";
import { needYouWords, type ProjectsPageAt } from "./SidebarProjectsRow";
import { ProjectsIcon } from "../Icons";
import { Badge } from "../ui/badge";
import {
  isMateWait,
  needsYouFigure,
  type WaitingItem,
  type WaitingMateItem,
} from "~/zerops/waiting.logic";
import { useNeedsYouByMate } from "~/zerops/useNeedsYou";
import { Button } from "../ui/button";
import { Text } from "~/components/ui/text";

export const menuComingMatesAtom = Atom.make<
  Readonly<Record<string, ReadonlyArray<ZeropsGroupPendingMember>>>
>({}).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a));

export interface RailMate extends RailTileMate {
  readonly name: string;
  /** Its project's name; empty for a Mate in no project. */
  readonly projectName: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  /** Its state was read, not remembered: only then does its face greet a change. */
  readonly known: boolean;
  /** A colleague's Mate: their mark on the face's corner, the face paler. */
  readonly badge: BadgeSeat | null;
  /** It works, itself or its crews, as its row's clock says: the turning ring around its face. */
  readonly works: boolean;
  /** What its row's line says. */
  readonly line: string;
  readonly label: string | undefined;
  /** What it waits on the viewer for, in the Waiting list's words. */
  readonly waits?: string | undefined;
}

/**
 * The rail's tiles: the Mates the menu shows, each as its row reads it, in the menu's order and
 * folded as the menu has them; and the menu's fold.
 */
export function useRailTiles<T extends ZeropsCandidate>(input: {
  readonly candidates: ReadonlyArray<T>;
  readonly activityOf: (candidate: T) => ZeropsAgentActivity | undefined;
  /** Whether it is still coming up, or its setup stopped, as its menu row reads it (`useMateComingOf`). */
  readonly comingOf: (candidate: T) => MateComing | undefined;
  /** A coming Mate's birth row by its birth, as the menu's coming row reads it (`getBirth`). */
  readonly birthOf: (
    birthId: string,
  ) => { readonly attention: boolean; readonly waitsOnMaker?: boolean } | undefined;
  readonly shown: (candidate: T) => boolean;
  readonly ownerOf: (candidate: T) => ZeropsMateOwner | undefined;
  readonly projectName: (groupId: string) => string | undefined;
  readonly waiting: ReadonlyArray<WaitingItem>;
  readonly activeProjectId: string | null;
}): {
  readonly tiles: ReadonlyArray<RailTile<RailMate>>;
  readonly fold: ((groupId: string, open: boolean) => void) | null;
} {
  const {
    candidates,
    activityOf,
    comingOf,
    birthOf,
    shown,
    ownerOf,
    projectName,
    waiting,
    activeProjectId,
  } = input;
  const comingByGroup = useAtomValue(menuComingMatesAtom);
  const mine = useMineMates();
  const order = useSidebarReveal((state) => state.mateOrder);
  const folds = useMenuFolds((state) => state.folds);
  const fold = useMenuFolds((state) => state.fold);
  const mateRows = useMateRows();
  const mateFaceOf = useMateFaceViews();
  // What waits on the reader through each Mate (`needsYou.byMate`): it leads its project's faces.
  const needsByMate = useNeedsYouByMate();
  // Their crews as the open menu's rows read them: a crew at work is its Mate at work here too.
  const crewRows = useCrewRows(
    useMemo(
      () =>
        candidates.filter(shown).map(({ project }) => ({
          projectId: project.id,
          mine: mateRows[project.id]?.actsForViewer === true,
          name: rowName(mateRows, project.id),
        })),
      [candidates, mateRows, shown],
    ),
  );
  const mates = useMemo(() => {
    // Each Mate's own wait, the first the list says of it: what its conversation waits for.
    const waits = new Map<string, WaitingMateItem>();
    for (const item of waiting)
      if (isMateWait(item) && !waits.has(item.mate.projectId)) waits.set(item.mate.projectId, item);
    return selectMateEnvironments(candidates).flatMap((candidate): ReadonlyArray<RailMate> => {
      if (!shown(candidate)) return [];
      const id = candidate.project.id;
      const activity = activityOf(candidate);
      const crew = crewRows.get(id);
      const waited = waits.get(id);
      const { tint, shape } = rowFace(mateRows, candidate.project.id);
      const owner = ownerOf(candidate);
      const name = rowName(mateRows, candidate.project.id);
      const coming = comingOf(candidate);
      // Its face and the dot it wears, as its menu row wears them (`useMateFaceViews`).
      const { view, known, word, label } = mateFaceOf({
        candidate,
        activity,
        coming,
        reviewWaits: (needsByMate[id]?.changes.length ?? 0) > 0,
        crew,
      });
      const reading = leadReading({
        projectId: id,
        activity: mateRunOf(view),
        moment: mateRows[id]?.moment,
        waits: needsByMate[id]?.count ?? 0,
        freeAutomated: mateAutomation(candidate.project.hq?.mate)?.task === null,
      });
      const held = comingWaitsOnMaker(view.coming)
        ? WAITS_ON_MAKER_LINE.words
        : word === "needs_you" || word === "signed_out" || word === undefined
          ? waited?.mate.text
          : undefined;
      const groupId = rowAppId(mateRows, id) ?? "";
      return [
        {
          groupId,
          name,
          projectName: projectName(groupId) ?? "",
          tint,
          shape,
          face: view.face,
          label,
          known,
          dot: railMateDot(view, reading.working),
          works: reading.working && view.coming === undefined,
          badge:
            owner === undefined || owner.isViewer
              ? null
              : ownerBadge({ kind: "person", mark: ownerMark(owner) }, false),
          owner,
          ...reading,
          waits: held,
          line:
            held ??
            (word === "work_stopped" && view.reply?.kind === "words"
              ? view.reply.text
              : undefined) ??
            answerAwaitedWords(activity) ??
            activity?.snippet ??
            activity?.subject ??
            "",
        },
      ];
    });
  }, [
    activityOf,
    candidates,
    comingOf,
    crewRows,
    needsByMate,
    ownerOf,
    projectName,
    shown,
    waiting,
    mateRows,
    mateFaceOf,
  ]);
  const tiles = useMemo(
    () =>
      railTiles({
        mates,
        mine,
        comingByGroup,
        birthOf,
        projectName,
        order,
        folds,
        active: activeProjectId,
      }),
    [activeProjectId, birthOf, comingByGroup, folds, mates, mine, order, projectName],
  );
  return { tiles, fold };
}

/**
 * A Mate's card beside the rail: its name and project, its state in words, what was asked, its
 * last answer — read from the Mate's own activity while the card is open (the menu's list holds no
 * words of it).
 */
function RailMateTip({ mate }: { readonly mate: RailMate }) {
  const activity = useProjectMateActivity(mate.projectId);
  const asked = activity?.task ?? activity?.subject;
  const answer =
    mate.waits ??
    (mate.dot === "failed" ? mate.line : undefined) ??
    activity?.question ??
    answerAwaitedWords(activity) ??
    activity?.snippet ??
    (mate.line.length > 0 ? mate.line : undefined);
  return (
    <span className="grid max-w-80 gap-1 px-0.5 py-1" data-zerops-surface="sidebar-rail-card">
      <span className="flex min-w-0 items-baseline gap-1.5 text-body font-semibold">
        {mate.projectName.length === 0 ? mate.name : mate.projectName}
        {mate.projectName.length === 0 ? null : (
          <span className="truncate text-body font-normal text-muted-foreground">{mate.name}</span>
        )}
      </span>
      {mate.label === undefined && mate.dot === undefined ? null : (
        <span
          className="text-caption font-medium data-[dot=attention]:text-status-attention-text data-[dot=failed]:text-status-failed-text data-[dot=unread]:text-info-foreground data-[dot=working]:text-muted-foreground"
          data-dot={mate.dot}
        >
          {mate.label ?? (mate.dot && railDotWords(mate.dot))}
        </span>
      )}
      {asked === undefined ? null : (
        <span className="line-clamp-2 text-body leading-4.5">{asked}</span>
      )}
      {answer === undefined ? null : (
        <span className="line-clamp-2 text-body leading-4.5 text-muted-foreground">{answer}</span>
      )}
    </span>
  );
}

/** A group's card: its project, then each Mate — its name, its state in words, its line. */
function RailGroupTip({
  name,
  mates,
  coming,
}: {
  readonly coming: ReadonlyArray<RailComing>;
  readonly name: string;
  readonly mates: ReadonlyArray<RailMate>;
}) {
  return (
    <span className="grid max-w-80 gap-1 px-0.5 py-1" data-zerops-surface="sidebar-rail-card">
      <span className="flex min-w-0 items-baseline gap-1.5 text-body font-semibold">
        {name}
        <span className="truncate text-body font-normal text-muted-foreground">{`${String(mates.length + coming.length)} Mates`}</span>
      </span>
      {mates.map((mate) => (
        <span className="grid min-w-0 pt-1" key={mate.projectId}>
          <span className="flex items-baseline gap-2 text-body leading-4.5 font-medium">
            {mate.name}
            {mate.label === undefined && mate.dot === undefined ? null : (
              <span
                className="text-caption font-medium data-[dot=attention]:text-status-attention-text data-[dot=failed]:text-status-failed-text data-[dot=unread]:text-info-foreground data-[dot=working]:text-muted-foreground"
                data-dot={mate.dot}
              >
                {mate.label ?? (mate.dot && railDotWords(mate.dot))}
              </span>
            )}
          </span>
          {mate.line.length === 0 ? null : (
            <Text truncate variant="note">
              {mate.line}
            </Text>
          )}
        </span>
      ))}
      {coming.map(({ member }) => (
        <span className="grid min-w-0 pt-1" key={member.projectId}>
          {member.name}
        </span>
      ))}
    </span>
  );
}

/** One dot on a face's corner: amber, red or blue. That it works is the ring around the face. */
function RailDotMark({
  dot,
  kid = false,
}: {
  readonly dot: RailDot | undefined;
  /** Under its open group, on a kid's face. */
  readonly kid?: boolean;
}) {
  if (dot === undefined || dot === "working") return null;
  return <MateDot className={kid ? "top-0.5 end-0.5" : undefined} place="corner" tone={dot} />;
}

/** A Mate's face as its menu row wears it: a colleague's in grey, their mark on its corner. */
function RailFace({ mate, kid = false }: { readonly mate: RailMate; readonly kid?: boolean }) {
  return (
    <span className="relative grid size-9 place-items-center">
      <span
        className={cn(
          "relative flex",
          mate.badge !== null && (kid ? FACE_CUT_KID : FACE_CUT),
          mate.badge !== null && FACE_GREY,
        )}
      >
        <MateFace
          className={kid ? "size-7" : "size-9"}
          greets
          known={mate.known}
          ring={mate.works}
          ringQuiet={mate.badge !== null}
          shape={mate.shape}
          size={kid ? 24 : 32}
          state={mate.face}
          tint={mate.tint}
        />
      </span>
      {mate.badge === null ? null : <MateOwnerMark seat={mate.badge} />}
      <RailDotMark dot={mate.dot} kid={kid} />
    </span>
  );
}

/**
 * What a rail press draws, the menu's own looks: a tile, a group's kid. Lit from
 * its press (`RailControl`, the kit's bare Button, `group/rail`), which holds the focus outline; the
 * ground a face's rings are cut in (`--menu-ground`) follows its light.
 */
const RAIL_LOOK = {
  tile: "flex w-17 flex-col items-center gap-1 rounded-card px-0.5 py-1.5 text-sidebar-foreground transition-colors duration-150 ease-out-strong group-hover/rail:bg-(--menu-rail-hover) group-hover/rail:[--menu-ground:var(--menu-rail-hover)] group-data-current/rail:bg-sidebar-row-active group-data-current/rail:[--menu-ground:var(--color-sidebar-row-active)] motion-reduce:transition-none",
  kid: "grid h-10 w-11 place-items-center rounded-control transition-colors duration-150 ease-out-strong group-hover/rail:bg-(--menu-rail-hover) group-hover/rail:[--menu-ground:var(--menu-rail-hover)] group-data-current/rail:bg-sidebar-row-active group-data-current/rail:[--menu-ground:var(--color-sidebar-row-active)] motion-reduce:transition-none",
} as const;

/**
 * A name wider than its tile fades at both edges: its first letter is dimmed, never lost, and its
 * end runs out. `100%` is the name's own width and `100cqi` the tile's, so a name that fits is
 * drawn whole.
 */
const RAIL_NAME_FADE = {
  "--over": "max(0px, 100% - 100cqi)",
  maskImage:
    "linear-gradient(to right, color-mix(in srgb, currentColor 35%, transparent), currentColor min(var(--over) * 4, 12px), currentColor calc(100% - var(--over) - min(var(--over) * 4, 16px)), transparent calc(100% - var(--over)))",
} as CSSProperties;

/** A tile's name under its face: one line, centred, faded where the tile ends. */
function RailName({ children }: { readonly children: string }) {
  return (
    <span
      aria-hidden="true"
      className="@container -mx-0.5 flex w-17 justify-center-safe overflow-hidden text-caption font-medium"
      data-zerops-surface="sidebar-rail-name"
    >
      <span className="flex-none whitespace-nowrap" style={RAIL_NAME_FADE}>
        {children}
      </span>
    </span>
  );
}

/** A rail press: the kit's bare press around its look, which keys its hover and current on it. */
function RailControl({
  tip,
  look,
  children,
  ...button
}: {
  readonly tip: ReactNode;
  readonly look: keyof typeof RAIL_LOOK;
  readonly children: ReactNode;
} & Omit<ComponentProps<"button">, "className">) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button className="group/rail" variant="bare" {...button} />}>
        <span className={RAIL_LOOK[look]}>{children}</span>
      </TooltipTrigger>
      <TooltipPopup side="right">{tip}</TooltipPopup>
    </Tooltip>
  );
}

const mateLabel = (mate: RailMate) =>
  `${mate.projectName.length > 0 ? `${mate.name}, ${mate.projectName}` : mate.name}${
    mate.label === undefined && mate.dot === undefined
      ? ""
      : `, ${mate.label ?? (mate.dot && railDotWords(mate.dot))}`
  }`;

const comingLabel = ({ member, stopped }: RailComing, projectName: string) => {
  const dot = comingDot(stopped);
  return `${projectName.length > 0 ? `${member.name}, ${projectName}` : member.name}${
    dot === undefined ? "" : `, ${railDotWords(dot)}`
  }`;
};

/**
 * A Mate being created, as its menu row wears it (`ComingMateRow`): the face its person picked
 * (slate where it picked none), waking while it comes up, asleep once its creation stopped.
 */
function RailComingFace({
  coming: { member, stopped },
  kid = false,
}: {
  readonly coming: RailComing;
  readonly kid?: boolean;
}) {
  const tint = member.face?.tint ?? "slate";
  return (
    <span className="relative grid size-9 place-items-center">
      <MateFace
        className={kid ? "size-7" : "size-9"}
        shape={member.face?.shape ?? MATE_SHAPE_OF_TINT[tint]}
        size={kid ? 24 : 32}
        state={mateBirthFace(stopped)}
        tint={tint}
      />
      <RailDotMark dot={comingDot(stopped)} kid={kid} />
    </span>
  );
}

/** The name a tile stands over (`RailName`). */
function railTileName(tile: RailTile<RailMate>): string {
  if (tile.kind === "coming") return tile.projectName || tile.member.name;
  if (tile.kind === "mate") return tile.mate.projectName || tile.mate.name;
  return tile.mates[0]?.projectName ?? "";
}

function RailTileView({
  tile,
  activeProjectId,
  onSelect,
  onOpenComing,
  onFold,
}: {
  readonly tile: RailTile<RailMate>;
  readonly activeProjectId: string | null;
  readonly onSelect: (projectId: string) => void;
  readonly onOpenComing: (projectId: string) => void;
  readonly onFold: ((groupId: string, open: boolean) => void) | null;
}) {
  const press = () => {
    const step = railTilePress(tile);
    if (step.fold !== undefined) onFold?.(step.fold.groupId, step.fold.open);
    if (step.select !== undefined) onSelect(step.select);
    if (step.open !== undefined) onOpenComing(step.open);
  };
  if (tile.kind === "coming") {
    const { member, projectName } = tile;
    return (
      <div
        aria-current={tile.current ? "true" : undefined}
        aria-label={projectName.length > 0 ? projectName : undefined}
        className="flex w-17 flex-none flex-col items-center gap-0.5 rounded-card"
        data-zerops-surface="sidebar-rail-project"
        role="group"
      >
        <RailControl
          aria-current={tile.current ? "page" : undefined}
          aria-label={comingLabel(tile, projectName)}
          look="tile"
          data-current={tile.current ? "" : undefined}
          data-zerops-surface="sidebar-rail-mate"
          onClick={press}
          tip={<RailTip line={projectName} name={member.name} />}
        >
          <RailComingFace coming={tile} />
          <RailName>{projectName.length > 0 ? projectName : member.name}</RailName>
        </RailControl>
      </div>
    );
  }
  if (tile.kind === "mate") {
    const { mate } = tile;
    const name = mate.projectName.length > 0 ? mate.projectName : mate.name;
    return (
      <div
        aria-current={tile.current ? "true" : undefined}
        aria-label={mate.projectName.length > 0 ? mate.projectName : undefined}
        className="flex w-17 flex-none flex-col items-center gap-0.5 rounded-card"
        data-zerops-surface="sidebar-rail-project"
        role="group"
      >
        <RailControl
          aria-current={tile.current ? "page" : undefined}
          aria-label={mateLabel(mate)}
          look="tile"
          data-current={tile.current ? "" : undefined}
          data-zerops-surface="sidebar-rail-mate"
          onClick={press}
          tip={<RailMateTip mate={mate} />}
        >
          <RailFace mate={mate} />
          <RailName>{name}</RailName>
        </RailControl>
      </div>
    );
  }
  const name = tile.mates[0]?.projectName ?? "";
  return (
    <div
      aria-current={tile.holdsCurrent ? "true" : undefined}
      aria-label={name}
      // Open, the project's Mates stand on its group's ground, which their faces cut out of.
      className="flex w-17 flex-none flex-col items-center gap-0.5 rounded-card data-rail-open:bg-rail-group data-rail-open:pb-1.5 data-rail-open:[--menu-ground:var(--color-rail-group)] data-rail-open:[--menu-rail-hover:var(--color-rail-group-hover)]"
      data-rail-open={tile.open ? "" : undefined}
      data-zerops-surface="sidebar-rail-project"
      role="group"
    >
      <RailControl
        aria-current={tile.current ? "page" : undefined}
        aria-expanded={tile.open}
        aria-label={`${name}, ${String(tile.mates.length + tile.coming.length)} Mates${
          tile.dot === undefined ? "" : `, ${railDotWords(tile.dot)}`
        }`}
        look="tile"
        data-current={tile.current ? "" : undefined}
        data-zerops-surface="sidebar-rail-group"
        onClick={press}
        tip={<RailGroupTip coming={tile.coming} mates={tile.mates} name={name} />}
      >
        <span className="relative grid size-9 place-items-center">
          <ProjectCluster
            faces={tile.faces.map((face) => {
              if (face.kind === "mate") {
                const { mate } = face;
                return {
                  projectId: mate.projectId,
                  name: mate.name,
                  tint: mate.tint,
                  shape: mate.shape,
                  state: mate.face,
                  known: mate.known,
                  badge: mate.badge,
                };
              }
              // As `RailComingFace` draws it.
              const { member, stopped } = face;
              const tint = member.face?.tint ?? "slate";
              return {
                projectId: member.projectId,
                name: member.name,
                tint,
                shape: member.face?.shape ?? MATE_SHAPE_OF_TINT[tint],
                state: mateBirthFace(stopped),
                known: true,
                badge: null,
              };
            })}
            more={tile.more}
            othersGrey
            works={!tile.open && tile.mates.some((mate) => mate.works)}
          />
          <RailDotMark dot={tile.dot} />
        </span>
        <RailName>{name}</RailName>
      </RailControl>
      {tile.open
        ? tile.mates.map((mate) => {
            const current = mate.projectId === activeProjectId;
            return (
              <RailControl
                aria-current={current ? "page" : undefined}
                aria-label={mateLabel(mate)}
                look="kid"
                data-current={current ? "" : undefined}
                data-zerops-surface="sidebar-rail-mate"
                key={mate.projectId}
                onClick={() => {
                  onSelect(mate.projectId);
                }}
                tip={<RailMateTip mate={mate} />}
              >
                <RailFace kid mate={mate} />
              </RailControl>
            );
          })
        : null}
      {tile.open
        ? tile.coming.map((coming) => {
            const { member } = coming;
            const current = member.projectId === activeProjectId;
            return (
              <RailControl
                aria-current={current ? "page" : undefined}
                aria-label={comingLabel(coming, name)}
                look="kid"
                data-current={current ? "" : undefined}
                data-zerops-surface="sidebar-rail-mate"
                key={`coming:${member.intent ?? member.projectId}`}
                onClick={() => {
                  onOpenComing(member.projectId);
                }}
                tip={<RailTip line={name} name={member.name} />}
              >
                <RailComingFace coming={coming} kid />
              </RailControl>
            );
          })
        : null}
    </div>
  );
}

/**
 * The page of every project and Mate, and on its corner what in it waits on the viewer: the icon
 * opens all of it, the count what waits, as the open menu's row does.
 */
function RailProjects({
  at,
  waiting,
  headline,
}: {
  readonly at: ProjectsPageAt;
  readonly waiting: number | null;
  readonly headline: string;
}) {
  return (
    <span className="relative grid flex-none" data-zerops-surface="sidebar-rail-overview">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-current={at === "all" ? "page" : undefined}
              aria-label={PROJECTS_PAGE_NAME}
              render={
                <Link activeOptions={{ exact: true }} search={overviewDoor(0)} to="/zerops" />
              }
              size="icon-md"
              variant="sidebar"
            />
          }
        >
          <ProjectsIcon aria-hidden="true" className="size-5" />
        </TooltipTrigger>
        <TooltipPopup side="right">
          <RailTip line={headline} name={PROJECTS_PAGE_NAME} shortcut="⌥0" />
        </TooltipPopup>
      </Tooltip>
      {waiting === null || waiting === 0 ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-current={at === "waiting" ? "page" : undefined}
                aria-label={needYouWords(waiting)}
                // Its reach is wider than its figure: 24 px at the least.
                className="absolute -end-2.5 -top-1.5 after:absolute after:-inset-0.75"
                render={<Link search={overviewDoor(waiting)} to="/zerops" />}
                shape="round"
                variant="bare"
              />
            }
          >
            <span className="flex [--mark-ground:var(--menu-ground)]">
              <Badge count tone="warning">
                {needsYouFigure(waiting)}
              </Badge>
            </span>
          </TooltipTrigger>
          <TooltipPopup side="right">
            <RailTip name={needYouWords(waiting)} />
          </TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}

export function SidebarRail({
  tiles,
  activeProjectId,
  capsule,
  find,
  scope,
  browsers,
  create,
  projectsAt,
  headline,
  waitingCount,
  openShortcut,
  onSelect,
  onOpenComing,
  onFold,
  onOpenMenu,
}: {
  readonly tiles: ReadonlyArray<RailTile<RailMate>>;
  /** The Mate whose conversation is open. */
  readonly activeProjectId: string | null;
  /** The open menu's capsule, stood up (`SidebarAccount`, collapsed). */
  readonly capsule: ReactNode;
  /** Search, under the page of all projects. */
  readonly find?: ReactNode;
  /** Whose Mates it lists. */
  readonly scope?: ReactNode;
  /** The person's browsers with Mate open now, where there are more than one. */
  readonly browsers?: ReactNode;
  /** New project. */
  readonly create?: ReactNode;
  readonly projectsAt: ProjectsPageAt;
  readonly headline: string;
  /** How many things wait on the viewer (`needsYou`). */
  readonly waitingCount: number | null;
  readonly openShortcut: string | undefined;
  readonly onSelect: (projectId: string) => void;
  /** Opens a Mate being created where it comes up, as its menu row's press does. */
  readonly onOpenComing: (projectId: string) => void;
  /** The menu's fold (`menuFolds.ts`); none while no menu is drawn under the rail. */
  readonly onFold: ((groupId: string, open: boolean) => void) | null;
  readonly onOpenMenu: () => void;
}) {
  return (
    // Cards open at once, and instantly from one tile to the next while moving along the rail.
    <TooltipProvider closeDelay={0} delay={80} timeout={700}>
      <div
        // A pixel in from its start, so everything of it stands on one whole-pixel centre, 38.
        className="flex size-full min-h-0 flex-col items-center ps-px [--menu-ground:var(--sidebar-grained)] [--menu-rail-hover:var(--color-sidebar-row-hover)]"
        data-zerops-surface="sidebar-rail"
      >
        <div className="relative z-1 flex flex-none flex-col items-center gap-2 pt-3 pb-3">
          <span className="mb-1.5 flex">{capsule}</span>
          <RailProjects at={projectsAt} headline={headline} waiting={waitingCount} />
          {find}
        </div>
        {/* The tiles run on to the middle of the icon over them and of the one under them. */}
        <div className="flex min-h-0 w-full flex-auto flex-col [--scroll-fade-length:4.5rem] [--sidebar-list-under-foot:1.75rem] [--sidebar-list-under-head:1.75rem]">
          <SidebarContent under>
            <div className="flex flex-col items-center gap-0.5">
              {tiles.map((tile) => (
                <SeenRow
                  // An open group stands taller than its tile: built, it keeps its true height.
                  ahead={tile.current || (tile.kind === "group" && tile.open)}
                  key={tile.key}
                  boxClassName="w-17 flex-none"
                  // As tall as a built tile (`RAIL_LOOK`), its name where that one's stands.
                  nameClassName="block h-17 truncate px-0.5 pt-11.5 text-center text-caption font-medium text-sidebar-foreground"
                  name={railTileName(tile)}
                  surface={tile.kind === "group" ? "sidebar-rail-group" : "sidebar-rail-mate"}
                >
                  <RailTileView
                    activeProjectId={activeProjectId}
                    onFold={onFold}
                    onOpenComing={onOpenComing}
                    onSelect={onSelect}
                    tile={tile}
                  />
                </SeenRow>
              ))}
            </div>
          </SidebarContent>
        </div>
        <div className="relative z-1 flex flex-none flex-col items-center gap-1.5 pt-3 pb-2">
          <RailCreditMark />
          {scope}
          {browsers}
          <SidebarNewVersionPill glyph />
          {create}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Open the menu"
                  data-zerops-surface="sidebar-rail-open"
                  onClick={onOpenMenu}
                  size="icon-md"
                  variant="sidebar"
                />
              }
            >
              <PanelLeftOpenIcon aria-hidden="true" className="size-5" />
            </TooltipTrigger>
            <TooltipPopup side="right">
              <RailTip name="Open the menu" shortcut={openShortcut} />
            </TooltipPopup>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
}

/** New project in the closed menu. Who may not start one reads who may on its page. */
export function RailNewProject({
  onNewProject,
}: {
  /** Opens New project; absent, there is no +. */
  readonly onNewProject?: (() => void) | undefined;
}) {
  if (onNewProject === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label="New project"
            data-zerops-create="project"
            data-zerops-surface="sidebar-create"
            onClick={onNewProject}
            size="icon-md"
            variant="sidebar"
          />
        }
      >
        <CirclePlusIcon aria-hidden="true" className="size-5" />
      </TooltipTrigger>
      <TooltipPopup side="right">
        <RailTip name="New project" />
      </TooltipPopup>
    </Tooltip>
  );
}
