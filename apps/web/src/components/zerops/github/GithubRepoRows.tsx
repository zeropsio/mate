import { Link } from "@tanstack/react-router";
import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { ChevronRightIcon } from "lucide-react";
import { codeRepositories } from "~/components/settingsNext/code/code.logic";
import { CodeRepoStatus } from "~/components/settingsNext/code/CodeRepoStatus";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { repoState, type RepoStateApps } from "@t3tools/client-runtime/zerops/repoState";

export function OverviewRepoRows({
  groupId,
  now,
  repos,
  apps,
  orgName,
  read,
}: {
  readonly groupId: string;
  readonly now: number;
  readonly repos: ProjectRepositories["shown"];
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
  readonly read: "reading" | "known" | "unavailable";
}) {
  const listed = codeRepositories(read, repos);
  if (listed.kind === "unavailable" || (listed.kind === "rows" && listed.entries.length === 0)) {
    return (
      <Card data-zerops-surface="overview-code" size="sm" variant="slot">
        <Text render={<p />} variant="remark">
          {listed.kind === "unavailable"
            ? "Repositories are unavailable."
            : "No code yet. A Mate creates the repository with its first change."}
        </Text>
      </Card>
    );
  }
  return (
    <Card size="rows" data-zerops-surface="overview-code">
      {listed.kind === "reading" ? (
        <Loading label="Repositories" shape="rows">
          <Row
            line={
              <span className="flex h-4 items-center">
                <Skeleton className="h-2.5 w-40" surface="card" />
              </span>
            }
            size="sm"
            title={
              <span className="flex h-5 items-center">
                <Skeleton className="h-3 w-24" surface="card" />
              </span>
            }
          />
        </Loading>
      ) : (
        <List className="grid divide-y divide-border" render={<ul />}>
          {listed.entries.map((entry) => (
            <li key={entry.name}>
              <Row
                line={<CodeRepoStatus state={repoState(entry, { apps, orgName, now })} />}
                lineWraps
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                pressable
                render={
                  <Link
                    params={{ groupId }}
                    search={{ tab: "code" }}
                    to="/group/$groupId/settings"
                  />
                }
                size="sm"
                title={<RealName>{entry.name}</RealName>}
              />
            </li>
          ))}
        </List>
      )}
    </Card>
  );
}
