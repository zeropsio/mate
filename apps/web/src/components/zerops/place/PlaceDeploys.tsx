import { shortCommit } from "@t3tools/client-runtime/zerops";
import { deployLogTarget, type HqJob } from "@t3tools/client-runtime/zerops/hq";

import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { ChangeAge } from "../system/ChangeRow";
import { ZeropsDeployLog } from "../ZeropsDeployLog";

const STATUS: Record<HqJob["state"], string> = {
  queued: "Queued",
  submitting: "Submitting",
  building: "Building",
  live: "Deployed",
  failed: "Failed",
  refused: "Refused",
  unresolved: "Status unresolved",
  skipped: "Skipped",
  superseded: "Superseded",
};

/** The place's recent deploy jobs in HQ's order, with the platform's log when HQ has its ID. */
export function PlaceDeploys({
  jobs,
  projectId,
}: {
  readonly jobs: ReadonlyArray<HqJob>;
  readonly projectId: string;
}) {
  return (
    <Section count={jobs.length} data-zerops-surface="place-deploys" title="Deploys">
      <Card size="rows">
        {jobs.length === 0 ? (
          <EmptyState size="row">No deploys are listed for this place.</EmptyState>
        ) : (
          <List render={<ul />}>
            {jobs.map((job) => {
              const target = deployLogTarget(job);
              const service = job.service ?? "Service deploy";
              const version =
                job.cause === "release" && job.ref !== null
                  ? job.ref
                  : job.sha === null
                    ? undefined
                    : shortCommit(job.sha);
              return (
                <li
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 pr-2"
                  key={job.id}
                >
                  <Row
                    line={[STATUS[job.state], job.reason || undefined].filter(Boolean).join(" · ")}
                    lineWraps
                    meta={<ChangeAge at={job.endedAt ?? job.at} />}
                    size="sm"
                    title={version === undefined ? service : `${service} · ${version}`}
                  />
                  {target === undefined ? null : (
                    <ZeropsDeployLog projectId={projectId} service={service} target={target} />
                  )}
                </li>
              );
            })}
          </List>
        )}
      </Card>
    </Section>
  );
}
