import { engineThreadOfRecords, personItem } from "@t3tools/client-runtime/data/fixtures";
import {
  navigationOfOverviewLiteral,
  overviewStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import {
  EnvironmentId,
  ThreadId,
  type MessageAbout,
  type ScopedThreadRef,
} from "@t3tools/contracts";

import type { WaitingMate } from "~/zerops/waiting.logic";
import { WaitingList } from "~/components/zerops/SidebarWaiting";
import { Card } from "~/components/ui/card";
import { taskAskedAt, taskRecords, workTaskFixture } from "./task.states";

import type { TimelineRowSharedState } from "~/components/chat/timelineContext";
import { harnessAppearance } from "../harnessPage";
import {
  FixtureDraftEditor,
  FixtureUserMessage,
  fixtureChangePicture,
  fixtureMateLink,
  legacyStateElement,
} from "../mount";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  zeropsProject,
} from "../project-page.fixtures";
import type { WorkStates } from "../workHarness";
import { weatherWizardPicture } from "./ask-picture.fixtures";

const appId = "weather-wizard";
const projectId = "weather-wizard-mate";
const environmentId = EnvironmentId.make("fixture-work-ask");
const threadRef: ScopedThreadRef = { environmentId, threadId: ThreadId.make("fixture-work-ask") };
const words = "make the crest smaller and keep the brass borders";
const about: MessageAbout = { kind: "change", repo: "appdev", number: 3 };
const title = "Give Weather Wizard a wizarding-school almanac theme";
const at = Date.parse("2026-12-02T18:24:00.000Z");
const picture = fixtureChangePicture(
  projectFixtureOrg,
  { appId, repo: about.repo, number: about.number, id: "observatory" },
  weatherWizardPicture,
);
const change = {
  ...overviewStandingLiterals.author[0]!,
  appId,
  repo: about.repo,
  number: about.number,
  title,
  body: `![Weather Wizard](${picture.path})`,
  mateProjectId: projectId,
};
const account = projectEvidence({
  apps: [
    projectApp(appId, "Weather Wizard", {
      projectIds: [projectId],
      changes: [navigationOfOverviewLiteral(change)],
    }),
  ],
  placements: [matePlacement(appId, projectId, "Amos")],
  projects: [zeropsProject(projectId, "Amos", ["mate"])],
  commits: [
    fixtureMateLink(projectFixtureOrg, projectId, projectId, environmentId),
    projectDetail(appId, [{ kind: "changes", value: [change] }]),
    picture.read,
  ],
});
const evidence = {
  ...account,
  atomSeeds: {
    ...account.atomSeeds,
    mates: new Map([
      [
        environmentId,
        {
          name: "Amos",
          projectId,
          tint: "rose" as const,
          shape: "gem" as const,
          project: "Weather Wizard",
          projectUrl: "https://app.example.test/project/weather-wizard-mate",
          connected: true,
        },
      ],
    ]),
  },
};

const transcript: TimelineRowSharedState = {
  timestampFormat: "24-hour",
  routeThreadKey: "fixture-work-ask",
  threadRef,
  markdownCwd: undefined,
  resolvedTheme: harnessAppearance,
  workspaceRoot: undefined,
  skills: [],
  activeThreadEnvironmentId: environmentId,
  onRunShellCommand: undefined,
  onImageExpand: () => undefined,
  speaker: { name: "Amos", tint: "rose" },
  standUpAsk: null,
  livePauseId: null,
  usagePause: null,
  agentPanelModel: {
    workflows: [],
    directAgents: [],
    runningCount: 0,
    waitingCount: 0,
    idleCount: 0,
    settledCount: 0,
    stoppedCount: 0,
    totalTokens: 0,
    hasAgents: false,
    liveCount: 0,
  },
  onOpenAgents: () => undefined,
  onSteerQueuedMessage: () => undefined,
  steerQueuedMessageShortcutLabel: null,
  onRemoveQueuedMessage: () => undefined,
  arrivedAfter: null,
  syncing: false,
  onHoldReading: () => undefined,
};
const sent = engineThreadOfRecords(
  { environmentId, conversationId: threadRef.threadId },
  {
    runs: [],
    requests: [],
    items: [
      personItem(`${threadRef.threadId}/r/1`, 1, words, {
        runId: null,
        about,
        at,
        delivery: { state: "delivered", at },
      }),
    ],
  },
)?.messages[0];

const space = "mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-end px-4 pb-8";
const askFixture = workTaskFixture("task-asks");

function AskActsFixture() {
  const mate: WaitingMate = {
    projectId: "anya",
    name: "Anya",
    tint: "violet",
    shape: "gem",
    face: "needs",
    kind: "question",
  };
  const task = taskRecords["task-asks"];
  const wait = {
    appId: askFixture.app.id,
    appName: askFixture.app.name ?? "Unknown",
    taskId: task.id,
    title: task.title,
    at: taskAskedAt,
  };
  return (
    <main className="mx-auto w-[435px] max-w-full py-10" data-kit-state="ask-acts">
      <Card data-zerops-surface="ask-acts">
        <WaitingList
          counts={{ running: 0, doneToday: 0 }}
          items={[
            {
              kind: "change",
              key: "merge",
              act: { kind: "press", label: "Merge" },
              mate: {
                ...mate,
                name: "Sol",
                kind: "change",
                change: {
                  groupId: "delete-me",
                  repository: "appdev",
                  number: 3,
                  title: "Sort deleted items by date",
                  press: "Merge",
                },
              },
            },
            {
              kind: "asked",
              key: "answer",
              board: wait,
              act: { kind: "answer", label: "Send", wait },
            },
            {
              kind: "question",
              key: "question",
              mate: { ...mate, text: "Which date should the search show?" },
              act: { kind: "conversation", label: "Open the question", target: mate },
            },
            {
              kind: "sign-in",
              key: "sign-in",
              act: { kind: "door", label: "Sign in" },
              mate: {
                ...mate,
                projectId: "lark",
                name: "Lark",
                tint: "sky",
                kind: "sign-in",
                text: "Agent sign-in needed",
              },
            },
          ]}
          onClose={() => {}}
          verbs={{ onOpenCrew: () => {}, onOpenMate: () => {} }}
        />
      </Card>
    </main>
  );
}

const askEvidence = askFixture.evidence;
const askAccount = askEvidence.account;

export default {
  "ask-acts": legacyStateElement(<AskActsFixture />, {
    ...askEvidence,
    ...(askAccount === undefined
      ? {}
      : { account: { ...askAccount, commits: [], arriving: askAccount.commits } }),
  }),
  "ask-chip": legacyStateElement(
    <main className={space} data-kit-state="ask-chip">
      <div
        className="rounded-sheet border border-border bg-card px-4 py-3 shadow-lg/5"
        data-slot="composer-shell"
      >
        <FixtureDraftEditor
          thread={threadRef}
          about={about}
          prompt={words}
          placeholder="Ask Amos…"
        />
      </div>
    </main>,
    evidence,
  ),
  "ask-sent": legacyStateElement(
    <main className={space} data-kit-state="ask-sent">
      {sent === undefined ? null : (
        <FixtureUserMessage
          shared={transcript}
          row={{
            kind: "message",
            id: `message:${sent.id}`,
            createdAt: sent.createdAt,
            message: sent,
            receipt: "seen",
            aside: false,
            imageOnly: false,
            showAssistantMeta: false,
          }}
        />
      )}
    </main>,
    evidence,
  ),
} satisfies WorkStates;
