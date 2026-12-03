import { composerStandingStates } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { standingFixture } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { ApprovalRequestId } from "@t3tools/contracts";
import type { ComposerTopPlace } from "@t3tools/client-runtime/zerops/composer/pending";
import type { ReactNode } from "react";

import type { AskState } from "~/components/ask/ask.logic";
import { CrewRunDockView } from "~/components/ask/CrewRunDock";
import { ComposerFooterPrimaryActions } from "~/components/chat/ComposerFooterPrimaryActions";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { ComposerPendingApprovalPanel } from "~/components/chat/ComposerPendingApprovalPanel";
import { ComposerTopStack } from "~/components/chat/ComposerTopStack";
import { TooltipProvider } from "~/components/ui/tooltip";
import { BoardAskCardView } from "~/components/zerops/board/BoardAskCard";
import {
  BoardProposalsDialog,
  BoardProposalsRow,
  type OpenBoardProposal,
} from "~/components/zerops/board/BoardProposalsDock";
import { TaskLeadMark } from "~/components/zerops/board/TaskLine";
import type { TaskLife } from "~/components/zerops/board/taskLife.logic";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { ZeropsNextStepStrip } from "~/components/zerops/ZeropsNextStepBanner";

import { composerContextArchive } from "./composerTopHarness.fixtures";

const nothing = () => undefined;
const nothingAsync = async () => undefined;

export const contextArchiveDock = {
  children: (
    <TooltipProvider>
      <div className="px-4 pt-3 pb-12 text-placeholder text-body">Ask anything...</div>
      <div className="flex items-center justify-end gap-1 px-2.5 pb-2.5">
        <ComposerFooterPrimaryActions {...composerContextArchive} contextDefaultOpen />
      </div>
    </TooltipProvider>
  ),
};

/** Wren, the Mate of a made-up plant shop, proposed two tasks for its Board. */
const FACE = <MateFace size={24} state="needs" tint="sky" />;
const CATALOGUE = "Add the component catalogue";
const SORTING = "Sort the shop by price";
const PROPOSALS: ReadonlyArray<OpenBoardProposal> = [
  { requestId: "board-catalogue", title: CATALOGUE, tasks: 1 },
  { requestId: "board-sorting", title: SORTING, tasks: 1 },
];
const BRIEFS: Readonly<Record<string, string>> = {
  [CATALOGUE]:
    "One page that lists every component of the shop's kit with its forms and states, so a change to a button is seen everywhere it stands.",
  [SORTING]:
    "Let a shopper sort any category by price, low to high and back, and keep the choice while they page through it.",
};

/** One change of Wren's waits for review: "1 draft waits for you". */
const ONE_DRAFT = standingFixture(composerStandingStates["S-first"]!).strip;
/** Two of Wren's changes wait: the strip with a line each. */
const TWO_DRAFTS = standingFixture(composerStandingStates["S-theo-after"]!);

function changesStrip(inView: boolean, two = false): ReactNode {
  const strip = two ? TWO_DRAFTS.strip : ONE_DRAFT;
  if (strip === undefined) return null;
  return (
    <ZeropsNextStepStrip
      inView={inView ? (row) => row === (two ? TWO_DRAFTS.rows[1] : row) : undefined}
      onAskMate={nothingAsync}
      onDismiss={nothing}
      onNotNow={async () => undefined}
      onOpen={nothing}
      onReviewAll={nothing}
      onStop={async () => undefined}
      strip={strip}
      tint="sky"
    />
  );
}

const proposalsRow = (proposals: ReadonlyArray<OpenBoardProposal>) => (
  <BoardProposalsRow face={FACE} onOpen={nothing} proposals={proposals} />
);

const crewRow = (
  <CrewRunDockView
    dock={{
      askId: "crew-run:card-a",
      words: "2 to review",
      waited: "52 m",
      face: { handle: "nell", name: "Nell", tint: "violet", state: "idle", words: "Nell builds" },
      card: "card-a",
    }}
    onPress={nothing}
    onShowInConversation={nothing}
    press={{
      kind: "tab",
      label: "Review 2",
      does: "Opens the crew's finished pieces",
      variant: "primary",
      disabled: false,
    }}
  />
);

const approvalRow = (
  <ComposerPendingApprovalPanel
    actions={
      <ComposerPendingApprovalActions
        isResponding={false}
        onRespondToApproval={nothingAsync}
        requestId={ApprovalRequestId.make("approval-stack")}
      />
    }
    approval={{
      requestId: ApprovalRequestId.make("approval-stack"),
      requestKind: "command",
      createdAt: "2026-12-03T09:00:00.000Z",
      detail: "zcli service deploy appstage --workspace-state all",
    }}
    face={FACE}
    pendingCount={1}
    who="Wren"
  />
);

