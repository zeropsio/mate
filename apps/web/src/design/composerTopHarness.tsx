/**
 * The composer's top — what waits on the person, in one look — in the composer's own frame: a
 * The Mate's approval, question, vault value and the crew's current run
 * while it waits on the reader out of view (`?crew=`: review, question, leadAsks, failed, plan, limit), its
 * card in this conversation or, with `&card=none`, nowhere here.
 * The individual HQ states use `?state=` on `/design-composer-top.html`.
 */
import { mateStartingFrom, mateStartQuestion } from "@t3tools/client-runtime/zerops";
import {
  composerLeaseStarts,
  composerStartBase,
  composerStartQuestion,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { ApprovalRequestId, type CrewSnapshot } from "@t3tools/contracts";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { CrewRunDockView } from "~/components/ask/CrewRunDock";
import { crewRunNow } from "~/components/ask/crewRunCard.logic";
import { crewRunDock } from "~/components/ask/crewRunDock.logic";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { ComposerPendingApprovalPanel } from "~/components/chat/ComposerPendingApprovalPanel";
import {
  ComposerPendingUserInputPanel,
  ComposerPendingUserInputReadOnlyPanel,
} from "~/components/chat/ComposerPendingUserInputPanel";
import { MateFace } from "~/components/zerops/primitives";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import { VAULT_FIXTURE, VAULT_FIXTURE_NOW } from "~/components/zerops/vault/vaultFixture";
import {
  type VaultAsk as VaultAskModel,
  vaultAskState,
  vaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import { ZeropsStartStrip } from "~/components/zerops/ZeropsStartStrip";
import { TooltipProvider } from "~/components/ui/tooltip";
import { CREW_RUN_CARD_STATES, type CrewRunCardStateId } from "./crew-run-card.fixtures";
import "../index.css";

const params = new URLSearchParams(location.search);
const ONLY_ASK = params.get("ask");
const ONLY_STATE = params.get("state");
const ONLY_CREW = params.get("crew");
/** The conversation's column this narrow (`&width=340`: a window with the Work panel open). */
const WIDTH = params.get("width");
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
  { name: "leadAsks", from: "leadAsks" },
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

function Composer({
  name,
  state,
  top,
}: {
  readonly name: string;
  readonly state: string;
  readonly top: ReactNode;
}) {
  return (
    <section
      className="flex w-full max-w-3xl flex-col gap-2"
      data-composer-top-harness={state}
      style={WIDTH === null ? undefined : { maxWidth: `${WIDTH}px` }}
    >
      <span className="text-caption font-medium text-muted-foreground">{name}</span>
      <div
        className="w-full max-w-3xl overflow-hidden rounded-sheet border border-border bg-card"
        data-chat-composer-main-surface="true"
      >
        <div data-chat-composer-surface="true">
          {top}
          <div className="px-4 pt-3 pb-12 text-placeholder text-body">Ask anything...</div>
        </div>
      </div>
    </section>
  );
}

function Harness() {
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
  const one = ONLY_ASK !== null || ONLY_CREW !== null;
  const asks = ASKS.filter(({ name }) => (one ? name === ONLY_ASK : true));
  const crewDocks = CREW_DOCKS.filter(({ name }) => (one ? name === ONLY_CREW : true));
  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col items-center gap-10 bg-background p-10 text-foreground">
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

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
