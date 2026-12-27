/**
 * The chosen state patterns, each in every state it has: what the app draws when a place is on its
 * way, holds nothing, failed or waits on a long operation.
 */
import { waitingWords } from "@t3tools/client-runtime/data";
import { BoxIcon, InboxIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading, type LoadingShape } from "~/components/ui/loading";
import { Progress, type ProgressView } from "~/components/ui/progress";
import { StatusPage } from "~/components/ui/status-page";
import { ZeropsEnvironmentCreation } from "~/components/zerops/ZeropsEnvironmentCreation";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { Specimen, SpecimenGrid } from "../Specimen";
import { StateFrame } from "./StateFrame";

const MIN = 60_000;
const STEPS = [
  "Creating its project",
  "Starting its services",
  "Deploying it",
  "Giving it an address",
];

/** A state pattern's specimens. */
function Chosen({ children }: { readonly children: ReactNode }) {
  return <SpecimenGrid size="xl">{children}</SpecimenGrid>;
}

const SHAPES: ReadonlyArray<{ readonly shape: LoadingShape; readonly count: number }> = [
  { shape: "rows", count: 3 },
  { shape: "lines", count: 3 },
  { shape: "cards", count: 2 },
  { shape: "page", count: 3 },
  { shape: "line", count: 1 },
  { shape: "room", count: 1 },
];

/** One place's three quiet states, each a line where its few lines would stand. */
function QuietLines() {
  return (
    <div className="flex w-[440px] flex-col gap-3 rounded-card border p-4">
      <Loading label="Reading who has access" shape="words" />
      <EmptyState size="line">Nobody has access yet.</EmptyState>
      <Failure cause="Couldn’t read who has access to Production." size="line" />
    </div>
  );
}

export function ChosenLoading() {
  return (
    <Chosen>
      {SHAPES.map(({ shape, count }) => (
        <Specimen
          key={shape}
          label={`<Loading label="…" shape="${shape}"${shape === "room" ? "" : ` count={${count}}`} />`}
          source="apps/web/src/components/ui/loading.tsx"
        >
          <div className="w-[440px] rounded-card border p-4">
            <Loading count={count} label="Your projects" shape={shape} />
          </div>
        </Specimen>
      ))}
      <Specimen
        label='<Loading label="Comparing" shape="words" /> · the read said in one quiet line'
        source="apps/web/src/components/ui/loading.tsx"
      >
        <div className="w-[440px] rounded-card border p-4">
          <Loading label="Comparing" shape="words" />
        </div>
      </Specimen>
      <Specimen label="A place's three quiet lines: Loading words · EmptyState line · Failure line">
        <QuietLines />
      </Specimen>
      <Specimen
        label='<Loading label="…" quiet /> · unpainted for the hold, then in place'
        source="apps/web/src/components/ui/loading.tsx"
      >
        <div className="w-[440px] rounded-card border p-4">
          <Loading count={3} label="Your projects" quiet shape="rows" />
        </div>
      </Specimen>
    </Chosen>
  );
}

export function ChosenEmpty() {
  return (
    <Chosen>
      <Specimen
        label='<EmptyState size="line"> · a quiet sentence, no box and no mark'
        source="apps/web/src/components/ui/empty.tsx"
      >
        <div className="w-[440px] rounded-card border p-4">
          <EmptyState size="line">Nothing released yet.</EmptyState>
        </div>
      </Specimen>
      <Specimen label="A place's three quiet lines: Loading words · EmptyState line · Failure line">
        <QuietLines />
      </Specimen>
      <Specimen label='<EmptyState size="row">'>
        <div className="w-[440px] rounded-card border">
          <EmptyState mark={<InboxIcon />} size="row">
            No open ports on this service.
          </EmptyState>
        </div>
      </Specimen>
      <Specimen label='<EmptyState size="row" action={…}>'>
        <div className="w-[440px] rounded-card border">
          <EmptyState
            action={
              <Button size="sm" variant="secondary">
                Set up an environment
              </Button>
            }
            size="row"
          >
            No repository is declared for this project's services yet.
          </EmptyState>
        </div>
      </Specimen>
      <Specimen label='<EmptyState size="section" mark={…} action={…}>'>
        <div className="flex w-[440px] rounded-card border">
          <EmptyState
            action={
              <Button size="sm" variant="link">
                Show all projects
              </Button>
            }
            mark={<BoxIcon className="size-8 text-muted-foreground" />}
          >
            No Mate of yours yet. The projects where you have a Mate show up here.
          </EmptyState>
        </div>
      </Specimen>
      <Specimen label="<EmptyState title={…} mark={…} action={…}> · a panel that is all this state">
        <div className="flex w-[440px] rounded-card border">
          <EmptyState
            action={<Button size="sm">Set up a crew</Button>}
            mark={<BoxIcon className="size-8 text-muted-foreground" />}
            title="Give Fen a crew"
          >
            For a job too big for one conversation. A lead plans it, and crewmates build its parts
            side by side.
          </EmptyState>
        </div>
      </Specimen>
      <Specimen label='<EmptyState size="page">' span="row">
        <StateFrame size="page">
          <EmptyState mark={<BoxIcon className="size-10 text-muted-foreground" />} size="page">
            Nothing waits on you. A question from one of your Mates shows up here.
          </EmptyState>
        </StateFrame>
      </Specimen>
    </Chosen>
  );
}

