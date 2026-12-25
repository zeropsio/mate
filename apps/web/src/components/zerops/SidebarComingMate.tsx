import type { ZeropsGroupPendingMember } from "@t3tools/client-runtime/zerops";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useRowApplication } from "~/zerops/nearApplications";
import { cn } from "~/lib/utils";
import { StoppedCreationDialog, type SharedBirthRow } from "./SidebarComingEnds";
import { Row } from "../ui/row";
import { MateOwnerMark } from "./MateOwnerMark";
import { mateBirthFace } from "@t3tools/client-runtime/data";
import { memberKeyOf } from "~/zerops/menuRows";
import { MateComingLine } from "./SidebarMateComingLine";
import { FACE_CUT, FACE_CUT_KID, FACE_GREY } from "./menuFace";
import { MateFace } from "./primitives";
import { rowMarks, type StoppedCreation } from "./SidebarZeropsTree.logic";
import { projectRowKey, sameName } from "./SidebarProjectRow.logic";
import {
  comingStopped,
  WAITS_ON_MAKER_LINE,
  mateOwnerSeat,
  pendingBornLine,
  ownerBadge,
  type BadgeSeat,
} from "./SidebarMateRow.logic";
import type { MateRowKeys } from "./sidebarRowKeys";
import {
  controlsCount,
  MateSettingsMark,
  ProjectPageMark,
  ROW_BOX,
  ROW_TAGS,
  rowBoxStyle,
  SoloMateName,
  TagsRoom,
  TITLE_END,
} from "./MateRowBox";
import { ProjectSites, type ProjectSitesInput } from "./SidebarProjectSites";
import { useRowDrag } from "./SidebarRowDrag";
import { ProjectNameMarks, ProjectReleasePress } from "./SidebarRowMarks";
import { useTagsRoom } from "./useTagsRoom";

/** The project a Mate's row stands for: its only Mate's, named with it and with its parts. */
export interface SoloProject {
  readonly groupId: string;
  readonly name: string;
  readonly sites: ProjectSitesInput | undefined;
  readonly onOpenPage: () => void;
  readonly onDragStart: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}

/**
 * A Mate being created that the listing does not hold yet, drawn from its
 * birth as the row it will be: its face waking, as every Mate's is while it
 * comes up (`mateBirthFace`) — asleep once its birth stopped — in the colours its person picked (slate where it picked none); the
 * empty seat before its name — nobody has signed its agent in yet — and how far
 * its birth has got in the projects page's words. A press opens its own view,
 * where it comes up; its listed row stands in its place with the same face,
 * seat and words, and as a project's only Mate with the same name and marks of its project
 * (`project`).
 */
