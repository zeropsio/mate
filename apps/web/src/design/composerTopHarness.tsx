/**
 * The composer's top in the composer's own frame: what the Mate's turn asks (an approval, a
 * question), the only asks that stand there.
 */
import { ApprovalRequestId } from "@t3tools/contracts";
import { type ReactNode, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { ComposerPendingApprovalPanel } from "~/components/chat/ComposerPendingApprovalPanel";
import {
  ComposerPendingUserInputPanel,
  ComposerPendingUserInputReadOnlyPanel,
} from "~/components/chat/ComposerPendingUserInputPanel";
import { MateFace } from "~/components/zerops/primitives";
import { TooltipProvider } from "~/components/ui/tooltip";
import "../index.css";

const params = new URLSearchParams(location.search);
const ONLY_ASK = params.get("ask");
/** The conversation's column this narrow (`&width=340`: a window with the Work panel open). */
const WIDTH = params.get("width");

const FACE = <MateFace size={24} state="needs" tint="sky" />;

const QUESTION = {
  requestId: ApprovalRequestId.make("question-harness"),
  turnId: null,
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

/** A question longer than a phone shows over its keyboard, with answers of two lines. */
const LONG_QUESTION = {
  ...QUESTION,
  requestId: ApprovalRequestId.make("question-long"),
  questions: [
    {
      id: "orders",
      header: "Old orders",
      question:
        "The new orders table needs a currency on every row, and 1,240 of the old orders have none. Most came from the Czech shop, so CZK is likely right for them, but 86 were paid by a foreign card and I cannot tell from the data what the customer saw at the checkout.\n\nIf I fill in CZK everywhere, the export adds up from today, yet those 86 may show a wrong amount to the customer who opens them. If I leave them empty, the export skips them until somebody fills them in by hand.\n\nWhat should I do with the old orders?",
      options: [
        {
          label: "CZK everywhere (Recommended)",
          description: "The export adds up at once; the 86 are listed for a check in the task",
        },
        {
          label: "CZK, and leave the 86 empty",
          description: "Nothing wrong is shown; the export skips them until they are filled in",
        },
        { label: "Leave all of them empty", description: "The export starts with new orders only" },
      ],
      multiSelect: false,
    },
  ],
};

/** A short question, then the long one: what an answer by keyboard goes on to. */
function TwoQuestions() {
  const [questionIndex, setQuestionIndex] = useState(0);
  return (
    <ComposerPendingUserInputPanel
      answers={{}}
      face={FACE}
      onAdvance={() => setQuestionIndex(1)}
      onDismiss={() => undefined}
      onToggleOption={() => undefined}
      pendingUserInputs={[
        { ...LONG_QUESTION, questions: [...QUESTION.questions, ...LONG_QUESTION.questions] },
      ]}
      questionIndex={questionIndex}
      respondingRequestIds={[]}
      who="Wren"
    />
  );
}

/** OpenCode's own answers to an ask, the second with what it reaches. */
const OPENCODE_OPTIONS = [
  { decision: "accept", label: "Allow once" },
  {
    decision: "acceptAlways",
    label: "Allow for workspace",
    warning: "Applies to matching requests in other OpenCode sessions in this workspace.",
  },
  { decision: "decline", label: "Deny" },
] as const;

const ASKS: ReadonlyArray<{ readonly name: string; readonly top: ReactNode }> = [
  {
    name: "approval",
    top: (
      <ComposerPendingApprovalPanel
        actions={
          <ComposerPendingApprovalActions
            isResponding={false}
            onRespondToApproval={async () => undefined}
            onStop={() => undefined}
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
      />
    ),
  },
  {
    name: "approval-warned",
    top: (
      <ComposerPendingApprovalPanel
        actions={
          <ComposerPendingApprovalActions
            isResponding={false}
            onRespondToApproval={async () => undefined}
            options={OPENCODE_OPTIONS}
            requestId={ApprovalRequestId.make("approval-warned")}
          />
        }
        approval={{
          requestId: ApprovalRequestId.make("approval-warned"),
          requestKind: "command",
          createdAt: "2026-10-12T09:00:00.000Z",
          detail: "zcli service deploy apidev --workspace-state all",
          options: OPENCODE_OPTIONS,
        }}
        face={FACE}
        pendingCount={1}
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
    name: "long-question",
    top: (
      <ComposerPendingUserInputPanel
        answers={{}}
        face={FACE}
        onAdvance={() => undefined}
        onDismiss={() => undefined}
        onToggleOption={() => undefined}
        pendingUserInputs={[LONG_QUESTION]}
        questionIndex={0}
        respondingRequestIds={[]}
        who="Wren"
      />
    ),
  },
  { name: "two-questions", top: <TwoQuestions /> },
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
];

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
  const asks = ASKS.filter(({ name }) => (ONLY_ASK === null ? true : name === ONLY_ASK));
  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col items-center gap-10 bg-background p-10 text-foreground">
        {asks.map(({ name, top }) => (
          <Composer key={name} name={`Asks: ${name}`} state={name} top={top} />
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
