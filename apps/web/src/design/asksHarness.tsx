/**
 * Mate Asks: every verb on the board ("Mate Asks", 2026-11-04) in every state, built from the ask
 * kit — approve on production, provide (the vault ask itself, and one for the Mate's own vault,
 * which only the Mate reads), connect as steps with the paste
 * fallback, reveal, an organization's proposal with "Only Juno", and a schedule for
 * the project's automated Mates — in the conversation's
 * column at the owner's size (1786 wide, the left menu at 435, `?menu=` for another), each as the
 * conversation draws it. `?theme=dark`, `?schedule=` for the schedule card's state. A task a crew
 * takes has a flow of its own (`crew-task.flow.tsx`). `?send=` for the card that sends one change
 * to GitHub once.
 *
 * Served by the dev server at `/design-asks.html`. Fixtures only: nothing here ships, and no
 * route imports this module.
 */
import { agentCard } from "@t3tools/shared/agentCards";
import { deriveZeropsThreadModel, operationLineWords } from "@t3tools/client-runtime/zerops/model";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { remoteRefusalWords } from "@t3tools/shared/hqGitTargets";
import { type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { type ReactNode, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import {
  type AskState,
  type AskWhere,
  askWhomWords,
  authorityWords,
  isProduction,
} from "~/components/ask/ask.logic";
import {
  AskCard,
  AskFacts,
  AskFooter,
  type AskFooterProps,
  AskSteps,
} from "~/components/ask/AskCard";
import { AskRevealed } from "~/components/ask/AskSecret";
import {
  ScheduleAskCardView,
  ScheduleFormSheet,
  type SchedulePress,
} from "~/components/ask/ScheduleAsk";
import { StartAsk } from "~/components/ask/StartAsk";
import { startAskRows } from "~/components/ask/startAsk.logic";
import { scheduleAskRequest } from "~/components/ask/scheduleAsk.logic";
import { AppSchedulesView } from "~/components/zerops/projectAutomation/sourceForms";
import { Button, InlineButton } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import {
  GithubConnectPickerView,
  GithubConnectReading,
  GithubRepositoryChoice,
} from "~/components/zerops/github/GithubConnectPicker";
import { PlusIcon } from "lucide-react";
import { pickerAccounts } from "~/components/zerops/github/githubConnect.logic";
import { GithubSendAskCard } from "~/components/zerops/githubSend/GithubSendAskCard";
import {
  GITHUB_SEND_HELD,
  githubSendAskState,
  sendOpeningAccount,
  sendRepositories,
} from "~/components/zerops/githubSend/githubSendAsk.logic";
import { MirrorAskCard } from "~/components/zerops/mirror/MirrorAskCard";
import {
  MIRROR_ASK_HELD,
  mirrorAskState,
  mirrorCopy,
} from "~/components/zerops/mirror/mirrorAsk.logic";
import { OriginAskCard } from "~/components/zerops/origin/OriginAskCard";
import { OriginGithubSheet } from "~/components/zerops/origin/OriginGithubSheet";
import { Dialog, DialogPopup } from "~/components/ui/dialog";
import {
  originNotBrought,
  originAskGroup,
  originAskState,
  originAsksFromKey,
  originAsksKey,
  originOutcome,
} from "~/components/zerops/origin/originAsk.logic";
import { givenHereWords } from "~/components/zerops/vault/givenHere.logic";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import {
  VAULT_FIXTURE,
  VAULT_FIXTURE_NOW,
  VAULT_MATE_FIXTURE,
} from "~/components/zerops/vault/vaultFixture";
import {
  type VaultAsk as VaultAskModel,
  type VaultAskPress,
  type VaultAskSource,
  type VaultAskState,
  vaultAskIsMates,
  vaultAskOf,
  vaultAskState,
  vaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import type { GitMirrorAppEntry, GitMirrorApps } from "~/zerops/useGitMirrorApps";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import "../index.css";
import { notYet, stoppedSchedule } from "./taskSources.fixtures";
import { startAskFixtures } from "./startAsk.fixtures";

const params = new URLSearchParams(location.search);
const MENU = Number(params.get("menu") ?? 435);
const MATE = "Juno";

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

/** One specimen: its name, its state chips, and the card as the conversation draws it. */
function Specimen(props: {
  readonly name: string;
  readonly chips: ReactNode;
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
      {props.children}
    </section>
  );
}

/** A kit card for a specimen: one footer per state, the presses doing nothing. */
function Card(props: {
  readonly id: string;
  readonly where: AskWhere;
  readonly title: string;
  readonly why: string;
  readonly state: AskState;
  readonly footer: Omit<AskFooterProps, "state"> & { readonly onNotNow?: () => void };
  readonly note?: string;
  readonly children?: ReactNode;
}) {
  const { onNotNow, ...footer } = props.footer;
  return (
    <AskCard
      askId={props.id}
      footer={<AskFooter destructive={isProduction(props.where)} state={props.state} {...footer} />}
      kind={props.id}
      onNotNow={onNotNow}
      note={props.note}
      state={props.state.kind}
      title={props.title}
      where={props.where}
      why={{ who: MATE, words: props.why }}
    >
      {props.children}
    </AskCard>
  );
}

const quiet = (words: string, variant: "secondary" | "ghost" = "secondary") => (
  <Button
    className={variant === "ghost" ? "@max-md:basis-full" : "@max-md:flex-1"}
    size="md"
    variant={variant}
  >
    {words}
  </Button>
);

const NOTHING = () => undefined;

// ── approve, on production ───────────────────────────────────────────────────────────────────

const APPROVE_STATES = [
  ["waiting", "Needs you"],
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

function Approve() {
  const [state, setState] = useState<ApproveState>("waiting");
  const askWhom = askWhomWords(CAN_SET);
  return (
    <Specimen
      chips={<States label="Approve" onChange={setState} states={APPROVE_STATES} value={state} />}
      name="Approve, on production"
    >
      <Card
        footer={{
          main: { label: "Set on production", onPress: NOTHING },
          onNotNow: NOTHING,
          action:
            state === "failed"
              ? quiet("Try again")
              : state === "othersToAnswer" && askWhom !== null
                ? quiet(askWhom)
                : undefined,
        }}
        id="approve"
        state={APPROVE[state]}
        title="Set PAYMENT_MODE on production"
        where={{ scope: "production", detail: "api" }}
        why="Stripe live keys are in place, so checkout can leave test mode."
      >
        <AskFacts
          rows={[
            { label: "PAYMENT_MODE", was: "test", value: "live" },
            { label: "restarts", value: "api (2 containers)" },
          ]}
        />
      </Card>
    </Specimen>
  );
}

// ── provide: the vault ask itself ────────────────────────────────────────────────────────────

const PROVIDE_STATES = [
  ["waiting", "Needs you"],
  ["working", "Working"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["leftEmpty", "Left empty"],
  ["failed", "Failed"],
  ["given", "Given in the Vault"],
  ["reserved", "A name the Mate keeps"],
  ["unread", "The vault could not be read"],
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
/** Save pressed, its vault write under way. */
const SAVING: VaultAskPress = { pressed: "save", step: "write" };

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
          : state === "leftEmpty"
            ? { state: "declined", answer: { ...ADA, empty: true } }
            : { state: "open", answer: null },
    vault: vaultAskState(
      state === "unread" ? { ...VAULT_FIXTURE, status: "failed", complete: false } : VAULT_FIXTURE,
      ask,
    ),
    matesOwn: false,
    pending: state === "working" ? SAVING : null,
    refusal: state === "failed" ? "Zerops refused it: the key exists already." : null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
  };
}

function Provide() {
  const [state, setState] = useState<ProvideState>("waiting");
  const source = provideSource(state);
  return (
    <Specimen
      chips={<States label="Provide" onChange={setState} states={PROVIDE_STATES} value={state} />}
      name="Provide: the vault ask"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide"
        key={state}
        mateName={MATE}
        onLeaveEmpty={NOTHING}
        onNotNow={NOTHING}
        onSave={async () => true}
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
  ["waiting", "Needs you"],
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
    pending: state === "working" ? SAVING : null,
    refusal: null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
  };
}

function ProvideOwn() {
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
      name="Provide for the Mate's own vault: only the Mate reads it"
    >
      <p className="text-body text-muted-foreground" data-harness-run-line>
        {operationLineWords(operation)}
      </p>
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
          key={state}
          mateName={OWN_MATE}
          onLeaveEmpty={NOTHING}
          onNotNow={NOTHING}
          onSave={async () => true}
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
  ["waiting", "Needs you"],
  ["saving", "Saving"],
  ["restarting", "Restarting"],
  ["done", "Done"],
  ["notNow", "Not now"],
  ["leftEmpty", "Left empty"],
  ["recipe", "A merged change gives it"],
  ["failed", "Restart failed"],
  ["readOnly", "Not yours to give"],
  ["there", "Set elsewhere, before the ask"],
  ["found", "Closed by itself"],
] as const;
type ElsewhereState = (typeof ELSEWHERE_STATES)[number][0];

const PRODUCTION_ASK = asked({
  key: "AUTH_SECRET",
  label: "Auth secret",
  reason: "v0.1.1 signs sessions with it, and production has none, so every page returns 500.",
  environment: { kind: "production", projectId: "proj-production", name: "Production" },
  restart: [{ serviceId: "svc-app", hostname: "app" }],
});

const SAVED_IN_PRODUCTION: Extract<VaultAskState, { kind: "filled" }> = {
  kind: "filled",
  since: true,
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
        : state === "found"
          ? { state: "saved", answer: { ...ADA, by: { kind: "engine" }, there: true } }
          : state === "notNow"
            ? { state: "declined", answer: ADA }
            : state === "leftEmpty"
              ? { state: "declined", answer: { ...ADA, empty: true } }
              : state === "recipe"
                ? { state: "declined", answer: { ...ADA, by: { kind: "engine" }, recipe: true } }
                : { state: "open", answer: null },
    // The restart that failed came after the save: the value is in Production already.
    vault:
      state === "failed"
        ? SAVED_IN_PRODUCTION
        : state === "there"
          ? { ...SAVED_IN_PRODUCTION, since: false }
          : vaultAskState(VAULT_FIXTURE, ask),
    matesOwn: false,
    pending:
      state === "saving"
        ? SAVING
        : state === "restarting"
          ? { pressed: "save", step: "restart" }
          : null,
    refusal:
      state === "failed"
        ? "It's saved in Production, but app didn't restart: the service is busy with another process."
        : null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
    readOnly: state === "readOnly" ? "Only someone who can change Production can add it." : null,
  };
}

function ProvideElsewhere() {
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
      name="Provide for production: a secret the release reads"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide-production"
        key={state}
        givenHere={
          state === "recipe"
            ? () => givenHereWords({ ...source, pending: null }, null, true)
            : undefined
        }
        mateName={MATE}
        onFinishUnrestarted={state === "failed" ? NOTHING : undefined}
        onLeaveEmpty={NOTHING}
        onNotNow={NOTHING}
        onSave={async () => true}
        onUseGiven={NOTHING}
        vault={source.vault}
        view={vaultAskView(source)}
      />
    </Specimen>
  );
}

const GENERATED_STATES = [
  ["waiting", "Needs you"],
  ["alone", "Nothing restarts"],
  ["saving", "Saving"],
  ["done", "Done"],
] as const;
type GeneratedState = (typeof GENERATED_STATES)[number][0];

function ProvideGenerated() {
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
      name="Provide for production: a random secret, made at the press"
    >
      <VaultAsk
        ask={source.ask}
        askId="provide-generated"
        key={state}
        mateName={MATE}
        onLeaveEmpty={NOTHING}
        onNotNow={NOTHING}
        onSave={async () => true}
        onUseGiven={NOTHING}
        vault={source.vault}
        view={vaultAskView(source)}
      />
    </Specimen>
  );
}

// ── a press, as it plays: Save, through the vault write, to the answer ───────────────────────

const PLAY_ASKS = [
  ["own", "The Mate's own vault"],
  ["production", "Production, restarting app"],
] as const;
type PlayAsk = (typeof PLAY_ASKS)[number][0];

/** How long each step of the press takes here: the vault write, a restart, telling the Mate. */
const PLAY_MS = { write: 900, restart: 900, tell: 500 } as const;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The vault once the press's write went in: the key there, written now. */
const writtenNow = (key: string): VaultAskState => ({
  kind: "filled",
  since: true,
  held: {
    id: `env-${key}`,
    key,
    sensitive: true,
    value: null,
    createdAt: new Date(VAULT_FIXTURE_NOW).toISOString(),
    changedAt: new Date(VAULT_FIXTURE_NOW).toISOString(),
    madeByZerops: false,
    readers: [],
  },
});

const OWN_ASK = vaultAskOf(ownCall("waiting"));

/**
 * The card as the conversation's container plays a press (`VaultAskContainer`): the press under
 * way, the vault reading the value once its write went in, the readers restarting, the Mate told,
 * then the engine's record saying saved. Type a value and press Save to see it through.
 */
function PlayedPress({ which }: { readonly which: PlayAsk }) {
  const ask = which === "own" ? OWN_ASK : PRODUCTION_ASK;
  const fixture = which === "own" ? VAULT_MATE_FIXTURE : VAULT_FIXTURE;
  const mateName = which === "own" ? OWN_MATE : MATE;
  const [pending, setPending] = useState<VaultAskPress | null>(null);
  const [written, setWritten] = useState(false);
  const [saved, setSaved] = useState(false);
  if (ask === null) throw new Error("The Mate's own call reads as no ask");
  const vault = written ? writtenNow(ask.key) : vaultAskState(fixture, ask);
  const source: VaultAskSource = {
    ask,
    mateName,
    record: saved ? { state: "saved", answer: ADA } : { state: "open", answer: null },
    vault,
    matesOwn: vaultAskIsMates(fixture, ask),
    pending,
    refusal: null,
    nameOf: (subject) => (subject === "user-ada" ? "Ada" : undefined),
    clock: () => "15:11",
  };
  const onSave = async () => {
    setPending(SAVING);
    await wait(PLAY_MS.write);
    setWritten(true);
    if ((ask.restart ?? []).length > 0) {
      setPending({ pressed: "save", step: "restart" });
      await wait(PLAY_MS.restart);
    }
    setPending({ pressed: "save", step: "tell" });
    await wait(PLAY_MS.tell);
    setSaved(true);
    return true;
  };
  return (
    <VaultAsk
      ask={ask}
      askId={`played-${which}`}
      mateName={mateName}
      onLeaveEmpty={NOTHING}
      onNotNow={NOTHING}
      onSave={onSave}
      onUseGiven={NOTHING}
      vault={vault}
      view={vaultAskView(source)}
    />
  );
}

function ProvidePlayed() {
  const [which, setWhich] = useState<PlayAsk>("own");
  const [round, setRound] = useState(0);
  return (
    <Specimen
      chips={
        <div className="flex items-center gap-3">
          <States label="Played press" onChange={setWhich} states={PLAY_ASKS} value={which} />
          <Button onClick={() => setRound((n) => n + 1)} size="md" variant="ghost">
            Play again
          </Button>
        </div>
      }
      name="Provide: Save, as it plays"
    >
      <PlayedPress key={`${which}-${round}`} which={which} />
    </Specimen>
  );
}

// ── connect, as steps ────────────────────────────────────────────────────────────────────────

const CONNECT_STATES = [
  ["waiting", "Needs you"],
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

function Connect() {
  const [state, setState] = useState<ConnectState>("waiting");
  const added = state !== "waiting";
  return (
    <Specimen
      chips={<States label="Connect" onChange={setState} states={CONNECT_STATES} value={state} />}
      name="Connect, as steps"
    >
      <Card
        footer={
          state === "paste"
            ? {
                main: { label: "Finish", onPress: NOTHING },
                also: quiet("Start again", "ghost"),
              }
            : {
                main: { label: "Add and sign in", onPress: NOTHING },
                onNotNow: NOTHING,
                action:
                  state === "signing"
                    ? quiet("Open it again")
                    : state === "failed"
                      ? quiet("Sign in again")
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
  ["waiting", "Needs you"],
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
  revealed: { kind: "done", words: "Only on your screen · recorded", told: null },
  hidden: { kind: "done", words: "Revealed to Ada at 15:32 · hidden again", told: null },
  othersToAnswer: {
    kind: "othersToAnswer",
    words: authorityWords("Only people with production access can reveal this.", CAN_REVEAL),
  },
};

function Reveal() {
  const [state, setState] = useState<RevealState>("waiting");
  const askWhom = askWhomWords(CAN_REVEAL);
  return (
    <Specimen
      chips={<States label="Reveal" onChange={setState} states={REVEAL_STATES} value={state} />}
      name="Reveal"
    >
      <Card
        note="Only on your screen"
        footer={{
          main: { label: "Reveal production value", onPress: () => setState("confirm") },
          onNotNow: NOTHING,
          action:
            state === "revealed"
              ? quiet("Hide", "ghost")
              : state === "hidden"
                ? quiet("Reveal again")
                : state === "othersToAnswer" && askWhom !== null
                  ? quiet(askWhom)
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

const STOPPED_STATES = [
  ["stopped-refused", "Stopped: GitHub refuses the push"],
  ["stopped-archived", "Stopped: archived on GitHub"],
  ["silent", "GitHub doesn't answer"],
] as const;
const CHOOSE_STATES = [
  ["open", "Needs you"],
  ["branch", "Needs you: a branch named"],
  ["private", "Needs you: private, the app reaches it"],
  ["private-unreached", "Needs you: private, the app can't reach it"],
  ["private-unknown", "Needs you: private, the app unread"],
  ["pending", "Working"],
  ["keep-refused", "Keep in Mate refused"],
  ["copying", "Bringing the code in"],
  ["paused", "Paused: mains differ"],
  ...STOPPED_STATES,
  ["connected", "Kept on GitHub"],
  ["not-connected", "Picked GitHub, not connected now"],
  ["untold", "Kept on GitHub, the Mate didn't hear it"],
  ["follow-failed", "Keep in Mate: HQ couldn't bring the code in"],
  ["member", "A member: public"],
  ["member-private", "A member: private"],
  ["member-refused", "A member: HQ can't tell they may read it"],
  ["member-reads", "A member who only reads the project"],
  ["declined", "Kept in Mate"],
  ["member-kept", "A member: kept in Mate"],
  ["owner-reads", "An Owner reads a member's conversation"],
  ["closed", "Replaced"],
] as const;
type ChooseState = (typeof CHOOSE_STATES)[number][0];
const ORIGIN = {
  url: "https://github.com/acme/shop",
  repo: "appdev",
  reason: "So my changes open on GitHub where your team reviews them.",
};
// The branch an ask named, read through the card's own path from the engine's record.
const BRANCH_REF = originAskGroup(
  originAsksFromKey(
    originAsksKey([
      { requestId: "branch", ...ORIGIN, ref: "release/2.1", state: "open", answer: null },
    ]),
  ),
).ask.ref;

// HQ's record of a connection whose first copy GitHub holds back, read through the card's own path.
const STOPPED: Partial<Record<ChooseState, Partial<NonNullable<RepoListEntry["remote"]>>>> = {
  "stopped-refused": { pauseReason: "main_refused" },
  "stopped-archived": { githubState: "archived", invalidSince: "2026-12-12T15:00:00Z" },
  silent: { pauseReason: "github_unreachable" },
};
const STOPPED_NOW = Date.parse("2026-12-12T16:00:00Z");
const connectedEntry = (
  { repo, url }: { readonly repo: string; readonly url: string },
  facts: Partial<NonNullable<RepoListEntry["remote"]>>,
): RepoListEntry => ({
  role: "project",
  name: repo,
  mainHead: null,
  updatedAt: "2026-12-12T14:00:00Z",
  main: { branch: "main", head: null, movedAt: null, movedBy: null },
  mirror: { syncedAt: null, divergedSince: null },
  remote: {
    url,
    repositoryId: null,
    keptAt: "2026-12-12T14:00:00Z",
    keptBy: "u-ada",
    expiresAt: null,
    invalidSince: null,
    via: "app",
    githubAppId: 41,
    ...facts,
  },
});

// The press began a while ago: its line counts from here.
const PRESSED_AT = new Date(Date.now() - 12_000).toISOString();
const CHOOSE_PRIVATE = new Set<ChooseState>([
  "private",
  "private-unreached",
  "private-unknown",
  "member-private",
  "member-refused",
  "owner-reads",
]);
const CHOOSE_MEMBER = new Set<ChooseState>([
  "member",
  "member-private",
  "member-refused",
  "member-reads",
]);

function Choose() {
  const [state, setState] = useState<ChooseState>(
    CHOOSE_STATES.find(([each]) => each === params.get("choose"))?.[0] ?? "open",
  );
  return (
    <Specimen
      chips={<States label="Choose" onChange={setState} states={CHOOSE_STATES} value={state} />}
      name="Choose: where the code is kept"
    >
      <ConversationWatchContext value={state === "owner-reads"}>
        <OriginAskCard
          ask={
            state === "branch" && BRANCH_REF !== undefined ? { ...ORIGIN, ref: BRANCH_REF } : ORIGIN
          }
          github={{
            apps:
              state === "private-unreached"
                ? { kind: "ready", apps: MIRROR_READY.apps, installations: [] }
                : state === "private-unknown" || state === "keep-refused"
                  ? null
                  : MIRROR_APPS,
            viewerId: "u-ada",
            organization: "Acme",
            repos: [],
            mountable: true,
            refusal: undefined,
            checking: false,
            installing: { kind: "idle" },
            unreadable: undefined,
            projectNameOf: () => undefined,
            press: { kind: "none" },
            onMount: async () => null,
            onCheckAgain: NOTHING,
            onOpenAutomation: NOTHING,
            admin: false,
            onInstall: NOTHING,
            onMake: NOTHING,
          }}
          mateName={MATE}
          member={CHOOSE_MEMBER.has(state)}
          keeps={state !== "member-reads"}
          readerPresses={state === "owner-reads"}
          onAnswer={async () =>
            state === "keep-refused" ? remoteRefusalWords({ reason: "origin_unreadable" }) : null
          }
          settings="app-shop"
          changeable={state !== "member-kept"}
          untold={
            state === "untold"
              ? { words: "Juno didn't hear that its code is kept on GitHub.", onAgain: NOTHING }
              : undefined
          }
          notBrought={
            state === "follow-failed"
              ? originNotBrought([{ repo: "shop", code: "github_unavailable" }], 1)
              : state === "member-refused" || state === "owner-reads"
                ? originNotBrought(
                    [{ repo: "shop", code: "origin_needs_admin" }],
                    1,
                    state === "owner-reads",
                  )
                : undefined
          }
          visibility={CHOOSE_PRIVATE.has(state) || state === "keep-refused" ? "hidden" : "public"}
          reach={
            state === "private"
              ? "reached"
              : state === "private-unreached"
                ? "not-reached"
                : "unknown"
          }
          state={originAskState({
            state:
              state === "connected" || state === "declined" || state === "closed"
                ? state
                : state === "member-kept"
                  ? "declined"
                  : state === "not-connected"
                    ? "connected"
                    : "open",
            pending: null,
            bringing:
              state === "pending" ? { kind: "running", since: PRESSED_AT } : { kind: "none" },
            outcome:
              STOPPED[state] !== undefined
                ? originOutcome(ORIGIN, [connectedEntry(ORIGIN, STOPPED[state])], STOPPED_NOW)
                : state === "copying" || state === "paused"
                  ? { kind: state }
                  : state === "untold" || state === "connected"
                    ? { kind: "copied" }
                    : { kind: "mounting" },
            url: ORIGIN.url,
            mateName: MATE,
            by:
              state === "connected" ||
              state === "not-connected" ||
              state === "declined" ||
              state === "member-kept"
                ? "Ada"
                : null,
            at:
              state === "connected" ||
              state === "not-connected" ||
              state === "declined" ||
              state === "member-kept"
                ? "15:44"
                : null,
          })}
        />
      </ConversationWatchContext>
    </Specimen>
  );
}

// ── connect a repository to GitHub (the mirror ask itself) ───────────────────────────────────

const MIRROR_STATES = [
  ["waiting", "Needs you"],
  ["working", "Working"],
  ["done", "Done"],
  ["copying", "Pushing main"],
  ["refused", "GitHub refuses the push"],
  ["stopped", "Done: GitHub refuses the push"],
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

const MIRROR_READY = {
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
        {
          id: 1,
          fullName: "acme/shop",
          private: true,
          defaultBranch: "main",
          usedBy: null,
          archived: false,
        },
        {
          id: 2,
          fullName: "acme/api",
          private: true,
          defaultBranch: "main",
          usedBy: { application: "app-store", repo: "api", githubAppId: 41 },
          archived: false,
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
        {
          id: 3,
          fullName: "octo-org/site",
          private: false,
          defaultBranch: "main",
          usedBy: null,
          archived: false,
        },
      ],
    },
  ],
} satisfies GitMirrorApps;
const MIRROR_APPS: GitMirrorApps = MIRROR_READY;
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
          archived: false,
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

// ── the Keep the code on GitHub sheet, over the page (`?sheet=`) ──────────────────────────────

const SHEET_STATES = [
  "reading",
  "ready",
  "not-reached",
  "not-reached-installed",
  "not-reached-member",
  "make",
  "ask",
  "unanswered",
  "no-app",
  "no-app-member",
  "waiting",
  "unsealed",
  "refused",
  "unknown",
  "taken",
  "mounted",
  "reading-hq",
  "unreadable",
  "checking",
  "opening",
  "trip-refused",
  "connecting",
  "requested",
  "suspended",
  "archived",
  "used",
  "not-reached-waiting",
  "back-ready",
  "keep-not-reached",
  "back-keep",
] as const;
type SheetState = (typeof SHEET_STATES)[number];
/** A repository on a person's own GitHub account that no installation reaches. */
const PERSONAL = { url: "https://github.com/ada-lee/notes", repo: "appdev" };
type ReadyApps = Extract<GitMirrorApps, { readonly kind: "ready" }>;
const ACME_APP: GitMirrorAppEntry = MIRROR_READY.apps[0]!;
/** The organization's app installed on ada-lee, reaching another repository of hers. */
const ADA_INSTALLED: ReadyApps = {
  ...MIRROR_READY,
  installations: [
    ...MIRROR_READY.installations,
    {
      installationId: 7003,
      appId: 41,
      account: "ada-lee",
      accountType: "User",
      standing: "accepted",
      addedBy: "u-ada",
      manageUrl: "https://github.com/settings/installations/7003",
      createsRepositories: false,
      repositories: [
        {
          id: 5,
          fullName: "ada-lee/blog",
          private: false,
          defaultBranch: "main",
          usedBy: null,
          archived: false,
        },
      ],
    },
  ],
};
const ADA_WAITING: ReadyApps = {
  ...MIRROR_READY,
  installations: [
    ...MIRROR_READY.installations,
    {
      installationId: 7004,
      appId: 41,
      account: "ada-lee",
      accountType: "User",
      standing: "waiting",
      addedBy: "u-ada",
      manageUrl: "https://github.com/settings/installations/7004",
      createsRepositories: false,
      repositories: [
        {
          id: 6,
          fullName: "ada-lee/notes",
          private: true,
          defaultBranch: "main",
          usedBy: null,
          archived: false,
        },
      ],
    },
  ],
};
const SHEET_REPOS: ReadonlyArray<RepoListEntry> = [];

function sheetProps(asked: SheetState): Parameters<typeof OriginGithubSheet>[0] {
  // Keep the code in Mate of a private repository the app can't see yet: GitHub's step first (D7).
  const pick = asked === "keep-not-reached" || asked === "back-keep" ? "declined" : "connected";
  const state: SheetState =
    asked === "keep-not-reached" ? "not-reached" : asked === "back-keep" ? "back-ready" : asked;
  const member = state === "not-reached-member" || state === "ask" || state === "no-app-member";
  const onAda = (standing: "accepted" | "waiting" | "suspended") =>
    ({
      ...ADA_INSTALLED,
      installations: ADA_INSTALLED.installations.map((each) =>
        each.installationId === 7003 ? { ...each, standing } : each,
      ),
    }) satisfies GitMirrorApps;
  const seen = (repository: Record<string, unknown>) =>
    ({
      ...MIRROR_READY,
      installations: MIRROR_READY.installations.map((each, index) =>
        index === 0
          ? {
              ...each,
              repositories: each.repositories.map((one) =>
                one.fullName === "acme/shop" ? { ...one, ...repository } : one,
              ),
            }
          : each,
      ),
    }) as GitMirrorApps;
  const extra: GitMirrorApps | null | undefined =
    state === "reading-hq" || state === "unreadable"
      ? MIRROR_READY
      : state === "checking" || state === "opening" || state === "trip-refused"
        ? MIRROR_READY
        : state === "requested"
          ? MIRROR_READY
          : state === "suspended"
            ? onAda("suspended")
            : state === "not-reached-waiting"
              ? onAda("waiting")
              : state === "archived"
                ? seen({ archived: true })
                : state === "used"
                  ? seen({ usedBy: { application: "app-blog", repo: "web" } })
                  : state === "connecting"
                    ? MIRROR_READY
                    : undefined;
  const apps: GitMirrorApps | null =
    extra !== undefined
      ? extra
      : state === "reading"
        ? null
        : state === "ready" || state === "taken" || state === "mounted"
          ? MIRROR_READY
          : state === "not-reached-installed"
            ? ADA_INSTALLED
            : state === "not-reached-member"
              ? { ...MIRROR_READY, apps: [{ ...ACME_APP, installTrip: false }] }
              : state === "make" || state === "ask"
                ? MIRROR_APPS_ANOTHERS
                : state === "unanswered"
                  ? { ...MIRROR_READY, apps: [{ ...ACME_APP, unanswered: 1 }] }
                  : state === "no-app" || state === "no-app-member"
                    ? { kind: "ready", apps: [], installations: [] }
                    : state === "waiting"
                      ? ADA_WAITING
                      : state === "unsealed"
                        ? {
                            ...ADA_INSTALLED,
                            apps: [{ ...ACME_APP, setUpBy: null }],
                            installations: ADA_WAITING.installations.map((each) =>
                              each.installationId === 7004
                                ? { ...each, standing: "accepted" }
                                : each,
                            ),
                          }
                        : state === "unknown"
                          ? { kind: "unknown", words: "Mate is taking long to answer." }
                          : MIRROR_READY;
  const onAcme =
    state === "ready" ||
    state === "taken" ||
    state === "mounted" ||
    state === "connecting" ||
    state === "archived" ||
    state === "used" ||
    state === "back-ready";
  const ask = onAcme ? { url: ORIGIN.url, repo: ORIGIN.repo } : PERSONAL;
  const repos: ReadonlyArray<RepoListEntry> | undefined =
    state === "taken"
      ? [{ name: ask.repo, remote: { url: "https://gitlab.com/acme/shop.git" } } as never]
      : state === "mounted"
        ? [
            {
              name: ask.repo,
              remote: {
                url: "https://github.com/acme/shop.git",
                via: "app",
                githubAppId: 41,
                invalidSince: null,
              },
            } as never,
          ]
        : state === "reading-hq" || state === "unreadable"
          ? undefined
          : SHEET_REPOS;
  return {
    ask,
    mateName: MATE,
    apps,
    checking: state === "checking",
    installing:
      state === "opening"
        ? { kind: "working" }
        : state === "trip-refused"
          ? { kind: "refused", words: "GitHub didn't answer in time. Try again." }
          : { kind: "idle" },
    viewerId: "u-ada",
    organization: "Acme",
    repos,
    unreadable: state === "unreadable" ? "Mate is taking long to answer." : undefined,
    projectNameOf: (id) => (id === "app-blog" ? "Blog" : undefined),
    press:
      state === "connecting"
        ? {
            kind: "working",
            press: {
              kind: "connect",
              requestId: "r-1",
              target: "acme/shop",
              via: "app",
              appName: "Acme Mate",
              keptAt: null,
            },
          }
        : { kind: "none" },
    mountable: state !== "refused",
    refusal:
      state === "refused" ? "Only an Owner or Admin of Acme connects repositories." : undefined,
    // Back from GitHub: the carried press is under way, as it is until HQ's record answers.
    onMount: state === "back-ready" ? () => new Promise<never>(NOTHING) : async () => null,
    onCheckAgain: NOTHING,
    onOpenAutomation: NOTHING,
    admin: !member,
    onInstall: NOTHING,
    onMake: NOTHING,
    onClose: NOTHING,
    returned: state === "requested" ? "requested" : null,
    pressedTrip: state === "opening" || state === "trip-refused",
    carry: state === "back-ready",
    pick,
    onKeep: state === "back-ready" ? () => new Promise<never>(NOTHING) : async () => null,
  };
}

/** The sheet the origin card opens, in the state `?sheet=` names, over the page. */
function OriginSheetOver({ state }: { readonly state: SheetState }) {
  return (
    <Dialog onOpenChange={NOTHING} open>
      <DialogPopup className="max-w-lg" data-origin-github-sheet="">
        <OriginGithubSheet {...sheetProps(state)} />
      </DialogPopup>
    </Dialog>
  );
}
const SHEET = SHEET_STATES.find((each) => each === params.get("sheet"));

/** Where the picker stands while the card waits: the harness's own switch. */
const MIRROR_PICKS = [
  ["pick", "Pick a repository"],
  ["create", "Create one"],
  ["reading", "Reading GitHub"],
  ["none", "No account yet"],
  ["first", "First time for the organization"],
  ["member", "First time, not an Admin"],
  ["add", "Another account"],
] as const;
type MirrorPick = (typeof MIRROR_PICKS)[number][0];

function Mirror() {
  const [state, setState] = useState<MirrorState>(
    MIRROR_STATES.find(([each]) => each === params.get("connect"))?.[0] ?? "waiting",
  );
  const connected = state === "done" || state === "stopped";
  const entry = connectedEntry(
    { repo: MIRROR.repo, url: MIRROR.remote },
    state === "refused" || state === "stopped" ? { pauseReason: "main_refused" } : {},
  );
  const copy =
    connected || state === "refused" || state === "copying"
      ? mirrorCopy(MIRROR.repo, [entry], STOPPED_NOW)
      : null;
  const [pick, setPick] = useState<MirrorPick>("pick");
  const answered = connected || state === "notNow";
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
      name="Connect: a repository to GitHub"
    >
      <MirrorAskCard
        askId="mirror"
        mateName={MATE}
        onNotNow={NOTHING}
        onRetry={NOTHING}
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
                checking: false,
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
              initial={pick === "add" ? { step: "explain" } : {}}
              key={pick}
              rules={undefined}
              line={undefined}
              entry={{
                role: "project",
                name: MIRROR.repo,
                mainHead: null,
                updatedAt: "2026-11-09T10:00:00Z",
                main: { branch: "main", head: null, movedAt: null, movedBy: null },
              }}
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
        remoteUrl={copy?.url ?? null}
        repo={MIRROR.repo}
        settings="app-shop"
        state={mirrorAskState({
          state: connected
            ? "connected"
            : state === "notNow"
              ? "declined"
              : state === "replaced"
                ? "closed"
                : "open",
          pending: state === "working" ? "declined" : null,
          refusal: state === "failed" ? "The Mate did not take the answer." : null,
          copy,
          refused: state === "othersToAnswer" ? MIRROR_ASK_HELD : null,
          mateName: MATE,
          by: answered ? "Ada" : null,
          at: answered ? "12:20" : null,
        })}
      />
    </Specimen>
  );
}

// ── send one change to GitHub once ───────────────────────────────────────────────────────────

const SEND_STATES = [
  ["waiting", "Needs you"],
  ["reading", "Reading GitHub"],
  ["noAccount", "No GitHub account yet"],
  ["addAccount", "Add an account"],
  ["sending", "Sending"],
  ["done", "Done"],
  ["branchTaken", "Failed: branch taken"],
  ["ended", "Change merged meanwhile"],
  ["held", "Held for an Owner or Admin"],
  ["notNow", "Not now"],
] as const;
type SendState = (typeof SEND_STATES)[number][0];
const SEND = {
  repo: "shop",
  change: 13,
  branch: "mate/13-card-checkout",
  title: "Checkout takes cards",
  body: "Adds card payments to checkout.\n\n- A **Pay by card** step after the address\n- Receipts by email\n\nTried on the Preview with a test card.",
  repository: "acme/shop",
  reason: "You asked for this on acme/shop for their review.",
  pull: "https://github.com/acme/shop/pull/412",
};
const SEND_ACCOUNTS = pickerAccounts(MIRROR_READY, "u-ada", []);
const NO_FRESH: ReadonlySet<string> = new Set();

function Send() {
  const [state, setState] = useState<SendState>(
    SEND_STATES.find(([each]) => each === params.get("send"))?.[0] ?? "waiting",
  );
  const [branch, setBranch] = useState(SEND.branch);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const account =
    SEND_ACCOUNTS.find((each) => each.account === chosen) ??
    sendOpeningAccount(SEND_ACCOUNTS, SEND.repository, NO_FRESH);
  const rows = account === null ? [] : sendRepositories(account, SEND.repository, NO_FRESH);
  const card = githubSendAskState({
    state: state === "notNow" ? "declined" : state === "done" ? "sent" : "open",
    url: state === "done" ? SEND.pull : null,
    declining: false,
    answerRefused: null,
    send:
      state === "done"
        ? { state: "done", pullRequest: { number: 412, url: SEND.pull } }
        : state === "branchTaken"
          ? { state: "failed" }
          : null,
    sendRefused:
      state === "branchTaken"
        ? "That branch on GitHub holds work this change didn't put there, so nothing was sent. Choose another branch name and send again."
        : null,
    press: state === "sending" ? { kind: "working" } : null,
    changeState: state === "ended" ? "merged" : "open",
    adding: state === "addAccount",
    held: state === "held" ? GITHUB_SEND_HELD : null,
    apps: state === "reading" ? null : state === "noAccount" ? MIRROR_APPS_NONE : MIRROR_APPS,
    accounts: state === "noAccount" ? 0 : SEND_ACCOUNTS.length,
    change: SEND.change,
    mateName: MATE,
    by: state === "notNow" || state === "done" ? "Ada" : null,
    at: state === "notNow" || state === "done" ? "12:20" : null,
  });
  const shown = picked ?? rows.find((row) => row.suggested)?.repository.fullName ?? null;
  return (
    <Specimen
      chips={<States label="Send" onChange={setState} states={SEND_STATES} value={state} />}
      name="Send: one change to GitHub"
    >
      <GithubSendAskCard
        askId="github-send"
        body={SEND.body}
        branch={branch}
        card={card}
        change={SEND.change}
        choice={
          state === "reading" || state === "noAccount" ? null : (
            <GithubRepositoryChoice
              account={account}
              accounts={SEND_ACCOUNTS}
              addAccount={
                <Button onClick={() => setState("addAccount")} variant="ghost">
                  <PlusIcon aria-hidden="true" />
                  Add account
                </Button>
              }
              checkAgain={
                <InlineButton onClick={NOTHING} tone="muted">
                  Check again
                </InlineButton>
              }
              leaving={NOTHING}
              nameOf={(id) => PEOPLE[id]}
              onAccount={(next) => {
                setChosen(next);
                setPicked(null);
              }}
              onPick={(each, fullName) => {
                setChosen(each.account);
                setPicked(fullName);
              }}
              onSearch={NOTHING}
              picked={shown}
              rows={rows}
              search=""
            />
          )
        }
        key={state}
        mateName={MATE}
        onBranch={setBranch}
        onNotNow={NOTHING}
        onRetry={NOTHING}
        onSend={NOTHING}
        ready={shown !== null && branch.trim() !== ""}
        reason={SEND.reason}
        repo={SEND.repo}
        title={SEND.title}
        trip={
          state === "noAccount" || state === "addAccount"
            ? {
                actions: {
                  install: async () => false,
                  make: async () => false,
                  again: NOTHING,
                  checking: false,
                  leaving: NOTHING,
                },
                admin: true,
                apps: state === "noAccount" ? MIRROR_APPS_NONE : MIRROR_APPS,
                authority: null,
                installing: { kind: "idle" },
                onBack: state === "addAccount" ? () => setState("waiting") : null,
                orgName: "Acme",
                repo: SEND.repo,
                returned: null,
                usedApps: [],
                viewerId: "u-ada",
              }
            : null
        }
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

function OrganizationScope() {
  const [state, setState] = useState<ScopeState>("waiting");
  const onlyJuno = quiet(`Only ${MATE}`);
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
      name="An organization's proposal, narrowed"
    >
      <Card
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
        <AskFacts
          rows={[
            { label: "server", value: "sentry · mcp.sentry.dev/mcp" },
            { label: "signs in", value: "each Mate signs in itself" },
            { label: "reaches", value: "14 Mates in 9 projects" },
          ]}
        />
      </Card>
    </Specimen>
  );
}

const SCHEDULE_ASK = agentCard(
  "schedule-ask",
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
const SCHEDULE_REQUEST = scheduleAskRequest(SCHEDULE_ASK, "Europe/Prague", "p", "t");

type ScheduleAskState =
  | "ready"
  | "none"
  | "working"
  | "made"
  | "answered"
  | "stopped"
  | "created"
  | "deleted"
  | "refused"
  | "member"
  | "notNow";
const SCHEDULE_ASK_STATES: ReadonlyArray<readonly [ScheduleAskState, string]> = [
  ["ready", "Waiting"],
  ["none", "No automated Mates"],
  ["working", "Creating"],
  ["made", "Made"],
  ["answered", "Approved while editing"],
  ["stopped", "Stopped"],
  ["created", "Decision only"],
  ["deleted", "Deleted since"],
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

/** The schedule card. */
function ScheduleSetUp() {
  const [state, setState] = useState<ScheduleAskState>(
    () => SCHEDULE_ASK_STATES.find(([id]) => id === params.get("schedule"))?.[0] ?? "ready",
  );
  const [editing, setEditing] = useState(params.get("schedule") === "edit" || state === "answered");
  const listed = state === "made" || state === "stopped" || state === "answered";
  const schedule = {
    ...SCHEDULE_REQUEST,
    id: "s",
    nextAt: state === "stopped" ? null : "2027-01-04T02:00:00Z",
    ...(state === "stopped" ? stoppedSchedule : { stands: notYet }),
  };
  const controls = {
    read: {
      setting: {
        state: "known",
        held: listed ? [schedule] : [],
        stale: false,
        checking: false,
      },
      action: { kind: "idle" },
      revealed: null,
    },
    write: () => undefined,
    again: () => undefined,
  } as const;
  return (
    <Specimen
      chips={
        <States
          label="Schedule ask"
          onChange={(next) => {
            setState(next);
            if (next === "answered") setEditing(true);
          }}
          states={SCHEDULE_ASK_STATES}
          value={state}
        />
      }
      name="Schedule recurring work"
    >
      <ScheduleAskCardView
        admin={state !== "member"}
        ask={SCHEDULE_ASK}
        automatedMates={state === "none" ? 0 : 2}
        controls={controls}
        made={listed ? schedule : state === "deleted" || state === "created" ? state : undefined}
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
        <ScheduleFormSheet
          onClose={() => {
            setEditing(false);
          }}
        >
          <AppSchedulesView
            controls={controls}
            answeredBy={listed || state === "created" ? "An Owner or Admin" : undefined}
            initial={
              state === "deleted"
                ? { ...SCHEDULE_REQUEST, card: null }
                : state === "answered"
                  ? { ...SCHEDULE_REQUEST, brief: "Check major versions too." }
                  : SCHEDULE_REQUEST
            }
            name="Acme store"
          />
        </ScheduleFormSheet>
      ) : null}
    </Specimen>
  );
}

function Harness() {
  const state = params.get("state");
  const start = Object.entries(startAskFixtures).find(([key]) => key === state)?.[1];
  if (start !== undefined) {
    return (
      <div className="flex h-screen bg-background text-foreground" data-kit-state={`asks/${state}`}>
        <div
          className="hidden shrink-0 border-e border-border bg-sidebar md:block"
          style={{ width: MENU }}
        />
        <div className="min-w-0 flex-1 px-5 py-8">
          <div className="mx-auto w-full max-w-3xl">
            <StartAsk
              ask={start.ask}
              askId={start.ask.id}
              author={(id) => (id === "dana" ? "Dana" : "Ada")}
              choices={startAskRows(start.ask, start.changes)}
              clock={(iso) => iso.slice(11, 16)}
              mateName="Wren"
              notNow={{ sending: false, onPress: () => undefined }}
              onAnswer={() => undefined}
              standing={
                params.get("standing") === "notNow"
                  ? { kind: "notNow" }
                  : params.get("standing") === "answered"
                    ? { kind: "answered", answer: "main" }
                    : { kind: "open" }
              }
            />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-screen bg-background text-foreground">
      <div
        className="hidden shrink-0 border-e border-border bg-sidebar md:block"
        style={{ width: MENU }}
      />
      <div className="min-w-0 flex-1 overflow-y-auto px-5 py-8">
        <div className="mx-auto grid w-full max-w-3xl gap-10">
          <header className="grid gap-3">
            <h1 className="font-medium text-title">Mate Asks</h1>
          </header>
          <Approve />
          <Provide />
          <ProvideOwn />
          <ProvideElsewhere />
          <ProvideGenerated />
          <ProvidePlayed />
          <Connect />
          <Reveal />
          <Choose />
          <Mirror />
          <Send />
          <OrganizationScope />
          <ScheduleSetUp />
        </div>
        {SHEET === undefined ? null : <OriginSheetOver state={SHEET} />}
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