interface Row {
  readonly key: string;
  readonly place: ComposerTopPlace;
  readonly inView?: boolean;
  readonly node: ReactNode;
}

/** The composer as the conversation's dock draws it, its top a stack of these rows. */
function composer(rows: ReadonlyArray<Row>, dialog?: ReactNode) {
  return {
    children: (
      <TooltipProvider>
        <ComposerTopStack rows={rows.map((row) => ({ inView: false, ...row }))} />
        <div className="px-4 pt-3 pb-12 text-placeholder text-body">Ask anything...</div>
        {dialog}
      </TooltipProvider>
    ),
  };
}

/** A proposal's line: not on the Board yet, then on it at its first stop once put. */
const lifeOf = (put: boolean): TaskLife => ({
  stops: ["board", "taken", "draft", "merged", "live"],
  at: put ? 0 : -1,
  ended: false,
  words: put ? "On the Board" : "Not on the Board yet",
  tone: "neutral",
  pulse: false,
  yours: false,
  fact: null,
  crew: null,
});

/** A proposal's card in the dialog, as it stands. */
function card(title: string, state: AskState) {
  return (
    <BoardAskCardView
      brief={BRIEFS[title] ?? ""}
      editable={state.kind === "waiting" || state.kind === "working"}
      key={title}
      life={lifeOf(state.kind === "done")}
      mark={
        <TaskLeadMark
          board="mark"
          face={undefined}
          holderWords={null}
          row={null}
          size={20}
          state="idle"
        />
      }
      onBoard={null}
      onBrief={nothing}
      onNotNow={nothing}
      onPut={nothing}
      onTitle={nothing}
      press={null}
      putBy={{ kind: "mate", face: { name: "Wren", tint: "sky", shape: undefined } }}
      question={null}
      ready
      requestId={`board-${title}`}
      state={state}
      title={title}
    />
  );
}

const WAITING: AskState = { kind: "waiting" };
const PUTTING: AskState = { kind: "working", words: "Putting on board…", pressed: "main" };
const PUT: AskState = { kind: "done", words: "On the board · Mara, 15:02", told: null };

const dialog = (cards: ReactNode) => (
  <BoardProposalsDialog cards={cards} onOpenChange={nothing} open />
);

export const stackTwoProposals = composer([
  { key: "board", place: "proposals", node: proposalsRow(PROPOSALS) },
  { key: "changes", place: "changes", node: changesStrip(false) },
]);

export const stackInView = composer([
  { key: "board", place: "proposals", inView: true, node: proposalsRow(PROPOSALS) },
  { key: "changes", place: "changes", node: changesStrip(true, true) },
]);

export const stackEverything = composer([
  { key: "turn", place: "turn", node: approvalRow },
  { key: "crew", place: "crew", node: crewRow },
  { key: "board", place: "proposals", node: proposalsRow(PROPOSALS) },
  { key: "changes", place: "changes", node: changesStrip(false, true) },
]);

export const proposalsOpen = composer(
  [
    { key: "board", place: "proposals", node: proposalsRow(PROPOSALS) },
    { key: "changes", place: "changes", node: changesStrip(false) },
  ],
  dialog([card(CATALOGUE, WAITING), card(SORTING, WAITING)]),
);

export const proposalsPutting = composer(
  [
    { key: "board", place: "proposals", node: proposalsRow(PROPOSALS) },
    { key: "changes", place: "changes", node: changesStrip(false) },
  ],
  dialog([card(CATALOGUE, PUTTING), card(SORTING, WAITING)]),
);

export const proposalsPut = composer(
  [
    { key: "board", place: "proposals", node: proposalsRow(PROPOSALS.slice(1)) },
    { key: "changes", place: "changes", node: changesStrip(false) },
  ],
  dialog([card(CATALOGUE, PUT), card(SORTING, WAITING)]),
);

/** The Mate proposes while a Draft waits: the proposals' row opens its room above the strip. */
export const stackArrives = {
  kind: "arrival" as const,
  initial: composer([{ key: "changes", place: "changes", node: changesStrip(false) }]),
  props: composer([
    { key: "board", place: "proposals", node: proposalsRow(PROPOSALS) },
    { key: "changes", place: "changes", node: changesStrip(false) },
  ]),
};
