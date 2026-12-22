/**
 * Settings › Activity: who did what in the organization — its people, Mates, GitHub, HQ and Zerops'
 * operators — newest first, a page at a time. Only its Owners and Admins read it; HQ says so to
 * anyone else.
 */
import { FoldButton } from "~/components/ui/opens";
import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "../../hooks/useHourClock";
import {
  initialStream,
  organizationMembers,
  peopleOfMembers,
  shownHqMateIdentitiesAtom,
  shownProjectsAtom,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { hqPlacementsAtom, hqPlacementStatusAtom } from "~/state/zerops";
import { useAccountOrgId, useDetailDemand, useProjection } from "~/zerops/accountData";
import { useActivityPages } from "~/zerops/useActivity";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import {
  activityLines,
  activityReferenceLabel,
  type ActivityNames,
  type ActivityPage,
} from "./activitySettings.logic";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

function useActivityNames(): ActivityNames {
  const orgId = useAccountOrgId();
  const clientId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  useDetailDemand("organizationMembers", undefined, clientId);
  const { members } = useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
  const projects = useAtomValue(shownProjectsAtom, (roster) => roster.projects);
  const mates = useAtomValue(shownHqMateIdentitiesAtom);
  const placements = useAtomValue(hqPlacementsAtom);
  const placementsCurrent = useAtomValue(
    hqPlacementStatusAtom,
    ({ complete, live }) => complete && live,
  );
  return useMemo(() => {
    const people = peopleOfMembers(members);
    const named = new Map(projects.map((project) => [project.id, project.name]));
    return {
      person: (id) => people.get(id)?.name,
      mate: (id) => mates[id]?.name,
      project: (id) => named.get(id),
      listedByHq: placementsCurrent && placements !== null ? (id) => placements.has(id) : null,
    };
  }, [members, projects, mates, placements, placementsCurrent]);
}

/** One page: its entries, and the way to the older ones on the last page shown. */
function ActivityPageView({
  before,
  lines,
  last,
  onOlder,
  read,
  again,
}: ReturnType<typeof activityLines>[number] & {
  readonly last: boolean;
  readonly onOlder: (next: string) => void;
  readonly again: () => void;
}) {
  const clock = useHourClock();
  if (read.state === "unread" || read.state === "reading")
    return <Skeleton className="mx-3 h-24" />;
  if (read.state === "withheld")
    return (
      <Text className="px-3" render={<p />} variant="description">
        Only the organization's owners and admins see its activity.
      </Text>
    );
  if (read.state === "failed")
    return (
      <Text className="flex items-center gap-3 px-3" render={<div />} variant="description">
        <span>{read.words}</span>
        <Button size="sm" variant="secondary" onClick={again}>
          Try again
        </Button>
      </Text>
    );
  if (before === null && lines.length === 0)
    return <EmptyState size="row">Nothing has happened here yet.</EmptyState>;
  const next = last ? read.page.next : null;
  return (
    <>
      {read.stale ? (
        <Text className="px-3" render={<p />} variant="note">
          HQ could not be read again; this is what it said before.
        </Text>
      ) : null}
      <List data-activity-page={before ?? "newest"} render={<ul />}>
        {lines.map((line) => (
          <li
            key={line.key}
            className="flex flex-col gap-0.5 px-3 py-2 text-body"
            data-activity-entry={line.key}
          >
            <div className="flex items-baseline gap-2">
              <span className="font-medium text-foreground">{line.who}</span>
              <span className="text-foreground">{line.what}</span>
              {line.outcome !== null ? (
                <span className="text-caption text-warning-foreground">{line.outcome}</span>
              ) : null}
              <Text
                className="ml-auto shrink-0"
                render={<time dateTime={line.at} />}
                variant="meta"
              >
                {clockWords(line.at, "dayYearTime", clock)}
              </Text>
            </div>
            {line.subject !== null ? (
              <Text truncate variant="note">
                {activityReferenceLabel(line.subject)}
              </Text>
            ) : null}
          </li>
        ))}
      </List>
      {next !== null ? (
        <div className="px-3">
          <FoldButton className="-ms-2.5" size="sm" onClick={() => onOlder(next)}>
            Show older
          </FoldButton>
        </div>
      ) : null}
    </>
  );
}

export function ActivityPagesView({
  pages,
  names,
  onOlder,
  again,
}: {
  readonly pages: ReadonlyArray<ActivityPage>;
  readonly names: ActivityNames;
  readonly onOlder: (next: string) => void;
  readonly again: (before: string | null) => void;
}) {
  const activity = useMemo(() => activityLines(pages, names), [pages, names]);
  return activity.map((page, index) => (
    <ActivityPageView
      {...page}
      key={page.before ?? "newest"}
      last={index === activity.length - 1}
      onOlder={onOlder}
      again={() => again(page.before)}
    />
  ));
}

function ActivityFeed() {
  const names = useActivityNames();
  const [cursors, setCursors] = useState<ReadonlyArray<string | null>>([null]);
  const { pages, again } = useActivityPages(cursors);
  return (
    <ActivityPagesView
      pages={pages}
      names={names}
      onOlder={(next) => setCursors((shown) => [...shown, next])}
      again={again}
    />
  );
}

export function ActivitySettings() {
  const orgId = useAccountOrgId();
  return (
    <SettingsPageContainer>
      <SettingsSection {...searchableSetting("activity")}>
        <ActivityFeed key={orgId} />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
