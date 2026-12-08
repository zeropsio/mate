import { Link } from "@tanstack/react-router";
import type { RepositoryReading } from "@t3tools/client-runtime/data/projections/project";
import { ChevronRightIcon } from "lucide-react";

import { codeRepositories, overviewCodeLine } from "~/components/settingsNext/code/code.logic";
import { OverviewStandInRow } from "~/components/settingsNext/overview/Overview";
import { Dot } from "~/components/ui/dot";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { repoState } from "../gitMirror.logic";

export function OverviewCodeRow({
  groupId,
  now,
  repos,
  read,
}: {
  readonly groupId: string;
  readonly now: number;
  readonly repos: ReadonlyArray<RepositoryReading> | undefined;
  readonly read: "reading" | "known" | "unavailable";
}) {
  const listed = codeRepositories(read, repos);
  if (listed.kind === "reading") {
    return (
      <Loading label="Repositories" shape="rows">
        <OverviewStandInRow />
      </Loading>
    );
  }
  const { line, trouble } = overviewCodeLine(
    listed.kind === "unavailable"
      ? null
      : (listed.kind === "rows" ? listed.entries : []).map((entry) => ({
          name: entry.name,
          state: repoState(entry, { apps: null, orgName: undefined, now }),
        })),
  );
  return (
    <Row
      data-zerops-surface="overview-code"
      line={
        <span className="inline-flex max-w-full items-center gap-1.5">
          {trouble === undefined ? null : <Dot tone={trouble === "bad" ? "danger" : "warning"} />}
          <span className="truncate">{line}</span>
        </span>
      }
      meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
      pressable
      render={<Link params={{ groupId }} search={{ tab: "code" }} to="/group/$groupId/settings" />}
      size="sm"
      title="Code"
    />
  );
}
