import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { DraftId } from "~/composerDraftStore";
import type { MatePageConversationStageProps } from "~/components/zerops/MatePageConversationStage";
import { AgentSignInView } from "~/components/zerops/ZeropsAgentSignIn";
import type { EvidenceFixture } from "./mount";

const name = "Wren";
const environmentId = EnvironmentId.make("wren");
const draft = {
  kind: "draft",
  id: "wren-draft" as DraftId,
  thread: { environmentId, threadId: ThreadId.make("wren-first-conversation") },
} as const;
const ignore = () => {};
const offers = { write: true, ownerName: undefined };
const mate = {
  name,
  tint: "sky",
  shape: "pick",
  project: undefined,
  projectUrl: "https://app.example.test/project/wren",
  connected: true,
} as const;
const empty = {
  phase: null,
  agentReady: false,
  runtimes: [],
  unknown: null,
  addedBy: undefined,
  signInKnown: true,
  signInStanding: { kind: "signed-in", viewerCanRun: true },
  signIn: null,
} as const;
const base = { mate, name, empty, offer: offers, onRetry: ignore };

function fixture(
  opening: MatePageConversationStageProps["opening"],
  change: Partial<MatePageConversationStageProps> = {},
): EvidenceFixture<MatePageConversationStageProps> {
  return {
    kind: "evidence",
    props: { ...base, opening, ...change },
    route: { path: "/mate/$projectId", entry: "/mate/wren" },
    evidence: { viewer: { user: null, activeOrganization: null } },
  };
}

function signIn(credPresent: boolean, watching = false) {
  const canSignIn = !watching;
  const signInStanding: MateSignInStanding = credPresent
    ? {
        kind: "signed-in-outside-mate",
        canSignIn,
        waitsOnViewer: canSignIn,
        need: "outside-mate",
        replace: ["claude-code"],
        line: "Claude Code was signed in from a terminal.",
      }
    : {
        kind: "needs-sign-in",
        canSignIn,
        waitsOnViewer: canSignIn,
        need: "first-sign-in",
        replace: [],
        line: watching ? "Waiting for sign-in" : "Waiting for your sign-in",
      };
  const localDraft = watching ? null : draft;
  return fixture(
    { kind: "needs-sign-in", conversation: localDraft, draft: localDraft },
    {
      offer: watching ? { write: false, ownerName: "Mira" } : offers,
      empty: {
        ...empty,
        signInStanding,
        signIn: watching ? null : (
          <AgentSignInView
            agents={[
              { agentId: "claude-code", credPresent },
              { agentId: "codex", credPresent: false },
            ]}
            mateName={name}
            codeField
            onStart={ignore}
            onCancel={ignore}
            onSubmitCode={async () => false}
            terminal={() => null}
          />
        ),
      },
    },
  );
}

export const matePageFixtures = {
  loading: fixture({ kind: "loading", draft: null }, { name: "", mate: null }),
  linked: fixture({
    kind: "starting-first-conversation",
    project: { environmentId, projectId: ProjectId.make("dev") },
    draft: null,
  }),
  "sign-in": signIn(false),
  "outside-mate": signIn(true),
  "outside-mate-watcher": signIn(true, true),
  watcher: signIn(false, true),
  "waiting-for-operator": fixture({ kind: "waiting-for-operator", draft: null }),
  ready: fixture({ kind: "ready", conversation: draft, draft }),
  failed: fixture({
    kind: "failed",
    words: "The first conversation could not be prepared.",
    draft: null,
  }),
  link: fixture(
    { kind: "link", draft: null },
    { linkView: { kind: "reaching", headline: "Reconnecting to Wren.", below: null } },
  ),
};
