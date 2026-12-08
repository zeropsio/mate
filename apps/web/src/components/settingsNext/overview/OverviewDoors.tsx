import { Link } from "@tanstack/react-router";
import type { ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { MateRowReading } from "~/components/settingsNext/mates/useMateConfigurationReading";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { FaceCluster } from "~/components/zerops/primitives/FaceCluster";

import { overviewMatesLine } from "./overview.logic";

const CHEVRON = <ChevronRightIcon aria-hidden="true" className="size-4" />;
const READING = <Skeleton className="h-2.5 w-24" surface="card" />;

/** One of the project's Mates as its door draws it: its face, and whether it can work. */
interface DoorMate {
  readonly key: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  readonly cannotWork: boolean;
}

/**
 * The Mates door: the project's Mates' faces, how many there are and only the bad news, how many
 * cannot work (`MateChip.cannotWork`, as their Mates rows read it); opens the Mates tab. Nothing
 * of their work: that is the Board's.
 */
export function OverviewMatesDoor({
  groupId,
  members,
  unavailable,
}: {
  readonly groupId: string;
  /** In the menu's order (`projectMatesInOrder`); none while HQ's list is unread. */
  readonly members: ReadonlyArray<ProjectMate> | undefined;
  readonly unavailable: boolean;
}) {
  const door = (line: ReactNode, mates: ReadonlyArray<DoorMate> = []) => (
    <OverviewDoor
      groupId={groupId}
      line={line}
      mark={
        mates.length === 0 ? undefined : (
          <FaceCluster
            faces={mates.map(({ key, tint, shape }) => ({ key, tint, shape, state: "idle" }))}
            ground="card"
            size={20}
          />
        )
      }
      surface="overview-mates"
      tab="mates"
      title="Mates"
    />
  );
  if (members === undefined) return door(unavailable ? "Mates are unavailable" : READING);
  return (
    <MatesTally at={0} members={members} seen={[]}>
      {(mates) => {
        const { count, trouble } = overviewMatesLine(mates);
        return door(
          trouble === undefined ? (
            count
          ) : (
            <span className="inline-flex max-w-full items-center gap-1.5">
              {count} · <Dot tone="warning" />
              <span className="truncate">{trouble}</span>
            </span>
          ),
          mates,
        );
      }}
    </MatesTally>
  );
}

/**
 * Each Mate's reading (`MateRowReading`), one component a Mate, each passing what it read to the
 * next: the door reads every Mate as its Mates row does and draws once all are read.
 */
function MatesTally({
  members,
  at,
  seen,
  children,
}: {
  readonly members: ReadonlyArray<ProjectMate>;
  readonly at: number;
  readonly seen: ReadonlyArray<DoorMate>;
  readonly children: (mates: ReadonlyArray<DoorMate>) => ReactNode;
}) {
  const member = members[at];
  if (member === undefined) return <>{children(seen)}</>;
  return (
    <MateRowReading member={member}>
      {(read) => (
        <MatesTally
          at={at + 1}
          members={members}
          seen={
            read === undefined
              ? seen
              : [
                  ...seen,
                  {
                    key: member.key,
                    tint: read.face.tint,
                    shape: read.face.shape,
                    cannotWork: read.reading.cannotWork,
                  },
                ]
          }
        >
          {children}
        </MatesTally>
      )}
    </MateRowReading>
  );
}

/**
 * The People door: how many people the Access tab lists (`useOverviewAccess`) and, only where some
 * wait, how many ask to read; opens the Access tab.
 */
export function OverviewPeopleDoor({
  groupId,
  people,
  openAccess,
  status,
}: {
  readonly groupId: string;
  /** How many people have access; none while they are read or where they are unreadable. */
  readonly people: number | undefined;
  readonly openAccess: number;
  /** Why the people are unreadable, where they are. */
  readonly status?: string | undefined;
}) {
  const count = people === undefined ? status : `${people} with access`;
  return (
    <OverviewDoor
      groupId={groupId}
      line={
        openAccess === 0 ? (
          (count ?? READING)
        ) : (
          <span className="inline-flex max-w-full items-center gap-1.5">
            {count === undefined ? null : `${count} · `}
            <Dot tone="warning" />
            <span className="truncate">{`${openAccess} ask to read`}</span>
          </span>
        )
      }
      surface="overview-people"
      tab="access"
      title="People"
    />
  );
}

/**
 * The Cost door: what the project cost over the last 30 days (`useProjectSpend`'s `total`),
 * opening Places, where each place says its part. A spend not known says so, never $0.00, and
 * offers its retry in the door's place.
 */
export function OverviewCostDoor({
  groupId,
  line,
  reading,
  retry,
}: {
  readonly groupId: string;
  readonly line: string | undefined;
  readonly reading: boolean;
  readonly retry?: (() => void) | undefined;
}) {
  if (line === undefined)
    return (
      <Row
        control={
          retry === undefined ? undefined : (
            <Button onClick={retry} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
        controlStays
        data-zerops-surface="overview-cost"
        line={reading ? READING : "Cost is unavailable"}
        size="sm"
        title="Cost"
      />
    );
  return (
    <OverviewDoor groupId={groupId} line={line} surface="overview-cost" tab="places" title="Cost" />
  );
}

/** A door: its title, its one line and its mark, opening one of the project's tabs. */
export function OverviewDoor({
  groupId,
  line,
  mark,
  surface,
  tab,
  title,
}: {
  readonly groupId: string;
  readonly line: ReactNode;
  readonly mark?: ReactNode;
  readonly surface: string;
  readonly tab: "mates" | "access" | "code" | "places";
  readonly title: string;
}) {
  return (
    <Row
      data-zerops-surface={surface}
      line={line}
      meta={
        <span className="inline-flex items-center gap-2">
          {mark}
          {CHEVRON}
        </span>
      }
      pressable
      render={<Link params={{ groupId }} search={{ tab }} to="/group/$groupId/settings" />}
      size="sm"
      title={title}
    />
  );
}
