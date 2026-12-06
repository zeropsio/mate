import {
  settingsAccess,
  type CanonicalProjectFlow,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import { Atom } from "effect/reactivity";
import { ArrowUpRightIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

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
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useGitTargetOperations } from "~/zerops/useGitTargetOperations";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { codePress, codeReaderLine, codeReaders, codeRepositories } from "./code.logic";

const dotTone = {
  quiet: "neutral",
  busy: "info",
  ok: "success",
  warn: "warning",
  bad: "danger",
} as const satisfies Record<RepoState["tone"], DotTone>;

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({ projects: {}, stages: {} });

export function CodeSection({
  application,
  groupId,
  projectName,
  connectReturned = null,
}: {
  readonly application: Pick<ApplicationPlaces, "flow" | "groupRead">;
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const [connecting, setConnecting] = useState(connectReturned);
  const session = useZeropsSessionOptional();
  const mayManageGithub = viewerOffers(session).connectGithub;
  const git = useGitTargetOperations(groupId);
  const { orgId } = git;
  const canConnect = mayManageGithub && hqOffer(git.can, HQ_REMOTE_WRITE_VERB).kind === "allowed";
  const { flow, groupRead } = application;
  const read = codeRepositories(groupRead, flow?.codeRepos ?? flow?.repos);
  const repos = read.kind === "rows" ? read.entries : undefined;
  const stageIds =
    flow?.stageEnvironments
      .filter(({ target }) => target.kind === "git")
      .map(({ id }) => id)
      .join("\n") ?? "";
  const accessKey = useMemo<SettingsAccessKey | null>(
    () =>
      orgId === null || stageIds === ""
        ? null
        : { orgId, appId: groupId, projectIds: [], stageIds: stageIds.split("\n") },
    [orgId, groupId, stageIds],
  );
  const { stages } = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
  const access = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null) return access?.demand(accessKey);
  }, [access, accessKey]);
  const readers = codeReaders(stages);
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
        <Card size="rows" variant={read.kind === "unavailable" ? "slot" : undefined}>
          {read.kind === "unavailable" ? (
            <EmptyState size="row">Repositories are unavailable.</EmptyState>
          ) : read.kind === "reading" ? (
            <Loading count={3} label="Repositories" shape="rows" />
          ) : read.entries.length === 0 ? (
            <EmptyState size="row">No code repository yet.</EmptyState>
          ) : (
            <List className="grid min-w-0" render={<ul />}>
              {read.entries.map((entry) => (
                <CodeRow
                  canConnect={canConnect}
                  context={context}
                  entry={entry}
                  groupId={groupId}
                  key={entry.name}
                  onConnect={(repo) => setConnecting({ repo })}
                  orgId={orgId}
                  readersLine={codeReaderLine(readers.get(entry.name))}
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
  readersLine,
}: {
  readonly canConnect: boolean;
  readonly context: Parameters<typeof repoState>[1];
  readonly entry: NonNullable<CanonicalProjectFlow["codeRepos"]>[number];
  readonly groupId: string;
  readonly onConnect: (repo: string) => void;
  readonly orgId: string | null;
  readonly readersLine: string | undefined;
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
          {readersLine === undefined ? null : ` · ${readersLine}`}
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
