/**
 * What a Git Production's page says: its next release, where a release goes and how its last push
 * stands there, then every release, newest first. Its services run outside Mate, so the page
 * lists none, and no release offers a way back.
 */
import { gitCiLine, gitWhereLine } from "@t3tools/client-runtime/zerops";
import { useMemo, type ReactNode } from "react";

import { makersOf } from "~/components/zerops/place/releaseSummary.logic";
import { useNextReleaseSummary } from "~/components/zerops/place/useNextReleaseSummary";
import { failureSpeaks, readyOfFlow } from "~/components/zerops/system";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { useProjectFlows } from "~/zerops/projectFlows";
import { useMakerFaces, useReleaseAsker } from "~/zerops/releaseMakers";
import { useOpenReview } from "~/zerops/review";

import { PageRow } from "../pageRows";
import type { PlaceWorkParts } from "./PlaceWork";
import { NextReleaseRow, ReleaseRunRow, RunMark } from "./PlaceRuns";
import { saidFacts } from "./places.logic";

const NO_PRESSES: ReadonlySet<string> = new Set();
const noRollBack = () => {};

export function GitProductionWork({
  groupId,
  environmentId,
  children,
}: {
  readonly groupId: string;
  /** The place's key: its HQ environment. */
  readonly environmentId: string;
  readonly children: (work: PlaceWorkParts | undefined) => ReactNode;
}) {
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const openReview = useOpenReview();
  const moment = useReleaseMoment();
  const { release } = useApplicationPlaces(groupId);
  const makerFaces = useMakerFaces(groupId);
  const summed = useNextReleaseSummary(groupId);
  const personName = useReleaseAsker();
  const stop = flow?.environments.find(({ id }) => id === environmentId);
  if (flow === undefined || stop?.target.kind !== "git") return children(undefined);
  const { git, target } = stop;
  const top = [
    ...(release.offered || release.releasing || failureSpeaks(release)
      ? [
          <NextReleaseRow
            count={summed.summary.kind === "waits" ? summed.summary.count : undefined}
            faces={summed.faces}
            key="next"
            ready={readyOfFlow(flow)}
            release={release}
          />,
        ]
      : []),
    ...(git === undefined
      ? []
      : git.repositories.map((repo) => {
          const remote = git.remotes.find((entry) => entry.repo === repo.repo)?.url;
          const ci = gitCiLine(repo);
          // On its way, the row above says so.
          const said =
            git.standing === "not-released" || release.releasing
              ? undefined
              : saidFacts([git.line, git.nextAction === "" ? undefined : git.nextAction]);
          const checks =
            ci === undefined
              ? undefined
              : [ci.words, ci.failed.map(({ name }) => name).join(", ")]
                  .filter((part) => part !== "")
                  .join(": ");
          return (
            <PageRow
              key={`where-${repo.repo}`}
              line={saidFacts([said, checks])}
              title={gitWhereLine("production", target, remote)}
            />
          );
        })),
  ];
  const runs: PlaceWorkParts["runs"] =
    flow.releases.length > 0
      ? {
          kind: "rows",
          rows: flow.releases.map((entry) => {
            const recorded = entry.history?.changes ?? [];
            return (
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
                summary={{
                  count: entry.history === undefined ? undefined : recorded.length,
                  faces: makerFaces(
                    makersOf(
                      recorded.map(({ number }) => ({
                        mateProjectId: flow.merged.find((change) => change.number === number)
                          ?.mateProjectId,
                      })),
                    ),
                  ),
                }}
                when={moment}
              />
            );
          }),
        }
      : flow.releasesRead === "unread"
        ? { kind: "reading" }
        : flow.releasesRead === "refused"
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
