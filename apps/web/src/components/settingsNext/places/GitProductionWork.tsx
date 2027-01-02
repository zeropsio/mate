/**
 * What a Git Production's page says: its next release, where a release goes and how its last push
 * stands there, then every release, newest first. Its services run outside Mate, so the page
 * lists none, and no release offers a way back.
 */
import { gitProduction } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { makersOf } from "~/components/zerops/place/releaseSummary.logic";
import { useNextReleaseSummary } from "~/components/zerops/place/useNextReleaseSummary";
import { failureSpeaks } from "~/components/zerops/system";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useHqAddress } from "~/zerops/projectFlows";
import { useMakerFaces, useReleaseAsker } from "~/zerops/releaseMakers";
import { useOpenReview } from "~/zerops/review";
import { useOlderReleasesList } from "~/zerops/useOlderReleases";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { PageRow } from "../pageRows";
import type { PlaceWorkParts } from "./PlaceWork";
import { NextReleaseRow, ReleaseRunRow, RunMark } from "./PlaceRuns";

const NO_PRESSES: ReadonlySet<string> = new Set();
const noRollBack = () => {};
const UNREAD = Atom.make(undefined);

export function GitProductionWork({
  groupId,
  environmentId,
  release,
  children,
}: {
  readonly groupId: string;
  /** The place's key: its HQ environment. */
  readonly environmentId: string;
  /** The application's next release, as its settings' one read of it says. */
  readonly release: ComponentProps<typeof NextReleaseRow>["release"];
  readonly children: (work: PlaceWorkParts | undefined) => ReactNode;
}) {
  const orgId = useAccountOrgId();
  const hqAddress = useHqAddress();
  const viewer = useZeropsSession().activeOrganization ?? undefined;
  const olderReleases = useOlderReleasesList(groupId);
  const { ask } = olderReleases;
  const key = useMemo(
    () =>
      orgId === null
        ? null
        : { orgId, appId: groupId, hqAddress, viewer, environmentId, older: ask },
    [ask, environmentId, groupId, hqAddress, orgId, viewer],
  );
  const production = useProjection(gitProduction, key, UNREAD);
  const openReview = useOpenReview();
  const moment = useReleaseMoment();
  const makerFaces = useMakerFaces(groupId);
  const summed = useNextReleaseSummary(groupId);
  const personName = useReleaseAsker();
  if (production === undefined) return children(undefined);
  const top = [
    ...(release.offered || release.releasing || failureSpeaks(release)
      ? [
          <NextReleaseRow
            count={summed.summary.kind === "waits" ? summed.summary.count : undefined}
            faces={summed.faces}
            key="next"
            ready={undefined}
            release={release}
          />,
        ]
      : []),
    ...production.repositories.map(({ repo, goes, stands }) => (
      // On its way, the row above says so.
      <PageRow key={`where-${repo}`} line={release.releasing ? undefined : stands} title={goes} />
    )),
  ];
  const runs: PlaceWorkParts["runs"] =
    production.releases.length > 0
      ? {
          kind: "rows",
          rows: production.releases.map(({ release: entry, makers }) => (
            <ReleaseRunRow
              backTo={false}
              groupId={groupId}
              key={entry.tag}
              nameOf={personName}
              onOpen={(tag, from) => {
                openReview({ kind: "release", groupId, tag }, { from });
              }}
              onRollBack={noRollBack}
              pending={NO_PRESSES}
              release={entry}
              summary={{ count: makers?.length, faces: makerFaces(makersOf(makers ?? [])) }}
              when={moment}
            />
          )),
          older: olderReleases.older,
        }
      : production.releasesRead === "unread"
        ? { kind: "reading" }
        : production.releasesRead === "refused"
          ? undefined
          : {
              kind: "rows",
              rows: [],
              empty: (
                <PageRow
                  key="none"
                  lead={<RunMark />}
                  line="A release pushes what is merged to its branch, and its own deploy takes it from there"
                  title="No release yet"
                />
              ),
            };
  return children({ top, runs, notes: null, services: null, tierStops: [] });
}
