import { navigationOfOverviewLiteral } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { CSSProperties } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { ChatHeader } from "~/components/chat/ChatHeader";
import type { OutcomeModel } from "~/components/chat/conversation.logic";
import { TurnReport } from "~/components/chat/TurnReport";
import { Sidebar, SidebarContent, SidebarProvider } from "~/components/ui/sidebar";
import { Text } from "~/components/ui/text";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { StatusPanel } from "~/components/zerops/work/StatusPanel";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";

import { contactDraftAddress, draftAddressUrl } from "../change-rows.fixtures";
import {
  defineFlow,
  fixtureChangeMetadata,
  fixtureMateLink,
  FixtureWorkConversation,
  stateElement,
  type FlowEvidence,
} from "../mount";
import { projectDetail, projectFixtureOrg } from "../project-page.fixtures";
import workStates from "../work.states";
import { workFixture } from "./fixtures";

const {
  app,
  changes,
  evidence: accountEvidence,
} = workFixture({
  draft: 1,
  preview: 1,
  stage: 1,
});
const draft = changes[0]!;
const mate = {
  name: "Anya",
  tint: "violet",
  shape: "gem",
  projectId: draft.mateProjectId,
  groupId: app.id,
  project: app.name,
  projectUrl: "https://app.example.test/project/anya",
  connected: true,
} as const;
const threadRef = {
  environmentId: EnvironmentId.make("fixture-work-mount"),
  threadId: ThreadId.make("fixture-work-mount"),
};
const draftAddresses = [
  {
    ...contactDraftAddress,
    answers: "serves",
    change: { repo: draft.repo, number: draft.number },
  },
] as const;
const detail = projectDetail(app.id, [{ kind: "changes", value: changes }]);
const account = accountEvidence.account!;
const evidence: FlowEvidence = {
  ...accountEvidence,
  account: {
    ...account,
    commits: [
      ...account.commits.filter((commit) => !("scope" in commit) || commit.scope !== detail.scope),
      fixtureMateLink(projectFixtureOrg, mate.projectId, mate.projectId, threadRef.environmentId),
    ],
    arriving: [
      detail,
      fixtureChangeMetadata(projectFixtureOrg, {
        change: draft,
        review: {
          files: [],
          commits: [],
          filesTruncated: false,
          commitsTruncated: false,
          conflictPaths: [],
          mergeBase: null,
        },
      }),
    ],
  },
  atomSeeds: {
    ...accountEvidence.atomSeeds,
    mates: new Map([[threadRef.environmentId, mate]]),
  },
};
const outcome: OutcomeModel = {
  key: "outcome:work-mount",
  turnKey: "work-mount",
  live: [],
  landed: [],
  checks: null,
  pictures: [],
  created: [],
  notDone: [],
  planLeft: [],
  changes: [{ repository: draft.repo, number: draft.number }],
  crewTask: null,
  activity: [],
  later: { services: [], changes: [], tasks: [], pages: [], views: [], files: [], answered: false },
};
const noAction = () => {};
const noScript = async () => {
  throw new Error("This conversation has no project scripts.");
};
const conversation = { threadRef, groupId: app.id };

function MountState({ draftLink }: { readonly draftLink: boolean }) {
  return (
    <SidebarProvider className="h-dvh" style={{ "--sidebar-width": "435px" } as CSSProperties}>
      <Sidebar collapsible="none">
        <SidebarContent>
          <div className="space-y-2 px-3 py-4">
            <Text variant="heading" className="px-2">
              {app.name}
            </Text>
            <div className="flex items-center gap-2 rounded-card bg-sidebar-accent px-2 py-2">
              <MateFace size={24} state="idle" tint={mate.tint} shape={mate.shape} />
              <Text variant="label">{mate.name}</Text>
            </div>
          </div>
        </SidebarContent>
      </Sidebar>
      <ZeropsReviewProvider conversation={conversation}>
        <FixtureWorkConversation addresses={draftAddresses} groupId={app.id} threadRef={threadRef}>
          {({ changes: read, closedPanelControls, panelOpen }) => (
            <div className="flex min-w-0 flex-1 flex-col">
              <WorkspacePageHeader
                className="relative bg-toolbar text-toolbar-foreground"
                data-chat-header=""
              >
                <ChatHeader
                  activeThreadEnvironmentId={threadRef.environmentId}
                  activeThreadId={threadRef.threadId}
                  activeThreadTitle={draft.title}
                  isServerThread
                  activeProjectName={app.name}
                  activeProjectCwd={null}
                  activeProjectFaviconPath={null}
                  activeProjectScripts={undefined}
                  openInCwd={null}
                  preferredScriptId={null}
                  keybindings={[]}
                  availableEditors={[]}
                  rightPanelOpen={panelOpen}
                  onNewThreadInProject={noAction}
                  onEditCrewmateJob={noAction}
                  onEditBrief={noAction}
                  onRunProjectScript={noAction}
                  onAddProjectScript={noScript}
                  onUpdateProjectScript={noScript}
                  onDeleteProjectScript={noScript}
                />
                {closedPanelControls}
              </WorkspacePageHeader>
              <div
                className="mx-auto w-full max-w-3xl space-y-4 px-6 py-10"
                aria-label="Conversation"
              >
                <Text render={<p />} variant="voice">
                  Undo now restores an item to its original list.
                </Text>
                {draftLink && read !== undefined ? (
                  <ChatMarkdown
                    cwd={undefined}
                    text={`Try the [draft](${draftAddressUrl}) to see it in action.`}
                    variant="answer"
                  />
                ) : null}
                {read === undefined ? null : (
                  <TurnReport
                    facts={{
                      changes: {
                        groupId: app.id,
                        rows: read.map(navigationOfOverviewLiteral),
                        reader: {
                          mateName: mate.name,
                          userId: draft.authorUserId ?? undefined,
                          person: () => undefined,
                          clock: (at) => at,
                        },
                      },
                    }}
                    onOpenImage={noAction}
                    outcome={outcome}
                  />
                )}
              </div>
              <div className="mx-auto mt-auto w-full max-w-3xl px-6 pb-6">
                <StatusPanel
                  groupId={app.id}
                  mate={mate}
                  mateProjectId={mate.projectId}
                  threadRef={threadRef}
                />
              </div>
            </div>
          )}
        </FixtureWorkConversation>
      </ZeropsReviewProvider>
    </SidebarProvider>
  );
}

const flow = defineFlow(
  {
    title: workStates.title,
    area: workStates.area,
    states: [
      { id: "mount-closed", label: "Work sidebar closed" },
      { id: "mount-open", label: "Draft link opens Work" },
    ],
  },
  {
    view: MountState,
    frame: "page",
    states: {
      "mount-closed": { kind: "evidence", props: { draftLink: false }, evidence },
      "mount-open": { kind: "evidence", props: { draftLink: true }, evidence },
    },
  },
);
export default {
  "mount-closed": stateElement(flow, "mount-closed"),
  "mount-open": stateElement(flow, "mount-open"),
};
