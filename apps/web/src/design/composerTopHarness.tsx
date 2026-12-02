/**
 * The composer's top — what waits on the person, in one look — in the composer's own frame: a
 * Mate's changes waiting for review (one change, two, three, and five: the newest three and "and 2
 * more"), and what it asks: an approval, a question and a vault value; and the crew's current run
 * while it waits on the reader out of view (`?crew=`: review, question, failed, plan, limit), its
 * card in this conversation or, with `&card=none`, nowhere here.
 * The individual HQ states use `?state=` on `/design-composer-top.html`.
 */
import {
  mateStandingStrip,
  mateStartingFrom,
  mateStartQuestion,
  mateWorkRows,
  mateWorkStandingRows,
  type MateStandingStrip,
} from "@t3tools/client-runtime/zerops";
import {
  composerLeaseStarts,
  composerStandingStates,
  composerStartBase,
  composerStartQuestion,
  standingFixture,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  mateWorkLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { ApprovalRequestId, type CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { CrewRunDockView } from "~/components/ask/CrewRunDock";
import { crewRunNow } from "~/components/ask/crewRunCard.logic";
import { crewRunDock } from "~/components/ask/crewRunDock.logic";
import { conversationReadOnly, type ZeropsConversationReadOnly } from "~/components/ChatView.logic";
import { ComposerFooterPrimaryActions } from "~/components/chat/ComposerFooterPrimaryActions";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { ComposerPendingApprovalPanel } from "~/components/chat/ComposerPendingApprovalPanel";
import {
  ComposerPendingUserInputPanel,
  ComposerPendingUserInputReadOnlyPanel,
} from "~/components/chat/ComposerPendingUserInputPanel";
import { HeaderReviewDoor } from "~/components/zerops/SidebarProjectReview";
import { mateHeaderReview } from "~/components/zerops/SidebarProjectReview.logic";
import { MateFace } from "~/components/zerops/primitives";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import { VAULT_FIXTURE, VAULT_FIXTURE_NOW } from "~/components/zerops/vault/vaultFixture";
import {
  type VaultAsk as VaultAskModel,
  vaultAskState,
  vaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import { ZeropsNextStepStrip, ZeropsStartStrip } from "~/components/zerops/ZeropsNextStepBanner";
import { ZeropsReadOnlyConversationFooter } from "~/components/zerops/ZeropsReadOnlyConversationFooter";
import { TooltipProvider } from "~/components/ui/tooltip";
import { CREW_RUN_CARD_STATES, type CrewRunCardStateId } from "./crew-run-card.fixtures";
import { composerContextArchive } from "./composerTopHarness.fixtures";
import "../index.css";

const params = new URLSearchParams(location.search);
const ONLY = params.get("n");
const ONLY_ASK = params.get("ask");
const ONLY_STATE = params.get("state");
const ONLY_CREW = params.get("crew");
/** The run's card stands in no conversation here: started from the Crew tab. */
const NO_CARD = params.get("card") === "none";

const FACE = <MateFace size={24} state="needs" tint="sky" />;
const nothing = async () => undefined;

const VAULT_ASK: VaultAskModel = {
  key: "NEW_STRIPE_KEY",
  label: "Stripe secret key",
  scope: { kind: "shared" },
  sensitive: true,
  reason: "to take card payments",
  askedAt: new Date(VAULT_FIXTURE_NOW - 5 * 60_000).toISOString(),
};

const VAULT_STATE = vaultAskState(VAULT_FIXTURE, VAULT_ASK);

const QUESTION = {
  requestId: ApprovalRequestId.make("question-harness"),
  createdAt: "2026-10-12T09:00:00.000Z",
  questions: [
    {
      id: "environment",
      header: "Environment",
      question: "Which environment should I inspect first?",
      options: [
        { label: "Staging", description: "Where the new API runs since this morning" },
        { label: "Production", description: "Read-only: logs and the build version" },
      ],
      multiSelect: false,
    },
  ],
  dismissible: true,
};

const ASKS: ReadonlyArray<{ readonly name: string; readonly top: ReactNode }> = [
  {
    name: "approval",
    top: (
      <ComposerPendingApprovalPanel
        actions={
          <ComposerPendingApprovalActions
            isResponding={false}
            onRespondToApproval={nothing}
            requestId={ApprovalRequestId.make("approval-harness")}
          />
        }
        approval={{
          requestId: ApprovalRequestId.make("approval-harness"),
          requestKind: "command",
          createdAt: "2026-10-12T09:00:00.000Z",
          detail: "zcli service deploy apidev --workspace-state all",
        }}
        face={FACE}
        pendingCount={1}
        who="Wren"
      />
    ),
  },
  {
    name: "question",
    top: (
      <ComposerPendingUserInputPanel
        answers={{}}
        face={FACE}
        onAdvance={() => undefined}
        onDismiss={() => undefined}
        onToggleOption={() => undefined}
        pendingUserInputs={[QUESTION]}
        questionIndex={0}
        respondingRequestIds={[]}
        who="Wren"
      />
    ),
  },
  {
    name: "colleague",
    top: (
      <ComposerPendingUserInputReadOnlyPanel
        face={<MateFace size={24} state="needs" tint="rose" />}
        pendingUserInputs={[QUESTION]}
        waitingLabel="Waiting for Theo"
        who="Rosa"
      />
    ),
  },
  {
    name: "vault",
    top: (
      <VaultAsk
        ask={VAULT_ASK}
        askId="vault-harness"
        density="compact"
        face={FACE}
        mateName="Wren"
        onNotNow={() => undefined}
        onSave={async () => true}
        onShowInConversation={() => undefined}
        onUseGiven={() => undefined}
        vault={VAULT_STATE}
        view={vaultAskView({
          ask: VAULT_ASK,
          mateName: "Wren",
          record: { state: "open", answer: null },
          vault: VAULT_STATE,
          matesOwn: false,
          pending: null,
          refusal: null,
          nameOf: () => undefined,
          clock: () => "",
        })}
      />
    ),
  },
];

/** The conversation the harness's composer stands in. */
const CONVERSATION = "conversation-harness";

/** The crew's run in each state that waits on the reader, by the `?crew=` that shows it. */
const CREW_DOCKS: ReadonlyArray<{ readonly name: string; readonly from: CrewRunCardStateId }> = [
  { name: "review", from: "review" },
  { name: "question", from: "question" },
  { name: "failed", from: "failed" },
  { name: "plan", from: "plan" },
  { name: "limit", from: "limit" },
];

/** The run as it docks: its card in this conversation, or, started from the Crew tab, in none. */
function crewDockTop(from: CrewRunCardStateId, card: boolean): ReactNode {
  const {
    key: _key,
    proposal: _proposal,
    report: _report,
    draftClosed: _closed,
    crew,
    ...input
  } = CREW_RUN_CARD_STATES[from].input;
  const run = crew?.run ?? null;
  const placed: CrewSnapshot | null =
    crew === null || run === null
      ? crew
      : {
          ...crew,
          run: card
            ? { ...run, from: { conversationId: CONVERSATION } }
            : (({ ask: _ask, ...rest }) => rest)(run),
        };
  const shown = crewRunNow({ ...input, crew: placed });
  const dock = crewRunDock({
    card: shown,
    crew: placed,
    conversationId: CONVERSATION,
    cardOnScreen: false,
    watching: false,
    crewChat: false,
  });
  if (dock === null) return null;
  return (
    <CrewRunDockView
      dock={dock}
      onPress={() => undefined}
      onShowInConversation={dock.card === null ? undefined : () => undefined}
      press={shown?.press ?? null}
    />
  );
}

const CHANGES = [
  ["apidev", 1, "Rebuild the full API on the new schema, with the old routes kept for a week"],
  ["appdev", 1, "Build the campaign website with the signup form and the countdown"],
  ["appdev", 2, "Add a footer with the press links"],
  ["appdev", 3, "Tune the hero images for phones"],
  ["apidev", 2, "Rate-limit the signup route"],
] as const;

function stripOf(count: number): MateStandingStrip | undefined {
  return standingFixture({
    label: "Drafts",
    changes: CHANGES.slice(0, count).map(([repo, number, title]) => ({
      ...navigationStandingLiteral(number, title, standingLiterals.ready),
      repo,
    })),
  }).strip;
}

function Composer({
  footer,
  name,
  readOnly,
  state,
  top,
}: {
  readonly footer?: ReactNode;
  readonly name?: string;
  readonly readOnly?: ZeropsConversationReadOnly | undefined;
  readonly state: string;
  readonly top: ReactNode;
}) {
  return (
    <section className="flex w-full max-w-3xl flex-col gap-2" data-composer-top-harness={state}>
      {name === undefined ? null : (
        <span className="text-caption font-medium text-muted-foreground">{name}</span>
      )}
      <div
        className="w-full max-w-3xl overflow-hidden rounded-sheet border border-border bg-card"
        data-chat-composer-main-surface="true"
      >
        {readOnly === undefined ? (
          <div data-chat-composer-surface="true">
            {top}
            <div className="px-4 pt-3 pb-12 text-placeholder text-body">Ask anything...</div>
            {footer}
          </div>
        ) : (
          <ZeropsReadOnlyConversationFooter
            change={top}
            environmentId={EnvironmentId.make("environment-wren")}
            pendingApprovals={[]}
            pendingUserInputs={[]}
            readOnly={readOnly}
          />
        )}
      </div>
    </section>
  );
}

function Harness() {
  if (ONLY_STATE === "context-archive") {
    return (
      <TooltipProvider>
        <div
          className="flex min-h-screen flex-col items-center justify-end bg-background p-10 text-foreground"
          data-kit-state="composer-top/context-archive"
        >
          <Composer
            state="context-archive"
            top={null}
            footer={
              <div className="flex items-center justify-end gap-1 px-2.5 pb-2.5">
                <ComposerFooterPrimaryActions {...composerContextArchive} contextDefaultOpen />
              </div>
            }
          />
        </div>
      </TooltipProvider>
    );
  }
  const startLease = Object.entries(composerLeaseStarts).find(([key]) => key === ONLY_STATE)?.[1];
  const start =
    ONLY_STATE === "S-question"
      ? mateStartQuestion(composerStartQuestion.pendingAsk, true, composerStartQuestion.mate)
      : mateStartingFrom(
          startLease,
          false,
          () => composerStartBase,
          (iso) => iso.slice(11, 16),
        );
  if (start !== undefined) {
    return (
      <TooltipProvider>
        <div
          className="flex min-h-screen flex-col items-center bg-background p-10 text-foreground"
          data-kit-state={`composer-top/${ONLY_STATE}`}
        >
          <Composer
            name={start.kind === "question" ? "Start question" : "Starting point"}
            state={ONLY_STATE ?? ""}
            top={
              <ZeropsStartStrip
                choice={composerStartQuestion.choice}
                onAnswer={() => undefined}
                step={start}
                tint="sky"
              />
            }
          />
        </div>
      </TooltipProvider>
    );
  }
  const twoBranches = ONLY_STATE === "S-two-branches";
  const workingDrafts = ONLY_STATE === "S-two-working-drafts";
  const boxInView = ONLY_STATE === "S-theo-box-in-view";
  const scenario: Parameters<typeof standingFixture>[0] | undefined =
    twoBranches || workingDrafts
      ? {
          label: "Two branches",
          changes: workingDrafts
            ? mateWorkLiterals.workingDrafts
            : mateWorkLiterals.twoBranchChanges,
        }
      : ONLY_STATE === null
        ? undefined
        : composerStandingStates[boxInView ? "S-theo-after" : ONLY_STATE];
  if (scenario !== undefined) {
    const { mateName, ownerName, rows, strip } = standingFixture(scenario);
    // The reader is not its owner: they read along as the product's footer has them.
    const readOnly =
      scenario.viewerUserId === undefined
        ? undefined
        : (conversationReadOnly({
            mateName,
            owner: ownerName === undefined ? undefined : { isViewer: false, called: ownerName },
            readOnly: true,
            reason: undefined,
          }) ?? undefined);
    const shown = twoBranches
      ? mateStandingStrip(
          mateWorkStandingRows(
            mateWorkLiterals.twoBranchChanges,
            { mateName, person: () => undefined, clock: (at) => at.slice(11, 16) },
            mateWorkRows(mateWorkLiterals.twoBranches, mateWorkLiterals.twoBranchChanges, true),
          ),
          mateName,
        )
      : boxInView
        ? mateStandingStrip(rows, mateName, rows.slice(0, 1))
        : strip;
    return (
      <TooltipProvider>
        <div
          className="flex min-h-screen flex-col items-center bg-background p-10 text-foreground"
          data-kit-state={`composer-top/${ONLY_STATE}`}
        >
          {ONLY_STATE === "S-theo" || ONLY_STATE === "S-theo-after" || boxInView ? (
            <div className="mb-4 flex h-9 w-full max-w-3xl items-center text-body">
              <MateFace size={24} state="idle" tint="sky" />
              <span className="ms-2 font-medium">{mateName}</span>
              <HeaderReviewDoor groupId="app" review={mateHeaderReview(rows, mateName)} />
            </div>
          ) : null}
          <Composer
            name={scenario.label}
            readOnly={readOnly}
            state={ONLY_STATE ?? ""}
            top={fixtureStrip(shown)}
          />
        </div>
      </TooltipProvider>
    );
  }
  const one = ONLY !== null || ONLY_ASK !== null || ONLY_CREW !== null;
  const counts = ONLY !== null ? [Number(ONLY)] : one ? [] : [1, 2, 3, 5];
  const asks = ASKS.filter(({ name }) => (one ? name === ONLY_ASK : true));
  const crewDocks = CREW_DOCKS.filter(({ name }) => (one ? name === ONLY_CREW : true));
  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col items-center gap-10 bg-background p-10 text-foreground">
        {counts.map((count) => (
          <Composer
            key={count}
            name={count === 1 ? "One change" : `${String(count)} changes`}
            state={String(count)}
            top={fixtureStrip(stripOf(count))}
          />
        ))}
        {asks.map(({ name, top }) => (
          <Composer key={name} name={`Asks: ${name}`} state={name} top={top} />
        ))}
        {crewDocks.map(({ name, from }) => (
          <Composer
            key={name}
            name={`Crew: ${name}${NO_CARD ? ", no card here" : ""}`}
            state={`crew-${name}`}
            top={crewDockTop(from, !NO_CARD)}
          />
        ))}
      </div>
    </TooltipProvider>
  );
}

function fixtureStrip(strip: MateStandingStrip | undefined) {
  if (strip === undefined) return null;
  return (
    <ZeropsNextStepStrip
      onAskMate={nothing}
      onOpen={nothing}
      onDismiss={nothing}
      onNotNow={() => Promise.resolve(undefined)}
      onReviewAll={nothing}
      onStop={() => Promise.resolve()}
      strip={strip}
      tint="sky"
    />
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