/** A specimen that runs: its steps go by every few seconds, then it ends and starts again. */
function LiveProgress({ ending }: { readonly ending: "done" | "failed" }) {
  const nowMs = useSecondsNowMs(true);
  const [mountedAt] = useState(nowMs);
  // Each run: its steps three seconds apart, then its end held for four.
  const period = STEPS.length * 3000 + 4000;
  const startedAtMs = mountedAt + Math.floor((nowMs - mountedAt) / period) * period;
  const elapsed = nowMs - startedAtMs;
  const at = Math.min(STEPS.length - 1, Math.floor(elapsed / 3000));
  const over = elapsed >= STEPS.length * 3000;
  const view: ProgressView | undefined = !over
    ? undefined
    : ending === "done"
      ? { state: "done", result: "Cookbook is set up", action: <Button size="sm">Open</Button> }
      : {
          state: "failed",
          cause: "Giving it an address didn't finish. Zerops answered that the domain is taken.",
          action: <Button size="sm">Try again</Button>,
          details: "domainAlreadyInUse",
        };
  return (
    <Progress
      at={at}
      endedAtMs={over ? startedAtMs + STEPS.length * 3000 : null}
      estimateMs={15_000}
      identity={String(startedAtMs)}
      label="Setting up Cookbook"
      nowMs={nowMs}
      startedAtMs={startedAtMs}
      steps={STEPS}
      view={view}
    />
  );
}

/** A Stage's setup whose maker's sign-in ran out three minutes in. */
function WaitingSetup() {
  const [nowMs] = useState(() => Date.now());
  return (
    <ZeropsEnvironmentCreation
      kind="environment"
      name="Cookbook - stage"
      nowMs={nowMs}
      onContinue={() => {}}
      onDismiss={() => {}}
      phase="key_requested"
      standing={{
        kind: "waiting",
        id: "op-1",
        continueBy: "ada",
        yours: true,
        ...waitingWords("token_expired"),
      }}
      startedAtMs={nowMs - 3 * MIN}
    />
  );
}

function FixedProgress({
  at,
  seconds,
  estimateMs,
  view,
}: {
  readonly at: number;
  readonly seconds: number;
  readonly estimateMs: number | null;
  readonly view?: ProgressView;
}) {
  const nowMs = useSecondsNowMs(view === undefined);
  const [mountedAt] = useState(nowMs);
  const startedAtMs = mountedAt - seconds * 1000;
  return (
    <Progress
      at={at}
      endedAtMs={view === undefined ? null : mountedAt}
      estimateMs={estimateMs}
      label="Setting up Cookbook"
      nowMs={view === undefined ? nowMs : mountedAt}
      startedAtMs={startedAtMs}
      steps={STEPS}
      view={view}
    />
  );
}