export function SidebarComingMateRow({
  coming,
  name,
  active,
  onOpen,
  kid,
  shared,
  stopped,
  settingsGroupId,
  keys,
  onOut,
  project,
}: {
  readonly coming: ZeropsGroupPendingMember;
  readonly name: string;
  readonly active: boolean;
  readonly onOpen?: ((projectId: string) => void) | undefined;
  readonly kid: boolean;
  readonly shared?: SharedBirthRow | undefined;
  readonly stopped?: StoppedCreation | undefined;
  readonly settingsGroupId: string | undefined;
  readonly keys: MateRowKeys;
  readonly onOut?: (() => void) | undefined;
  readonly project?: SoloProject | undefined;
}) {
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  const sites = project?.sites;
  useTagsRoom(rowBox, tagsBox, sites !== undefined);
  useRowApplication(rowBox, sites?.groupId);
  const drag = useRowDrag(project?.onDragStart);
  const tint = coming.face?.tint ?? "slate";
  const line =
    stopped !== undefined
      ? { words: stopped.reason, since: undefined, tone: "attention" as const }
      : shared?.waitsOnMaker === true
        ? WAITS_ON_MAKER_LINE
        : shared?.attention === true
          ? { words: shared.line, since: undefined, tone: "attention" as const }
          : pendingBornLine(coming);
  // A stopped birth is its dialog's: no settings to open yet.
  const { mateSettings, projectPage } = rowMarks({
    listed:
      settingsGroupId === undefined
        ? undefined
        : { groupId: settingsGroupId, mateKey: memberKeyOf(coming) },
    mayOpen: stopped === undefined,
    projectsRow: project !== undefined,
  });
  const controls = controlsCount(false, mateSettings !== undefined, projectPage);
  const named = project !== undefined && !sameName(project.name, name);
  const row = (
    <Row
      aria-current={active ? "true" : undefined}
      lineInSubgrid
      data-zerops-mate-row={coming.projectId}
      data-zerops-row=""
      data-zerops-surface="sidebar-mate-coming"
      lead={
        <span className="relative flex size-9 items-center justify-center">
          <span className={cn("relative flex", kid ? FACE_CUT_KID : FACE_CUT, FACE_GREY)}>
            <MateFace
              className={kid ? "size-7" : "size-9"}
              shape={coming.face?.shape ?? MATE_SHAPE_OF_TINT[tint]}
              size={kid ? 24 : 32}
              state={mateBirthFace(stopped !== undefined || comingStopped(coming, shared))}
              tint={tint}
            />
          </span>
          {COMING_SEAT === null ? null : <MateOwnerMark seat={COMING_SEAT} />}
        </span>
      }
      line={<MateComingLine line={line} />}
      // No time yet: the meta holds the room its mark takes after the title on touch (`ROW_BOX`).
      meta={
        <>
          {sites === undefined ? null : <TagsRoom />}
          <span className="pointer-coarse:me-(--menu-verbs-room)" />
        </>
      }
      onClick={
        stopped === undefined
          ? () => {
              if (!drag.swallowClick()) onOpen?.(coming.projectId);
            }
          : undefined
      }
      onKeyDown={(event) => {
        const step = projectRowKey({
          key: event.key,
          modified: event.metaKey || event.ctrlKey || event.altKey,
          kind: kid ? "kid" : "solo",
          open: false,
        });
        if (step === "next" || step === "previous") {
          event.preventDefault();
          keys.move(event.currentTarget, step === "next" ? 1 : -1);
        } else if (step === "out" && onOut !== undefined) {
          event.preventDefault();
          onOut();
        }
      }}
      pressable="band"
      render={<button type="button" />}
      size="lg"
      badges={project === undefined || named ? undefined : <ProjectNameMarks />}
      title={
        named ? (
          <span className="flex min-w-0">
            <SoloMateName marks={<ProjectNameMarks />} name={name} project={project.name} />
          </span>
        ) : (
          name
        )
      }
    />
  );
  const body = (tags: ReactNode) => (
    <div
      className={ROW_BOX}
      data-menu-row-box=""
      data-zerops-project-row={project?.groupId}
      {...drag.handlers}
      ref={rowBox}
      style={rowBoxStyle(controls)}
    >
      {stopped === undefined ? row : <StoppedCreationDialog creation={stopped} row={row} />}
      {tags === undefined ? null : (
        <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
          {tags}
        </span>
      )}
      {controls === 0 ? null : (
        <span className={TITLE_END.controls.verbs} data-row-control="" data-row-verbs="">
          {mateSettings === undefined ? null : <MateSettingsMark name={name} {...mateSettings} />}
          {project === undefined ? null : (
            <ProjectPageMark name={project.name} onOpen={project.onOpenPage} />
          )}
        </span>
      )}
      {project === undefined ? null : <ProjectReleasePress />}
    </div>
  );
  return sites === undefined ? (
    body(undefined)
  ) : (
    <ProjectSites {...sites}>{({ tag }) => body(tag)}</ProjectSites>
  );
}

/** Nobody has signed a Mate's agent in while it is being made: the empty seat, in words. */
const COMING_SEAT: BadgeSeat | null = ownerBadge(mateOwnerSeat(undefined, false), false);
