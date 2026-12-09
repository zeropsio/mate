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
                title={changeWorkTitle(change)}
              />
            </li>
          ))}
        </ul>
      )}
      {publication?.mainHead == null ? null : (
        <Text className="px-3 py-2" render={<p />} variant="note">
          Latest recorded main: {publication.mainHead.slice(0, 7)} ·{" "}
          <ChangeAge at={publication.updatedAt} />
        </Text>
      )}
      <Collapsible className="mx-3">
        {/* A quiet door at the rows' edge, in the note's size: the commits are a second read. */}
        <CollapsibleTrigger render={<InlineButton />}>
          <Text render={<span />} variant="note">
            History
          </Text>
        </CollapsibleTrigger>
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