export function ChosenProgress() {
  return (
    <Chosen>
      <Specimen
        label="<Progress /> · live: steps go by, then it is done"
        source="apps/web/src/components/ui/progress.tsx"
      >
        <div className="w-[480px]">
          <LiveProgress ending="done" />
        </div>
      </Specimen>
      <Specimen label="<Progress /> · live: steps go by, then it stops">
        <div className="w-[480px]">
          <LiveProgress ending="failed" />
        </div>
      </Specimen>
      <Specimen label="<Progress /> · inside its estimate">
        <div className="w-[480px]">
          <FixedProgress at={1} estimateMs={5 * MIN} seconds={80} />
        </div>
      </Specimen>
      <Specimen label="<Progress /> · past its estimate">
        <div className="w-[480px]">
          <FixedProgress at={2} estimateMs={2 * MIN} seconds={4 * 60 + 44} />
        </div>
      </Specimen>
      <Specimen label="<Progress /> · no measured estimate">
        <div className="w-[480px]">
          <FixedProgress at={0} estimateMs={null} seconds={5} />
        </div>
      </Specimen>
      <Specimen
        label='<Progress view={{ state: "waiting" }} /> · a setup waits for its maker'
        source="apps/web/src/components/zerops/ZeropsEnvironmentCreation.tsx"
      >
        <div className="w-[440px]">
          <WaitingSetup />
        </div>
      </Specimen>
      <Specimen label='<Progress view={{ state: "done" }} />'>
        <div className="w-[480px]">
          <FixedProgress
            at={3}
            estimateMs={5 * MIN}
            seconds={262}
            view={{ state: "done", result: "Mate is ready for Acme" }}
          />
        </div>
      </Specimen>
      <Specimen label='<Progress view={{ state: "failed" }} />'>
        <div className="w-[480px]">
          <FixedProgress
            at={2}
            estimateMs={5 * MIN}
            seconds={151}
            view={{
              state: "failed",
              cause: "Deploying it stopped. Its build log in Platform says why.",
              action: <Button size="sm">Try again</Button>,
              details: "Process 4f2a… ended FAILED: build step exited 1",
            }}
          />
        </div>
      </Specimen>
      <Specimen
        label="<StatusPage> + <Progress /> · a whole page waiting"
        source="apps/web/src/components/ui/status-page.tsx"
        span="row"
      >
        <StateFrame size="page">
          <StatusPage title="Setting up Mate for Acme">
            <p className="m-0">It takes about 5 minutes. Keep this tab open while it runs.</p>
            <div className="mt-3 w-full text-left">
              <FixedProgress at={2} estimateMs={5 * MIN} seconds={130} />
            </div>
          </StatusPage>
        </StateFrame>
      </Specimen>
    </Chosen>
  );
}

/** A page failure whose Details open in place: the title above them never moves. */
export function ChosenFailure() {
  return (
    <Chosen>
      <Specimen
        label="<Failure cause action details />"
        source="apps/web/src/components/ui/failure.tsx"
      >
        <div className="w-[480px]">
          <Failure
            action={
              <Button size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause="Couldn't read the project's people."
            details="HQ answered 502 Bad Gateway."
          />
        </div>
      </Specimen>
      <Specimen label="<Failure cause /> · nothing here can fix it">
        <div className="w-[480px]">
          <Failure cause="Zerops didn't let you read their project access." />
        </div>
      </Specimen>
      <Specimen label="A place's three quiet lines: Loading words · EmptyState line · Failure line">
        <QuietLines />
      </Specimen>
      <Specimen label='<Failure size="line" cause /> · an action refused where it stands'>
        <div className="w-[480px]">
          <Failure
            cause="Only an organization owner can change an owner's or admin's access."
            role="alert"
            size="line"
          />
        </div>
      </Specimen>
      <Specimen
        label={'<Failure size="line" cause action details>why</Failure> · a row\'s refusal, whole'}
      >
        <div className="w-[480px]">
          <Failure
            action={<InlineButton tone="destructive">Delete</InlineButton>}
            cause="The invitation to marie.cerna@example.com was withdrawn, but Zerops didn't send it again."
            details={
              '{\n  "step": "invite",\n  "code": "tooManyInvitations",\n  "origin": "zerops",\n  "zerops": { "words": "The invitation could not be sent." }\n}'
            }
            role="alert"
            size="line"
          >
            Zerops refused: The invitation could not be sent.
          </Failure>
        </div>
      </Specimen>
      <Specimen label='<Failure size="page" …> · open Details: nothing above moves' span="row">
        <StateFrame size="page">
          <Failure
            action={
              <>
                <Button>Add credit</Button>
                <Button variant="ghost">Remove</Button>
              </>
            }
            cause="Cookbook needs credit first."
            details="projectLimitReached: the organization has used its one free project."
            mark={<BoxIcon className="size-12 text-muted-foreground" />}
            size="page"
          >
            Zerops gives each organization one project for free. Add credit and it picks up from
            here. Nothing was charged.
          </Failure>
        </StateFrame>
      </Specimen>
    </Chosen>
  );
}
