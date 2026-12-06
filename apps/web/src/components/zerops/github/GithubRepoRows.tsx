import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { codeRepositories } from "~/components/settingsNext/code/code.logic";
import { CodeRepoStatus } from "~/components/settingsNext/code/CodeRepoStatus";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { repoState, type RepoStateApps } from "../gitMirror.logic";

export function OverviewRepoRows({
  now,
  repos,
  apps,
  orgName,
  read,
}: {
  readonly now: number;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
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
        <Loading className="mx-2" count={2} label="Repositories" shape="rows" />
      ) : (
        <List className="grid divide-y divide-border" render={<ul />}>
          {listed.entries.map((entry) => (
            <Row
              key={entry.name}
              line={<CodeRepoStatus state={repoState(entry, { apps, orgName, now })} />}
              lineWraps
              render={<li />}
              size="sm"
              title={<RealName>{entry.name}</RealName>}
            />
          ))}
        </List>
      )}
    </Card>
  );
}
