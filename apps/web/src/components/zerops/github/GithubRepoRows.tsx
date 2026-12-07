import { Link } from "@tanstack/react-router";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { ChevronRightIcon } from "lucide-react";

import { codeRepositories } from "~/components/settingsNext/code/code.logic";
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
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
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
  const sources = listed.kind === "rows" ? listed.entries : [];
  const order = sources
    .map((entry) => {
      const { tone } = repoState(entry, { apps: null, orgName: undefined, now });
      return { name: entry.name, problem: tone === "warn" || tone === "bad", tone };
    })
    .sort((left, right) => Number(right.problem) - Number(left.problem));
  const names = order
    .slice(0, 3)
    .map(({ name, problem }) => (problem ? `${name} is out of sync` : name));
  const more = order.length - names.length;
  const trouble = order[0]?.problem === true ? order[0].tone : undefined;
  const line =
    listed.kind === "unavailable"
      ? "Repositories are unavailable"
      : names.length === 0
        ? "No repository yet"
        : `${names.join(" · ")}${more > 0 ? ` and ${more} more` : ""}`;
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
