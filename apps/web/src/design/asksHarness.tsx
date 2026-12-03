/**
 * Mate Asks: every verb on the board ("Mate Asks", 2026-11-04) in every state, built from the ask
 * kit — approve on production, provide (the vault ask itself, and one for the Mate's own vault,
 * which only the Mate reads), connect as steps with the paste
 * fallback, reveal, an organization's proposal with "Only Juno", a crew to set up, and a schedule for
 * the project's automated Mates — in the conversation's
 * column at the owner's size (1786 wide, the left menu at 435, `?menu=` for another). `Full` draws
 * each as the conversation does; `Compact` as above the composer while the Mate is stopped on it.
 * `?theme=dark`, `?density=compact`, `?schedule=` for the schedule card's state, `?crewRun=` for
 * the crew run card's, from its proposal to how its run ended (`CREW_RUN_CARD_STATES`), and
 * `?crew=run` / `?crew=runReview` for the "New crew" card once its first run stands.
 *
 * Served by the dev server at `/design-asks.html`. Fixtures only: nothing here ships, and no
 * route imports this module.
 */
import { deriveZeropsThreadModel, operationLineWords } from "@t3tools/client-runtime/zerops/model";
import type { MateOpenDraft } from "@t3tools/client-runtime/zerops/projectFlow";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import {
  type CrewRun as CrewRunRecord,
  type OrchestrationThreadActivity,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderModel,
  TurnId,
} from "@t3tools/contracts";
import { type ReactNode, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  type AskState,
  type AskWhere,
  askWhomWords,
  authorityWords,
  isProduction,
} from "~/components/ask/ask.logic";
import {
  AskCard,
  type AskDensity,
  AskFacts,
  AskFooter,
  type AskFooterProps,
  AskSteps,
} from "~/components/ask/AskCard";
import { AskRevealed } from "~/components/ask/AskSecret";
import { CrewAskCardView, type CrewAskStarted } from "~/components/ask/CrewAsk";
import type { CrewCardRow } from "~/components/ask/crewCard.logic";
import { crewRunCardLine } from "~/components/ask/CrewRunAsk";
import { crewRunDraftOf } from "~/components/ask/crewRunAsk.logic";
import { type CrewRunCardActions, CrewRunCardView } from "~/components/ask/CrewRunCard";
import { type CrewRunCardInput, crewRunCard } from "~/components/ask/crewRunCard.logic";
import {
  type CrewAskAvailability,
  type CrewAskStanding,
  crewDraftLine,
  parseCrewAsk,
} from "~/components/ask/crewAsk.logic";
import { ScheduleAskCardView, type SchedulePress } from "~/components/ask/ScheduleAsk";
import { StartAsk } from "~/components/ask/StartAsk";
import { startAskRows } from "~/components/ask/startAsk.logic";
import { parseScheduleAsk, scheduleAskRequest } from "~/components/ask/scheduleAsk.logic";
import { SourceDialog } from "~/components/zerops/projectAutomation/ProjectAutomation";
import { AppSchedulesView } from "~/components/zerops/projectAutomation/sourceForms";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { MateFace } from "~/components/zerops/primitives";
import {
  GithubConnectPickerView,
  GithubConnectReading,
} from "~/components/zerops/github/GithubConnectPicker";
import { MirrorAskCard } from "~/components/zerops/mirror/MirrorAskCard";
import { mirrorAskState } from "~/components/zerops/mirror/mirrorAsk.logic";
import { OriginAskCard } from "~/components/zerops/origin/OriginAskCard";
import { originAskState } from "~/components/zerops/origin/originAsk.logic";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import {
  VAULT_FIXTURE,
  VAULT_FIXTURE_NOW,
  VAULT_MATE_FIXTURE,
} from "~/components/zerops/vault/vaultFixture";
import {
  type VaultAsk as VaultAskModel,
  type VaultAskSource,
  vaultAskIsMates,
  vaultAskOf,
  vaultAskState,
  vaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import type { GitMirrorApps } from "~/zerops/useGitMirrorApps";
import "../index.css";
import { harnessFramed } from "./harnessPage";
import {
  CREW_RUN_CARD_STATES,
  type CrewRunCardStateId,
  NEW_CREW_RUN_STATES,
} from "./crew-run-card.fixtures";
import { startAskFixtures } from "./startAsk.fixtures";

const params = new URLSearchParams(location.search);
const MENU = Number(params.get("menu") ?? 435);
const MATE = "Juno";
const FACE = <MateFace size={24} state="needs" tint="sky" />;

/** A row of state chips over a specimen. */
function States<S extends string>(props: {
  readonly label: string;
  readonly states: ReadonlyArray<readonly [S, string]>;
  readonly value: S;
  readonly onChange: (state: S) => void;
}) {
  return (
    <ToggleGroup
      aria-label={props.label}
      onValueChange={(next) => {
        const picked = props.states.find(([state]) => state === next[0]);
        if (picked !== undefined) props.onChange(picked[0]);
      }}
      value={[props.value]}
    >
      {props.states.map(([state, words]) => (
        <ToggleGroupItem key={state} value={state}>
          {words}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** One specimen: its name, its state chips, and the card as the chosen density draws it. */
function Specimen(props: {
  readonly name: string;
  readonly chips: ReactNode;
  readonly density: AskDensity;
  readonly children: ReactNode;
}) {
  return (
    <section
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
      data-harness-specimen={props.name}
    >
      <h2 className="font-medium text-body text-muted-foreground">{props.name}</h2>
      {/* A specimen with many states scrolls its chips, never widens its card past the column. */}
      <div className="min-w-0 overflow-x-auto">{props.chips}</div>
      {props.density === "compact" ? (
        // The composer's own frame, the ask at its top.
        <div className="w-full overflow-hidden rounded-sheet border border-border bg-card">
          {props.children}
          <div className="px-4 pt-3 pb-10 text-placeholder text-body">Ask anything...</div>
        </div>
      ) : (
        props.children
      )}
    </section>
  );
}

/** A kit card for a specimen: one footer per state, the presses doing nothing. */
function Card(props: {
  readonly id: string;
  readonly density: AskDensity;
  readonly where: AskWhere;
  readonly title: string;
  readonly why: string;
  readonly state: AskState;
  readonly footer: Omit<AskFooterProps, "state" | "density">;
  readonly note?: string;
  readonly children?: ReactNode;
}) {
  return (
    <AskCard
      askId={props.id}
      density={props.density}
      face={FACE}
      footer={
        <AskFooter
          density={props.density}
          destructive={isProduction(props.where)}
          state={props.state}
          {...props.footer}
        />
      }
      kind={props.id}
      note={props.note}
      onShowInConversation={props.density === "compact" ? () => undefined : undefined}
      state={props.state.kind}
      title={props.title}
      where={props.where}
      why={{ who: MATE, words: props.why }}
    >
      {props.children}
    </AskCard>
  );
}

const quiet = (
  density: AskDensity,
  words: string,
  variant: "secondary" | "ghost" = "secondary",
) => (
  <Button size={density === "compact" ? "sm" : "md"} variant={variant}>
    {words}
  </Button>
);

const NOTHING = () => undefined;

// ── approve, on production ───────────────────────────────────────────────────────────────────

const APPROVE_STATES = [
  ["waiting", "Waiting on you"],
  ["working", "Working"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["failed", "Failed"],
  ["othersToAnswer", "Someone else's to answer"],
  ["replaced", "Replaced"],
] as const;
type ApproveState = (typeof APPROVE_STATES)[number][0];
const PRODUCTION_RULE = "Only people with production access can set this.";
const CAN_SET = ["Petr", "Jana"];

const APPROVE: Readonly<Record<ApproveState, AskState>> = {
  waiting: { kind: "waiting" },
  working: { kind: "working", words: "Setting on production…", pressed: "main" },
  done: { kind: "done", words: "Set on production by Ada · api restarted at 15:02", told: null },
  notNow: { kind: "notNow", words: "Not now · Ada, 15:04" },
  failed: {
    kind: "failed",
    words: "Zerops refused: api is mid-deploy. Try again when it finishes.",
  },
  othersToAnswer: { kind: "othersToAnswer", words: authorityWords(PRODUCTION_RULE, CAN_SET) },
  replaced: { kind: "replaced", words: `${MATE} asked again below with a different value.` },
};

function Approve({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ApproveState>("waiting");
  const askWhom = askWhomWords(CAN_SET);
  return (
    <Specimen
      chips={<States label="Approve" onChange={setState} states={APPROVE_STATES} value={state} />}
      density={density}
      name="Approve, on production"
    >
      <Card
        density={density}
        footer={{
          main: { label: "Set on production", onPress: NOTHING },
          onNotNow: NOTHING,
          action:
            state === "failed"
              ? quiet(density, "Try again")
              : state === "othersToAnswer" && askWhom !== null
                ? quiet(density, askWhom)
                : undefined,
        }}
        id="approve"
        state={APPROVE[state]}
        title="Set PAYMENT_MODE on production"
        where={{ scope: "production", detail: "api" }}
        why="Stripe live keys are in place, so checkout can leave test mode."
      >
        {density === "full" ? (
          <AskFacts
            rows={[
              { label: "PAYMENT_MODE", was: "test", value: "live" },
              { label: "restarts", value: "api (2 containers)" },
            ]}
          />
        ) : undefined}
      </Card>
    </Specimen>
  );
}

// ── provide: the vault ask itself ────────────────────────────────────────────────────────────

const PROVIDE_STATES = [
  ["waiting", "Waiting on you"],
  ["working", "Working"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["failed", "Failed"],
  ["given", "Given in the Vault"],
  ["reserved", "A name the Mate keeps"],
] as const;
type ProvideState = (typeof PROVIDE_STATES)[number][0];

const asked = (over: Partial<VaultAskModel> = {}): VaultAskModel => ({
  key: "STRIPE_TEST_KEY",
  label: "Stripe secret key (starts with sk_test_)",
  scope: { kind: "shared" },
  sensitive: true,
  reason: "The checkout test needs Stripe's test secret key.",
  askedAt: new Date(VAULT_FIXTURE_NOW - 5 * 60_000).toISOString(),
  ...over,
});
const ADA = { by: { kind: "person", subject: "user-ada" }, at: VAULT_FIXTURE_NOW } as const;

function provideSource(state: ProvideState): VaultAskSource {
  const ask =
    state === "given" || state === "done"
      ? asked({ key: "STRIPE_SECRET_KEY" })
      : state === "reserved"
        ? asked({ key: "MATE_PROBE_TOKEN", label: "Probe token" })
        : asked();
  return {
    ask,
    mateName: MATE,
    record:
      state === "done"
        ? { state: "saved", answer: ADA }
        : state === "notNow"
          ? { state: "declined", answer: ADA }
          : { state: "open", answer: null },
    vault: vaultAskState(VAULT_FIXTURE, ask),
    matesOwn: false,
    pending: state === "working" ? "save" : null,
    refusal: state === "failed" ? "Zerops refused it: the key exists already." : null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
  };
}

function Provide({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ProvideState>("waiting");
  const source = provideSource(state);
  return (
    <Specimen
      chips={<States label="Provide" onChange={setState} states={PROVIDE_STATES} value={state} />}
      density={density}
      name="Provide: the vault ask"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide"
        density={density}
        face={FACE}
        key={state}
        mateName={MATE}
        onNotNow={NOTHING}
        onSave={async () => true}
        onShowInConversation={density === "compact" ? NOTHING : undefined}
        onUseGiven={NOTHING}
        vault={source.vault}
        view={vaultAskView(source)}
      />
    </Specimen>
  );
}

// ── provide for the Mate's own vault: a value only the Mate reads ────────────────────────────

const OWN_STATES = [
  ["asking", "The call still runs"],
  ["waiting", "Waiting on you"],
  ["working", "Working"],
  ["done", "Done"],
  ["given", "Given in the Vault"],
] as const;
type OwnState = (typeof OWN_STATES)[number][0];

/** The Mate whose own vault it is, as the Vault's harness names it. */
const OWN_MATE = "Fen";

/**
 * zcp's call for the Mate's own vault as the conversation reads it, through the real builder: its
 * input says `mate: true` and names no service; only zcp's answer names the container.
 */
function ownCall(state: OwnState): ZeropsOperation {
  const answered = state !== "asking";
  const key = state === "given" ? "TEST_ACCOUNTS" : "TEST_SIGN_IN";
  const words = {
    key,
    label: "Test account sign-in",
    why: "To check the pages behind Google sign-in. Use an account made for testing, with access to nothing that matters.",
  };
  const model = deriveZeropsThreadModel({
    activities: [
      {
        id: "own-ask",
        tone: "tool",
        kind: answered ? "tool.completed" : "tool.updated",
        summary: "Tool call",
        turnId: "turn-own",
        createdAt: new Date(
          VAULT_FIXTURE_NOW - (state === "given" ? 3 * 86_400_000 : 5 * 60_000),
        ).toISOString(),
        payload: {
          toolCallId: "call-own",
          status: answered ? "completed" : "inProgress",
          data: {
            toolName: "zerops_env",
            input: { action: "request", mate: true, ...words },
            ...(answered
              ? {
                  zerops: {
                    toolName: "zerops_env",
                    resultText: JSON.stringify({
                      requested: {
                        ...words,
                        scope: "service",
                        serviceHostname: "zcp",
                        sensitive: true,
                      },
                    }),
                  },
                }
              : {}),
          },
        },
      },
    ] as unknown as ReadonlyArray<OrchestrationThreadActivity>,
    runningTurnId: answered ? null : TurnId.make("turn-own"),
  });
  const entry = model.entries[0];
  if (entry?.kind !== "operation") throw new Error("The call reads as no operation");
  return entry.operation;
}

function ownSource(state: OwnState, ask: VaultAskModel): VaultAskSource {
  return {
    ask,
    mateName: OWN_MATE,
    record: state === "done" ? { state: "saved", answer: ADA } : { state: "open", answer: null },
    vault: vaultAskState(VAULT_MATE_FIXTURE, ask),
    matesOwn: vaultAskIsMates(VAULT_MATE_FIXTURE, ask),
    pending: state === "working" ? "save" : null,
    refusal: null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
  };
}

function ProvideOwn({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<OwnState>("waiting");
  const operation = ownCall(state);
  // The conversation's own reading: the row holds a card only where the call reads as an ask.
  const ask = vaultAskOf(operation);
  const source = ask === null ? null : ownSource(state, ask);
  return (
    <Specimen
      chips={
        <States
          label="Provide for the Mate's own vault"
          onChange={setState}
          states={OWN_STATES}
          value={state}
        />
      }
      density={density}
      name="Provide for the Mate's own vault: only the Mate reads it"
    >
      {density === "compact" ? null : (
        <p className="text-body text-muted-foreground" data-harness-run-line>
          {operationLineWords(operation)}
        </p>
      )}
      {source === null ? (
        state === "asking" ? null : (
          <p className="text-body text-status-failed-text" role="alert">
            The call reads as no ask: the conversation would hold no card.
          </p>
        )
      ) : (
        <VaultAsk
          ask={source.ask}
          askId="provide-own"
          density={density}
          face={FACE}
          key={state}
          mateName={OWN_MATE}
          onNotNow={NOTHING}
          onSave={async () => true}
          onShowInConversation={density === "compact" ? NOTHING : undefined}
          onUseGiven={NOTHING}
          vault={source.vault}
          view={vaultAskView(source)}
        />
      )}
    </Specimen>
  );
}

// ── provide for production: a secret the release reads ───────────────────────────────────────

const ELSEWHERE_STATES = [
  ["waiting", "Waiting on you"],
  ["saving", "Saving"],
  ["restarting", "Restarting"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["failed", "Restart failed"],
  ["readOnly", "Not yours to give"],
] as const;
type ElsewhereState = (typeof ELSEWHERE_STATES)[number][0];

const PRODUCTION_ASK = asked({
  key: "AUTH_SECRET",
  label: "Auth secret",
  reason: "v0.1.1 signs sessions with it, and production has none, so every page returns 500.",
  environment: { kind: "production", projectId: "proj-production", name: "Production" },
  restart: [{ serviceId: "svc-app", hostname: "app" }],
});

const SAVED_IN_PRODUCTION: VaultAskSource["vault"] = {
  kind: "filled",
  held: {
    id: "env-auth-secret",
    key: "AUTH_SECRET",
    sensitive: true,
    value: null,
    createdAt: new Date(VAULT_FIXTURE_NOW - 60_000).toISOString(),
    changedAt: new Date(VAULT_FIXTURE_NOW - 60_000).toISOString(),
    madeByZerops: false,
    readers: [],
  },
};

const GENERATED_ASK = asked({
  ...PRODUCTION_ASK,
  generate: "<@generateRandomString(<32>)>",
});
const GENERATED_ALONE = asked({ ...GENERATED_ASK, restart: [] });

function elsewhereSource(
  state: ElsewhereState,
  ask: VaultAskModel = PRODUCTION_ASK,
): VaultAskSource {
  return {
    ask,
    mateName: MATE,
    record:
      state === "done"
        ? { state: "saved", answer: ADA }
        : state === "notNow"
          ? { state: "declined", answer: ADA }
          : { state: "open", answer: null },
    // The restart that failed came after the save: the value is in Production already.
    vault: state === "failed" ? SAVED_IN_PRODUCTION : vaultAskState(VAULT_FIXTURE, ask),
    matesOwn: false,
    pending: state === "saving" ? "save" : state === "restarting" ? "restart" : null,
    refusal:
      state === "failed"
        ? "It's saved in Production, but app didn't restart: the service is busy with another process."
        : null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
    readOnly: state === "readOnly" ? "Only someone who can change Production can add it." : null,
  };
}

function ProvideElsewhere({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ElsewhereState>("waiting");
  const source = elsewhereSource(state);
  return (
    <Specimen
      chips={
        <States
          label="Provide for production"
          onChange={setState}
          states={ELSEWHERE_STATES}
          value={state}
        />
      }
      density={density}
      name="Provide for production: a secret the release reads"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide-production"
        density={density}
        face={FACE}
        key={state}
        mateName={MATE}
        onFinishUnrestarted={state === "failed" ? NOTHING : undefined}
        onNotNow={NOTHING}
        onSave={async () => true}
        onShowInConversation={density === "compact" ? NOTHING : undefined}
        onUseGiven={NOTHING}
        vault={source.vault}
        view={vaultAskView(source)}
      />
    </Specimen>
  );
}

const GENERATED_STATES = [
  ["waiting", "Waiting on you"],
  ["alone", "Nothing restarts"],
  ["saving", "Saving"],
  ["done", "Done"],
] as const;
type GeneratedState = (typeof GENERATED_STATES)[number][0];

function ProvideGenerated({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<GeneratedState>("waiting");
  const source = elsewhereSource(
    state === "alone" ? "waiting" : state,
    state === "alone" ? GENERATED_ALONE : GENERATED_ASK,
  );
  return (
    <Specimen
      chips={
        <States
          label="Provide a random secret"
          onChange={setState}
          states={GENERATED_STATES}
          value={state}
        />
      }
      density={density}
      name="Provide for production: a random secret, made at the press"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide-generated"
        density={density}
        face={FACE}
        key={state}
        mateName={MATE}
        onNotNow={NOTHING}
        onSave={async () => true}
        onShowInConversation={density === "compact" ? NOTHING : undefined}
        onUseGiven={NOTHING}
        vault={source.vault}
        view={vaultAskView(source)}
      />
    </Specimen>
  );
}

// ── connect, as steps ────────────────────────────────────────────────────────────────────────

const CONNECT_STATES = [
  ["waiting", "Waiting on you"],
  ["signing", "Signing in"],
  ["paste", "Paste fallback"],
  ["done", "Connected"],
  ["failed", "Failed"],
] as const;
type ConnectState = (typeof CONNECT_STATES)[number][0];

const CONNECT: Readonly<Record<ConnectState, AskState>> = {
  waiting: { kind: "waiting" },
  signing: { kind: "working", words: "Finish signing in on the Linear tab.", pressed: null },
  paste: { kind: "waiting" },
  done: {
    kind: "done",
    words: "Connected · 23 tools · for Claude and Codex",
    told: `${MATE} hears: Linear is connected for Claude and Codex`,
  },
  failed: {
    kind: "failed",
    words: "Linear didn't sign in: that address belongs to an older sign-in.",
  },
};

function Connect({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ConnectState>("waiting");
  const added = state !== "waiting";
  return (
    <Specimen
      chips={<States label="Connect" onChange={setState} states={CONNECT_STATES} value={state} />}
      density={density}
      name="Connect, as steps"
    >
      <Card
        density={density}
        footer={
          state === "paste"
            ? {
                main: { label: "Finish", onPress: NOTHING },
                also: quiet(density, "Start again", "ghost"),
              }
            : {
                main: { label: "Add and sign in", onPress: NOTHING },
                onNotNow: NOTHING,
                action:
                  state === "signing"
                    ? quiet(density, "Open it again")
                    : state === "failed"
                      ? quiet(density, "Sign in again")
                      : undefined,
              }
        }
        id="connect"
        state={CONNECT[state]}
        title={`Set up Linear for ${MATE}`}
        where={{ scope: "mate", detail: null }}
        why="So I can read the issues on the Checkout board and update them as I fix them."
      >
        <AskSteps
          steps={[
            {
              id: "add",
              label: "Add Linear",
              detail: "mcp.linear.app/mcp",
              state: added ? "done" : "now",
              end: added ? "Added" : undefined,
            },
            {
              id: "sign-in",
              label: "Sign in to Linear",
              detail: `as you; ${MATE} uses your access`,
              state: state === "done" ? "done" : added ? "now" : "next",
              end: state === "done" ? "Signed in as Ada" : undefined,
            },
          ]}
        />
        {state === "paste" ? (
          <label className="grid gap-1.5 text-caption text-muted-foreground">
            Linear sent you to a page that didn't load. Paste its address here.
            <Input defaultValue="http://localhost:53365/callback?code=…" size="sm" />
          </label>
        ) : null}
      </Card>
    </Specimen>
  );
}

// ── reveal ───────────────────────────────────────────────────────────────────────────────────

const REVEAL_STATES = [
  ["waiting", "Waiting on you"],
  ["confirm", "Confirm on device"],
  ["revealed", "Revealed"],
  ["hidden", "Hidden again"],
  ["othersToAnswer", "Someone else's to answer"],
] as const;
type RevealState = (typeof REVEAL_STATES)[number][0];
const CAN_REVEAL = ["Petr"];
/** An example value, never a real one. */
const REVEALED = ["Hk7q", "2mVz", "example", "only"].join("-");

const REVEAL: Readonly<Record<RevealState, AskState>> = {
  waiting: { kind: "waiting" },
  confirm: { kind: "working", words: "Confirm on your signed-in device to reveal.", pressed: null },
  revealed: { kind: "done", words: "Only on your screen · recorded at HQ", told: null },
  hidden: { kind: "done", words: "Revealed to Ada at 15:32 · hidden again", told: null },
  othersToAnswer: {
    kind: "othersToAnswer",
    words: authorityWords("Only people with production access can reveal this.", CAN_REVEAL),
  },
};

function Reveal({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<RevealState>("waiting");
  const askWhom = askWhomWords(CAN_REVEAL);
  return (
    <Specimen
      chips={<States label="Reveal" onChange={setState} states={REVEAL_STATES} value={state} />}
      density={density}
      name="Reveal"
    >
      <Card
        note="Only on your screen"
        density={density}
        footer={{
          main: { label: "Reveal production value", onPress: () => setState("confirm") },
          onNotNow: NOTHING,
          action:
            state === "revealed"
              ? quiet(density, "Hide", "ghost")
              : state === "hidden"
                ? quiet(density, "Reveal again")
                : state === "othersToAnswer" && askWhom !== null
                  ? quiet(density, askWhom)
                  : undefined,
        }}
        id="reveal"
        state={REVEAL[state]}
        title="Show DATABASE_PASSWORD from production"
        where={{ scope: "production", detail: "db" }}
        why="You asked for it to connect from your laptop. I can't see it; only you can."
      >
        {state === "revealed" ? (
          <AskRevealed onHide={() => setState("hidden")} value={REVEALED} />
        ) : undefined}
      </Card>
    </Specimen>
  );
}

// ── choose: where the code is kept (the origin ask itself) ──────────────────────────────────

const CHOOSE_STATES = [
  ["open", "Waiting on you"],
  ["pending", "Working"],
  ["copying", "Bringing the code in"],
  ["connected", "Kept on GitHub"],
  ["declined", "Kept in Mate"],
  ["closed", "Replaced"],
] as const;
type ChooseState = (typeof CHOOSE_STATES)[number][0];
const ORIGIN = {
  url: "https://github.com/acme/shop",
  repo: "appdev",
  reason: "So my changes open on GitHub where your team reviews them.",
};

function Choose({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ChooseState>("open");
  if (density === "compact") return null;
  return (
    <Specimen
      chips={<States label="Choose" onChange={setState} states={CHOOSE_STATES} value={state} />}
      density={density}
      name="Choose: where the code is kept"
    >
      <OriginAskCard
        ask={ORIGIN}
        github={{
          apps: MIRROR_APPS,
          viewerId: "u-ada",
          organization: "Acme",
          repos: [],
          rules: undefined,
          mountable: true,
          refusal: undefined,
          onMount: async () => null,
          onCheckAgain: NOTHING,
          onOpenAutomation: NOTHING,
          admin: false,
          onInstall: NOTHING,
          onMake: NOTHING,
        }}
        mateName={MATE}
        onAnswer={async () => null}
        state={originAskState({
          state: state === "pending" || state === "copying" ? "open" : state,
          pending: state === "pending" ? "declined" : null,
          connected: state === "copying",
          copied: false,
          mateName: MATE,
          by: state === "connected" || state === "declined" ? "Ada" : null,
          at: state === "connected" || state === "declined" ? "15:44" : null,
        })}
      />
    </Specimen>
  );
}

// ── connect a repository to GitHub (the mirror ask itself) ───────────────────────────────────

const MIRROR_STATES = [
  ["waiting", "Waiting on you"],
  ["working", "Working"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["failed", "Failed"],
  ["othersToAnswer", "Someone else's to answer"],
  ["replaced", "Replaced"],
] as const;
type MirrorState = (typeof MIRROR_STATES)[number][0];
const MIRROR = {
  repo: "shop",
  reason: "You asked to review changes on GitHub. shop isn't connected to a repository yet.",
  remote: "https://github.com/acme/shop",
};

const MIRROR_APPS: GitMirrorApps = {
  kind: "ready",
  apps: [
    {
      appId: 41,
      name: "Acme Mate",
      slug: "acme-mate",
      owner: "acme",
      ownerType: "Organization",
      botLogin: "acme-mate[bot]",
      setUpBy: "u-dana",
      setUpAt: "2026-11-02T09:00:00Z",
      public: true,
      installUrl: "https://github.com/apps/acme-mate/installations/new",
      appUrl: "https://github.com/apps/acme-mate",
      installTrip: true,
      unanswered: 0,
    },
  ],
  installations: [
    {
      installationId: 7001,
      appId: 41,
      account: "acme",
      accountType: "Organization",
      standing: "accepted",
      addedBy: "u-ada",
      manageUrl: "https://github.com/organizations/acme/settings/installations/7001",
      createsRepositories: false,
      repositories: [
        { id: 1, fullName: "acme/shop", private: true, defaultBranch: "main", usedBy: null },
        {
          id: 2,
          fullName: "acme/api",
          private: true,
          defaultBranch: "main",
          usedBy: { application: "app-store", repo: "api", githubAppId: 41 },
        },
      ],
    },
    {
      installationId: 7002,
      appId: 41,
      account: "octo-org",
      accountType: "Organization",
      standing: "accepted",
      addedBy: "u-dana",
      manageUrl: "https://github.com/organizations/octo-org/settings/installations/7002",
      createsRepositories: false,
      repositories: [
        { id: 3, fullName: "octo-org/site", private: false, defaultBranch: "main", usedBy: null },
      ],
    },
  ],
};
const PEOPLE: Readonly<Record<string, string>> = { "u-ada": "Ada", "u-dana": "Dana K." };

/**
 * An organization whose only GitHub app is a teammate's own (a personal account owns it), installed
 * on accounts whose every repository another project uses: nothing of the viewer's is added.
 */
const MIRROR_APPS_ANOTHERS: GitMirrorApps = {
  kind: "ready",
  apps: [
    {
      ...MIRROR_APPS.apps[0]!,
      name: "Side Project Mate",
      slug: "side-project-mate",
      owner: "dana-k",
      ownerType: "User",
      botLogin: "side-project-mate[bot]",
    },
  ],
  installations: [
    {
      ...MIRROR_APPS.installations[1]!,
      repositories: [
        {
          id: 3,
          fullName: "octo-org/site",
          private: false,
          defaultBranch: "main",
          usedBy: { application: "app-store", repo: "site", githubAppId: 41 },
        },
      ],
    },
  ],
};

/** The account lets Mate create repositories, and has none named like the code. */
const MIRROR_APPS_CREATES: GitMirrorApps =
  MIRROR_APPS.kind === "ready"
    ? {
        ...MIRROR_APPS,
        installations: MIRROR_APPS.installations.map((installation) =>
          installation.installationId === 7001
            ? {
                ...installation,
                createsRepositories: true,
                repositories: installation.repositories.filter(
                  (repository) => repository.fullName !== "acme/shop",
                ),
              }
            : installation,
        ),
      }
    : MIRROR_APPS;

/** The organization's app with no account added yet. */
const MIRROR_APPS_NONE: GitMirrorApps =
  MIRROR_APPS.kind === "ready" ? { ...MIRROR_APPS, installations: [] } : MIRROR_APPS;

/** Where the picker stands while the card waits: the harness's own switch. */
const MIRROR_PICKS = [
  ["pick", "Pick a repository"],
  ["create", "Create one"],
  ["reading", "Reading GitHub"],
  ["none", "No account yet"],
  ["first", "First time for the organization"],
  ["member", "First time, not an Admin"],
  ["add", "Another account"],
  ["token", "A token"],
] as const;
type MirrorPick = (typeof MIRROR_PICKS)[number][0];

function Mirror({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<MirrorState>("waiting");
  const [pick, setPick] = useState<MirrorPick>("pick");
  const answered = state === "done" || state === "notNow";
  // The organization's only app is a teammate's own: the picker makes the organization's.
  const first = pick === "first" || pick === "member";
  return (
    <Specimen
      chips={
        <div className="grid justify-items-start gap-2">
          <States label="Connect" onChange={setState} states={MIRROR_STATES} value={state} />
          <States label="Picker" onChange={setPick} states={MIRROR_PICKS} value={pick} />
        </div>
      }
      density={density}
      name="Connect: a repository to GitHub"
    >
      <MirrorAskCard
        askId="mirror"
        density={density}
        face={FACE}
        mateName={MATE}
        onNotNow={NOTHING}
        onRetry={NOTHING}
        onShowInConversation={density === "compact" ? NOTHING : undefined}
        picker={
          pick === "reading" ? (
            <GithubConnectReading
              footerEnd={
                <Button size="md" variant="ghost">
                  Not now
                </Button>
              }
            />
          ) : (
            <GithubConnectPickerView
              actions={{
                install: async () => false,
                make: async () => false,
                again: NOTHING,
                leaving: NOTHING,
                dismiss: NOTHING,
                // Without it the main press is held, and the specimen shows a card nobody gets.
                connectViaApp: () => new Promise<string | null>(() => {}),
                createViaApp: () => new Promise<string | null>(() => {}),
              }}
              admin={pick !== "member"}
              apps={
                first
                  ? MIRROR_APPS_ANOTHERS
                  : pick === "none"
                    ? MIRROR_APPS_NONE
                    : pick === "create"
                      ? MIRROR_APPS_CREATES
                      : MIRROR_APPS
              }
              authority={null}
              density="compact"
              footerEnd={
                <Button size="md" variant="ghost">
                  Not now
                </Button>
              }
              initial={
                pick === "add" ? { step: "explain" } : pick === "token" ? { step: "token" } : {}
              }
              key={pick}
              rules={undefined}
              entry={{ name: MIRROR.repo, mainHead: null, updatedAt: "2026-11-09T10:00:00Z" }}
              fresh={new Set()}
              nameOf={(id) => PEOPLE[id]}
              orgName="Acme"
              installing={{ kind: "idle" }}
              press={{ kind: "none" }}
              project="app-shop"
              projectName="Shop"
              projectNameOf={(id) => (id === "app-store" ? "Store" : undefined)}
              repo={MIRROR.repo}
              returned={null}
              usedApps={[]}
              viewerId="u-ada"
            />
          )
        }
        pickerFoots
        reason={MIRROR.reason}
        remoteUrl={state === "done" ? MIRROR.remote : null}
        repo={MIRROR.repo}
        state={mirrorAskState({
          state:
            state === "done"
              ? "connected"
              : state === "notNow"
                ? "declined"
                : state === "replaced"
                  ? "closed"
                  : "open",
          pending: state === "working" ? "declined" : null,
          refusal: state === "failed" ? "The Mate did not take the answer." : null,
          remote: state === "done" ? MIRROR.remote : null,
          refused:
            state === "othersToAnswer"
              ? "Only an Owner or Admin can connect a repository to GitHub here."
              : null,
          mateName: MATE,
          by: answered ? "Ada" : null,
          at: answered ? "12:20" : null,
        })}
      />
    </Specimen>
  );
}

// ── an organization's proposal, narrowed by the approver ─────────────────────────────────────

const SCOPE_STATES = [
  ["waiting", "You can approve"],
  ["othersToAnswer", "Someone else's to answer"],
  ["done", "Done"],
  ["narrowed", "Narrowed"],
] as const;
type ScopeState = (typeof SCOPE_STATES)[number][0];

const SCOPE: Readonly<Record<ScopeState, AskState>> = {
  waiting: { kind: "waiting" },
  othersToAnswer: {
    kind: "othersToAnswer",
    words: `Owners and Admins approve organization changes. You can still add it for ${MATE}.`,
  },
  done: {
    kind: "done",
    words:
      "Added for the organization by Ada · each Mate shows it under MCP, waiting for its sign-in",
    told: null,
  },
  narrowed: { kind: "done", words: `Added for ${MATE} only by Ada`, told: null },
};

function OrganizationScope({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ScopeState>("waiting");
  const onlyJuno = quiet(density, `Only ${MATE}`);
  return (
    <Specimen
      chips={
        <States
          label="Organization scope"
          onChange={setState}
          states={SCOPE_STATES}
          value={state}
        />
      }
      density={density}
      name="An organization's proposal, narrowed"
    >
      <Card
        density={density}
        footer={{
          main: { label: "Add for the organization", onPress: NOTHING },
          also: onlyJuno,
          onNotNow: NOTHING,
          action: state === "othersToAnswer" ? onlyJuno : undefined,
        }}
        id="scope"
        state={SCOPE[state]}
        title="Add Sentry for every Mate in Acme"
        where={{ scope: "organization", detail: "Acme" }}
        why="Every project here reports to the same Sentry organization, so every Mate could read its errors."
      >
        {density === "full" ? (
          <AskFacts
            rows={[
              { label: "server", value: "sentry · mcp.sentry.dev/mcp" },
              { label: "signs in", value: "each Mate signs in itself" },
              { label: "reaches", value: "14 Mates in 9 projects" },
            ]}
          />
        ) : undefined}
      </Card>
    </Specimen>
  );
}

/** A signed-in login a crewmate may run on, with its models; Claude's offer an effort. */
function crewLogin(
  id: string,
  driver: string,
  name: string,
  models: ReadonlyArray<readonly [string, string]>,
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make(driver),
    displayName: name,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-11-25T07:00:00.000Z",
    threadProfile: { tools: true, reportsSpend: true },
    models: models.map(([slug, model]): ServerProviderModel => ({
      slug,
      name: model,
      isCustom: false,
      capabilities:
        driver === "claudeAgent"
          ? {
              optionDescriptors: [
                {
                  id: "effort",
                  label: "Reasoning",
                  type: "select",
                  options: [
                    { id: "medium", label: "Medium", isDefault: true },
                    { id: "high", label: "High" },
                    { id: "max", label: "Max" },
                  ],
                },
              ],
            }
          : null,
    })),
    slashCommands: [],
    skills: [],
  };
}

const CLAUDE_LOGIN = crewLogin("claudeAgent", "claudeAgent", "Claude Code", [
  ["claude-opus-5-5", "Claude Opus 5.5"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
]);
const CODEX_LOGIN = crewLogin("codex", "codex", "Codex", [["gpt-6-sol", "GPT-6 Sol"]]);
/** Codex installed on the Mate but nobody signed in to it, as the agents' sign-in feed reads it. */
const CODEX_SIGNED_OUT: CrewAskAvailability = new Map([
  [CODEX_LOGIN.instanceId, { kind: "needs-sign-in", signInKind: "not-authorized" }],
]);

const CREW_ASK = parseCrewAsk(
  JSON.stringify({
    title: "Set up a crew for the checkout",
    why: "The payment API and the checkout page can be built at once, and a reviewer keeps both to the goal.",
    goal: "Rebuild the checkout so a guest can pay without an account.\n\n## Binding decisions\n- Payments go through the existing provider.\n\n## Done when\n- A guest pays on the preview and gets a receipt.",
    crew: [
      {
        name: "Lead",
        role: "lead",
        part: "Plans the checkout and reviews each part.",
        agent: "claude-code",
        model: "claude-opus-5-5",
        effort: "high",
      },
      {
        name: "Sol",
        role: "builder",
        part: "Builds the payment API.",
        agent: "codex",
        model: "gpt-6-sol",
        host: "apidev",
      },
      {
        name: "Ivo",
        role: "builder",
        part: "Builds the checkout page.",
        agent: "claude-code",
        model: "claude-sonnet-5-5",
      },
      { name: "Vera", role: "reviewer", part: "Reviews each finished part against the goal." },
    ],
  }),
)!;

type CrewAskState =
  | "ready"
  | "main"
  | "pressing"
  | "starting"
  | "working"
  | "run"
  | "runReview"
  | "several"
  | "signIn"
  | "applied"
  | "other"
  | "held"
  | "unread"
  | "off";
const CREW_ASK_STATES: ReadonlyArray<readonly [CrewAskState, string]> = [
  ["ready", "Waiting"],
  ["main", "Builds on main"],
  ["pressing", "Start pressed"],
  ["starting", "Copies coming, one failed"],
  ["working", "Set up, no run"],
  ["run", "Its run at work"],
  ["runReview", "Its run waits for review"],
  ["several", "Several dev services"],
  ["signIn", "Not signed in to Codex"],
  ["applied", "Crew set up"],
  ["other", "Another crew"],
  ["held", "HQ's word only"],
  ["unread", "Crew unread"],
  ["off", "Crews off"],
];

/** The card's crew once Start was pressed: each crewmate's copy coming, one refused. */
const STARTED_CREW: CrewAskStarted["crewmates"] = [
  { handle: "lead", displayName: "Lead", tint: "violet", kind: "lead" },
  { handle: "sol", displayName: "Sol", tint: "coral", kind: "writer" },
  { handle: "ivo", displayName: "Ivo", tint: "olive", kind: "writer" },
  { handle: "vera", displayName: "Vera", tint: "rose", kind: "reader" },
];
const row = (
  words: string,
  tone: CrewCardRow["tone"],
  extra: Partial<CrewCardRow> = {},
): CrewCardRow => ({ words, tone, readying: false, retry: false, ...extra });
const CREW_STARTING: CrewAskStarted = {
  crewmates: STARTED_CREW,
  rows: new Map([
    ["lead", row("Planning", "working")],
    ["sol", row("Getting its copy ready…", "working", { readying: true })],
    [
      "ivo",
      row(`Its copy of ${MATE}'s code failed: The pool has no free container.`, "failed", {
        retry: true,
      }),
    ],
    ["vera", row("Reviews each finished part against the goal.", "quiet")],
  ]),
};
const CREW_WORKING: CrewAskStarted = {
  crewmates: STARTED_CREW,
  rows: new Map([
    ["lead", row("Plans the checkout and reviews each part.", "quiet")],
    ["sol", row("Building “Payment API”", "working")],
    ["ivo", row("Asks: Should the receipt go out by e-mail too?", "waiting")],
    ["vera", row("Reviews each finished part against the goal.", "quiet")],
  ]),
};

/** Each state's crew as the card reads it: the Mate's own, HQ's last word, or nobody's yet. */
const CREW_ASK_STANDING: Readonly<Record<CrewAskState, CrewAskStanding>> = {
  ready: { status: "none", from: "mate", ours: false },
  main: { status: "none", from: "mate", ours: false },
  pressing: { status: "none", from: "mate", ours: false },
  starting: { status: "applied", from: "mate", ours: true },
  working: { status: "applied", from: "mate", ours: true },
  run: { status: "applied", from: "mate", ours: true },
  runReview: { status: "applied", from: "mate", ours: true },
  several: { status: "none", from: "mate", ours: false },
  signIn: { status: "none", from: "mate", ours: false },
  applied: { status: "applied", from: "mate", ours: true },
  other: { status: "applied", from: "mate", ours: false },
  held: { status: "applied", from: "hq", ours: false },
  unread: null,
  off: { status: "off", from: "mate", ours: false },
};

/** The crew card: drawn in the conversation only, so one density. */
function CrewSetUp({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<CrewAskState>(
    () => CREW_ASK_STATES.find(([id]) => id === params.get("crew"))?.[0] ?? "ready",
  );
  if (density === "compact") return null;
  const run = state === "run" || state === "runReview" ? NEW_CREW_RUN_STATES[state] : null;
  const card = run === null ? null : crewRunCard(run);
  return (
    <Specimen
      chips={<States label="Crew ask" onChange={setState} states={CREW_ASK_STATES} value={state} />}
      density={density}
      name="Set up a crew"
    >
      {card !== null ? (
        // Once its run stands, the card is the run's, as wide as the answer (`CrewAskCard`).
        <CrewRunCardView {...CREW_RUN_ACTIONS} card={card} title={CREW_ASK.title} />
      ) : (
        // As the conversation holds it: inside an answer's words, at most 34rem (`CrewAskCard`).
        <div className="max-w-[34rem]">
          <CrewAskCardView
            ask={CREW_ASK}
            mate={{ name: MATE, tint: "sky" }}
            onOpenCrew={() => undefined}
            onEdit={() => undefined}
            onRetry={() => undefined}
            onStart={() => undefined}
            onSignIn={() => undefined}
            pressing={state === "pressing"}
            refused={null}
            started={
              state === "starting" ? CREW_STARTING : state === "working" ? CREW_WORKING : null
            }
            availability={state === "signIn" ? CODEX_SIGNED_OUT : undefined}
            // The Mate has an open Draft and the fence names none: a card that can still start
            // says it builds on main; a set-up crew's card says nothing of it.
            draft={
              state === "main" || state === "working" || state === "applied"
                ? crewDraftLine(undefined, [{ repo: "app", number: 11, title: "Checkout setup" }])
                : null
            }
            providers={[CLAUDE_LOGIN, CODEX_LOGIN]}
            places={
              state === "unread"
                ? null
                : state === "several"
                  ? { devHosts: ["apidev", "webdev"], pools: [] }
                  : { devHosts: ["appdev"], pools: [] }
            }
            standing={CREW_ASK_STANDING[state]}
          />
        </div>
      )}
    </Specimen>
  );
}

/** The run card's presses, doing nothing. */
const CREW_RUN_ACTIONS: CrewRunCardActions = {
  onPress: NOTHING,
  onMenu: NOTHING,
  onPiece: NOTHING,
  onOpen: NOTHING,
  faces: [],
};

const CREW_RUN_STATES = Object.entries(CREW_RUN_CARD_STATES).map(
  ([id, { label }]) => [id as CrewRunCardStateId, label] as const,
);

/** The crew run card, from its proposal to how its run ended: drawn in the conversation only. */
function CrewRun({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<CrewRunCardStateId>(
    () => CREW_RUN_STATES.find(([id]) => id === params.get("crewRun"))?.[0] ?? "proposed",
  );
  if (density === "compact") return null;
  const shown = CREW_RUN_CARD_STATES[state];
  return (
    <Specimen
      chips={<States label="Crew run" onChange={setState} states={CREW_RUN_STATES} value={state} />}
      density={density}
      name="Run the crew"
    >
      {/* One card through every state, as a conversation keeps it. */}
      <CrewRunSpecimen
        input={shown.input}
        line={
          "forTask" in shown
            ? crewRunCardLine(
                shown.forTask,
                crewDraftLine({ number: 11 }, [{ repo: "app", number: 11, title: "catalogue" }]),
                NOTHING,
              )
            : undefined
        }
        title={shown.title}
        unfolded={"unfolded" in shown ? shown.unfolded : false}
      />
    </Specimen>
  );
}

/** One state of the run card, as the conversation draws it. */
function CrewRunSpecimen({
  input,
  title,
  line,
  unfolded,
}: {
  readonly input: CrewRunCardInput;
  readonly title: string;
  readonly line?: ReactNode;
  readonly unfolded?: boolean;
}) {
  const card = crewRunCard(input);
  if (card === null) return null;
  return (
    <CrewRunCardView
      {...CREW_RUN_ACTIONS}
      card={card}
      line={line}
      title={title}
      unfolded={unfolded}
    />
  );
}

/** The title of the taken Board task a crew-run card's chapter is of. */
const CREW_RUN_TASK = "Let shoppers save a cart for later";

/**
 * The crew-run card for work in an open Draft, as HQ lists the Mate's Drafts, and in a taken
 * Board task's chapter; `Q-crew-run-own-draft` names none, and builds in the Draft its
 * conversation left.
 */
const CREW_RUN_DRAFT_STATES: Readonly<
  Record<
    string,
    {
      readonly open: ReadonlyArray<MateOpenDraft>;
      readonly forTask: string | null;
      /** A started run in no Draft: where it lands. */
      readonly lands?: CrewRunRecord["lands"];
      /** The card names no Draft: it builds in the one its conversation left. */
      readonly unnamed?: true;
    }
  >
> = {
  "Q-crew-run-lands": {
    open: [{ repo: "app", number: 3, title: "First page" }],
    forTask: null,
    lands: [{ host: "appdev", branch: "main" }],
  },
  "Q-crew-run-draft": { open: [{ repo: "app", number: 3, title: "First page" }], forTask: null },
  "Q-crew-run-own-draft": {
    open: [
      { repo: "app", number: 3, title: "First page" },
      { repo: "app", number: 5, title: "Opening hours" },
    ],
    forTask: null,
    unnamed: true,
  },
  "Q-crew-run-closed": { open: [], forTask: null },
  "Q-crew-run-task": {
    open: [{ repo: "app", number: 3, title: "First page" }],
    forTask: CREW_RUN_TASK,
  },
};

/** What the conversation's runs left: Draft #3 and, before it, a change since merged. */
const CREW_RUN_LEFT: ReadonlySet<string> = new Set(["app#2", "app#3"]);

function CrewRunInDraft({
  open,
  forTask,
  lands,
  unnamed,
}: {
  readonly open: ReadonlyArray<MateOpenDraft>;
  readonly forTask: string | null;
  readonly lands?: CrewRunRecord["lands"];
  readonly unnamed?: true | undefined;
}) {
  const draft =
    lands === undefined
      ? crewDraftLine(
          crewRunDraftOf(unnamed ? undefined : { number: 3 }, open, CREW_RUN_LEFT).draft,
          open,
        )
      : crewDraftLine(undefined, open, lands);
  return (
    <CrewRunSpecimen
      input={{ ...CREW_RUN_CARD_STATES.proposed.input, draftClosed: draft?.closed === true }}
      line={crewRunCardLine(forTask, draft, forTask === null ? undefined : NOTHING)}
      title={CREW_RUN_CARD_STATES.proposed.title}
    />
  );
}

const SCHEDULE_ASK = parseScheduleAsk(
  JSON.stringify({
    title: "Update the dependencies every night",
    why: "You've asked me to do this three Mondays running; a schedule does it while nobody is here.",
    name: "Nightly dependency update",
    brief:
      "Update the dependencies to their latest compatible versions, run the tests and the build, and open a change when both pass. Leave major versions alone and say which ones are waiting.",
    every: "day",
    at: "03:00",
  }),
)!;
const SCHEDULE_REQUEST = scheduleAskRequest(SCHEDULE_ASK, "Europe/Prague");

type ScheduleAskState = "ready" | "none" | "working" | "made" | "refused" | "member" | "notNow";
const SCHEDULE_ASK_STATES: ReadonlyArray<readonly [ScheduleAskState, string]> = [
  ["ready", "Waiting"],
  ["none", "No automated Mates"],
  ["working", "Creating"],
  ["made", "Created"],
  ["refused", "Refused"],
  ["member", "Not an Admin"],
  ["notNow", "Not now"],
];
const SCHEDULE_PRESS: Partial<Record<ScheduleAskState, SchedulePress>> = {
  working: { kind: "working" },
  refused: {
    kind: "refused",
    words: "A project holds at most 20 of these. Delete one first.",
  },
};

/** The schedule card: drawn in the conversation only, so one density. */
function ScheduleSetUp({ density }: { readonly density: AskDensity }) {
  const [state, setState] = useState<ScheduleAskState>(
    () => SCHEDULE_ASK_STATES.find(([id]) => id === params.get("schedule"))?.[0] ?? "ready",
  );
  const [editing, setEditing] = useState(params.get("schedule") === "edit");
  if (density === "compact") return null;
  return (
    <Specimen
      chips={
        <States
          label="Schedule ask"
          onChange={setState}
          states={SCHEDULE_ASK_STATES}
          value={state}
        />
      }
      density={density}
      name="Schedule recurring work"
    >
      <ScheduleAskCardView
        admin={state !== "member"}
        ask={SCHEDULE_ASK}
        automatedMates={state === "none" ? 0 : 2}
        made={state === "made" ? { rule: SCHEDULE_REQUEST.rule } : undefined}
        mate={MATE}
        onAddAutomatedMates={() => undefined}
        onCreate={() => undefined}
        onEdit={() => {
          setEditing(true);
        }}
        onNotNow={() => undefined}
        onOpenAutomation={() => undefined}
        press={SCHEDULE_PRESS[state] ?? { kind: "idle" }}
        project="Acme store"
        request={SCHEDULE_REQUEST}
        setAside={state === "notNow"}
      />
      {/* Edit…: the Automation section's own schedule form, filled in with the ask. */}
      {editing ? (
        <SourceDialog
          kind="schedule"
          onClose={() => {
            setEditing(false);
          }}
        >
          <AppSchedulesView
            controls={{
              read: {
                setting: { state: "known", held: [], stale: false },
                action: { kind: "idle" },
                revealed: null,
              },
              write: () => undefined,
              again: () => undefined,
            }}
            initial={SCHEDULE_REQUEST}
            name="Acme store"
          />
        </SourceDialog>
      ) : null}
    </Specimen>
  );
}

function Harness() {
  const [density, setDensity] = useState<AskDensity>(
    params.get("density") === "compact" ? "compact" : "full",
  );
  const state = params.get("state");
  const start = Object.entries(startAskFixtures).find(([key]) => key === state)?.[1];
  const inDraft = state === null ? undefined : CREW_RUN_DRAFT_STATES[state];
  if (start !== undefined || inDraft !== undefined) {
    return (
      <div className="flex h-screen bg-background text-foreground" data-kit-state={`asks/${state}`}>
        <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
        <div className="min-w-0 flex-1 px-5 py-8">
          <div className="mx-auto w-full max-w-3xl">
            {start === undefined ? null : (
              <StartAsk
                ask={start.ask}
                askId={start.ask.id}
                author={(id) => (id === "dana" ? "Dana" : "Ada")}
                choices={startAskRows(start.ask, start.changes)}
                clock={(iso) => iso.slice(11, 16)}
                mateName="Wren"
                onAnswer={() => undefined}
                standing={{ kind: "open" }}
              />
            )}
            {inDraft === undefined ? null : (
              <CrewRunInDraft
                forTask={inDraft.forTask}
                lands={inDraft.lands}
                open={inDraft.open}
                unnamed={inDraft.unnamed}
              />
            )}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-screen bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      <div className="min-w-0 flex-1 overflow-y-auto px-5 py-8">
        <div className="mx-auto grid w-full max-w-3xl gap-10">
          <header className="grid gap-3">
            <h1 className="font-medium text-title">Mate Asks</h1>
            {/* The kit lists the densities among its states above its frame. */}
            {harnessFramed ? null : (
              <States
                label="Density"
                onChange={setDensity}
                states={[
                  ["full", "In the conversation"],
                  ["compact", "Above the composer"],
                ]}
                value={density}
              />
            )}
          </header>
          <Approve density={density} />
          <Provide density={density} />
          <ProvideOwn density={density} />
          <ProvideElsewhere density={density} />
          <ProvideGenerated density={density} />
          <Connect density={density} />
          <Reveal density={density} />
          <Choose density={density} />
          <Mirror density={density} />
          <OrganizationScope density={density} />
          <CrewSetUp density={density} />
          <CrewRun density={density} />
          <ScheduleSetUp density={density} />
        </div>
      </div>
    </div>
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
