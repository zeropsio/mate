import { type ZeropsGroupPendingMember } from "@t3tools/client-runtime/zerops";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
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
import { projectRowKey } from "./SidebarProjectRow.logic";
import {
  comingStopped,
  WAITS_ON_MAKER_LINE,
  mateOwnerSeat,
  pendingBornLine,
  ownerBadge,
  type BadgeSeat,
} from "./SidebarMateRow.logic";
import { type MateRowKeys } from "./sidebarRowKeys";
import { MateSettingsMark, ROW_BOX, TITLE_END, rowBoxStyle } from "./MateRowBox";

/**
 * A Mate being created that the listing does not hold yet, drawn from its
 * birth as the row it will be: its face waking, as every Mate's is while it
 * comes up (`mateBirthFace`) — asleep once its birth stopped — in the colours its person picked (slate where it picked none); the
 * empty seat before its name — nobody has signed its agent in yet — and how far
 * its birth has got in the projects page's words. A press opens its own view,
 * where it comes up; its listed row stands in its place with the same face,
 * seat and words.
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
}) {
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
  const { mateSettings } = rowMarks({
    listed:
      settingsGroupId === undefined
        ? undefined
        : { groupId: settingsGroupId, mateKey: memberKeyOf(coming) },
    mayOpen: stopped === undefined,
    projectsRow: false,
  });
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
      meta={<span className="pointer-coarse:me-(--menu-verbs-room)" />}
      onClick={stopped === undefined ? () => onOpen?.(coming.projectId) : undefined}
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
      title={name}
    />
  );
  return (
    <div className={ROW_BOX} style={rowBoxStyle(mateSettings === undefined ? 0 : 1)}>
      {stopped === undefined ? row : <StoppedCreationDialog creation={stopped} row={row} />}
      {mateSettings === undefined ? null : (
        <span className={TITLE_END.controls.verbs} data-row-control="" data-row-verbs="">
          <MateSettingsMark name={name} {...mateSettings} />
        </span>
      )}
    </div>
  );
}

/** Nobody has signed a Mate's agent in while it is being made: the empty seat, in words. */
const COMING_SEAT: BadgeSeat | null = ownerBadge(mateOwnerSeat(undefined, false), false);
