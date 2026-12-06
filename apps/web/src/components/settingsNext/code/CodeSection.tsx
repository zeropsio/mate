import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot, type DotTone } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { RealName } from "~/components/ui/real-name";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { GitMirrorDialog } from "~/components/zerops/GitMirrorDialog";
import { repoState, type RepoState } from "~/components/zerops/gitMirror.logic";
import { useRepoPress } from "~/components/zerops/github/repoPress";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { useCompactProjectFlows, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { codePress } from "./code.logic";

const dotTone = {
  quiet: "neutral",
  busy: "info",
  ok: "success",
  warn: "warning",
  bad: "danger",
} as const satisfies Record<RepoState["tone"], DotTone>;

export function CodeSection({
  groupId,
  projectName,
  connectReturned = null,
}: {
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
  const session = useZeropsSessionOptional();
  const mayManageGithub = viewerOffers(session).connectGithub;
  const git = useGitTargetOperations(groupId);
  const canConnect = mayManageGithub && hqOffer(git.can, HQ_REMOTE_WRITE_VERB).kind === "allowed";
  const flow = useCompactProjectFlows([groupId]).flows.get(groupId);
  const repos = (flow?.codeRepos ?? flow?.repos)?.filter((entry) => entry.name !== RECIPE_REPO);
  const mirror = useGitMirrorApps(
    repos?.some((entry) => entry.remote?.via === "app" && entry.remote.invalidSince !== null) ??
      false,
  );
  const context = {
    apps: mirror.apps?.kind === "ready" ? mirror.apps : null,
    orgName: session?.activeOrganization?.name,
    now: useNowMs(repos?.some((entry) => entry.remote != null) ?? false),
  };

  return (
    <div className={PAGE_TAB_BODY}>
      <Section
        aria-label="Repositories"
        count={repos !== undefined && repos.length > 1 ? repos.length : undefined}
        data-zerops-surface="project-code"
        line={
          mayManageGithub
            ? "Where this project's code is kept, and whether GitHub holds a copy."
            : "Only an Owner or Admin of the organization connects code to GitHub"
        }
        size="page"
        title="Repositories"
      >
        <Card size="rows">
          {repos === undefined ? (
            <Loading count={3} label="Repositories" shape="rows" />
          ) : repos.length === 0 ? (
            <EmptyState size="row">No code repository yet.</EmptyState>
          ) : (
            <List className="grid min-w-0" render={<ul />}>
              {repos.map((entry) => (
                <CodeRow
                  canConnect={canConnect}
                  context={context}
                  entry={entry}
                  groupId={groupId}
                  key={entry.name}
                  onConnect={(repo) => setConnecting({ repo })}
                  orgId={git.orgId}
                />
              ))}
            </List>
          )}
        </Card>
        {connecting === null ? null : (
          <GitMirrorDialog
            appId={groupId}
            appName={projectName ?? "this project's code"}
            key={connecting.repo}
            onClose={() => setConnecting(null)}
            repo={connecting.repo}
          />
        )}
      </Section>
    </div>
  );
}

function CodeRow({
  canConnect,
  context,
  entry,
  groupId,
  onConnect,
  orgId,
}: {
  readonly canConnect: boolean;
  readonly context: Parameters<typeof repoState>[1];
  readonly entry: NonNullable<ZeropsProjectFlow["codeRepos"]>[number];
  readonly groupId: string;
  readonly onConnect: (repo: string) => void;
  readonly orgId: string | null;
}) {
  const held = useRepoPress(orgId, groupId, entry.name, entry);
  const press =
    held.kind !== "working" ? null : held.press.kind === "connect" ? "connecting" : "disconnecting";
  const state = repoState(entry, { ...context, press });
  const action = codePress(state, canConnect);
  return (
    <Row
      control={
        action === null ? null : action.kind === "open" ? (
          <Button
            render={<a href={action.href} rel="noreferrer" target="_blank" />}
            size="sm"
            variant="ghost-muted"
          >
            Open on GitHub <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button onClick={() => onConnect(entry.name)} size="sm" variant="secondary">
            {action.kind === "connect" ? "Connect to GitHub" : "Reconnect"}
          </Button>
        )
      }
      line={
        <>
          <Dot className="me-1.5 align-middle" tone={dotTone[state.tone]} />
          {state.destination === null ? null : `${state.destination.label} · `}
          {state.tone === "quiet" && state.destination === null
            ? "Kept in Mate · not on GitHub"
            : state.line}
        </>
      }
      lineWraps
      render={<li />}
      size="md"
      title={
        <Text render={<span />} variant="code">
          <RealName>{entry.name}</RealName>
        </Text>
      }
    />
  );
}
