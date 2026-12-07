import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Row } from "~/components/ui/row";
import { GitBrowserLink, type GitRepoAt } from "./gitBrowser/GitBrowserLink";
import type { HistoryChange } from "./ZeropsHistoryView";
import { ChangeAge } from "./system/ChangeRow";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { useAppWork } from "~/zerops/useAppWork";

interface RecordedStageHistoryProps {
  readonly repo: GitRepoAt;
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly publication: RepoListEntry | undefined;
  readonly onOpenChange?: ((change: HistoryChange, from: HTMLElement) => void) | undefined;
  readonly children: ReactNode;
}

/** Recorded changes are shown before History is opened to read the commits. */
export function RecordedStageHistory({
  repo,
  changes,
  publication,
  onOpenChange,
  children,
}: RecordedStageHistoryProps) {
  const { rows } = useAppWork(repo.appId);
  return (
    <div data-zerops-surface="recorded-stage-history">
      {changes === undefined ? (
        <Loading className="my-2" count={3} label="Recorded changes" shape="lines" />
      ) : (
        <ul>
          {changes.map((change) => (
            <li key={`${change.repository}-${String(change.number)}`}>
              <Row
                meta={<ChangeAge at={change.mergedAt} />}
                onClick={(event) => onOpenChange?.(change, event.currentTarget)}
                pressable
                render={<button type="button" />}
                size="sm"
                title={changeWorkTitle(change, rows)}
              />
            </li>
          ))}
        </ul>
      )}
      {publication?.mainHead == null ? null : (
        <Text className="py-2" render={<p />} variant="note">
          Latest recorded main: {publication.mainHead.slice(0, 7)} ·{" "}
          <ChangeAge at={publication.updatedAt} />
        </Text>
      )}
      <Collapsible>
        <CollapsibleTrigger render={<InlineButton />}>History</CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="flex flex-col gap-2 pt-2">
            {children}
            <div>
              <GitBrowserLink to={{ ...repo, view: "commits" }}>Browse in Git</GitBrowserLink>
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}
