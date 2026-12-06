/** The project overview links to Code and shows each repository's remote state. */
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { repoState, type RepoStateApps } from "../gitMirror.logic";
import { StateWords } from "./RepositoryUpkeep";

/** One link to Code per repository. Upkeep remains on the Code tab. */
export function OverviewRepoRows({
  groupId,
  now,
  repos,
  apps,
  orgName,
}: {
  readonly groupId: string;
  readonly now: number;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly apps: RepoStateApps | null;
  readonly orgName: string | undefined;
}) {
  const listed = repos?.filter((entry) => entry.name !== RECIPE_REPO);
  if (listed?.length === 0) {
    return (
      <Card data-zerops-surface="overview-code" size="sm" variant="slot">
        <Text render={<p />} variant="remark">
          No code yet. A Mate creates the repository with its first change.
        </Text>
      </Card>
    );
  }
  return (
    <Card size="rows" data-zerops-surface="overview-code">
      {listed === undefined ? (
        <Loading className="mx-2" count={2} label="Repositories" shape="rows" />
      ) : (
        <List className="grid divide-y divide-border" render={<ul />}>
          {listed.map((entry) => {
            const state = repoState(entry, { apps, orgName, now });
            return (
              <li key={entry.name}>
                <Row
                  line={
                    <>
                      {state.destination === null ? null : (
                        <>
                          <RealName>{state.destination.label}</RealName>
                          {" · "}
                        </>
                      )}
                      <StateWords state={state} />
                    </>
                  }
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
            );
          })}
        </List>
      )}
    </Card>
  );
}
