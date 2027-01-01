/** Renders the deletion review and HQ's running or stopped operation. */
import { BoxIcon, GitBranchIcon, GlobeIcon } from "lucide-react";
import { mateServicesRead, orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { NO_MATE_ROWS, rowTint } from "~/zerops/mateRowFallback";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useCanGoBack, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import {
  appEnvironments,
  hqOperationOf,
  shownHqMateIdentitiesAtom,
  type AppEnvironmentsRead,
} from "@t3tools/client-runtime/data";
import {
  projectRepositories,
  type ProjectRepositories,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { birthFaceOf, HqError } from "@t3tools/client-runtime/zerops/hq";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useProjection } from "~/zerops/accountData";
import { pressOn, pressWhy, UNREAD_PRESS, type ProjectPress } from "@t3tools/client-runtime/data";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useAppBirths } from "~/zerops/sharedBirths";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useCandidateHolding, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useOfficialHq } from "~/zerops/accountHq";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { ProjectPagePill } from "./ProjectPagePill";
import { useProjectName } from "~/zerops/projectDoor";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Fact, Facts } from "~/components/ui/facts";
import { Failure } from "~/components/ui/failure";
import { ZeropsReadFailure } from "./ZeropsReadFailure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { SlideConfirm } from "~/components/ui/slide-confirm";
import { StepNumber, type StepNumberState } from "~/components/ui/step-number";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { tellKept } from "./mateActions/useMateActions";
import type { MateTintId } from "@t3tools/shared/brand";
import { MateFace } from "./primitives";
import {
  applicationHoldings,
  chooseDeletionFate,
  deletionAnswered,
  deletionAskedAgain,
  deletionPageMate,
  deletionPageState,
  deletionPageWords,
  deletionPlanView,
  deletionReadFault,
  deletionProjectOf,
  deletionReturn,
  deletionReviewFor,
  deletionStandingWords,
  deletionHoldPasses,
  deletionUnanswered,
  deletionWaitingPerson,
  FATE_WORDS,
  partStateWords,
  type ApplicationHoldings,
  type DeletionBecomes,
  type DeletionPart,
  type DeletionReturn,
  type DeletionReview,
  type DeletionRow,
} from "./deletion.logic";
import {
  deleteMateServiceCount,
  landingAfterProjectDelete,
  MATE_DELETING_WORD,
} from "./ZeropsDeleteMateDialog.logic";
import { ZeropsConfirmName } from "./ZeropsConfirmName";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";

const PART_STEP: Readonly<Record<DeletionPart["state"], StepNumberState>> = {
  gone: "done",
  deleting: "busy",
  pending: "todo",
  stopped: "attention",
  here: "todo",
};
const NO_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});
const SERVICES_UNREAD = Atom.make(false);
const UNANSWERED = Atom.make<ProjectPress>(UNREAD_PRESS);

const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

/** What the person confirmed, as HQ's plan said it. */
export interface DeletionPress {
  readonly plan: NonNullable<DeletionReview["plan"]>;
  readonly start: NonNullable<ReturnType<typeof deletionPlanView>["start"]>;
  readonly becomes: DeletionBecomes;
}

export function ZeropsDeletionPage({
  state,
  mate,
  mateNames,
  tintOf,
  holdings,
  review,
  onReview,
  pending,
  error,
  held,
  waiting,
  canGoBack,
  onReturn,
  onCancel,
  onConfirm,
  onAgain,
  back,
}: {
  readonly state: ReturnType<typeof deletionPageState>;
  /** The Mate the page was opened from, which the project's deletion names; absent: none. */
  readonly mate?:
    | {
        readonly projectId: string;
        readonly name: string;
        readonly services: number | undefined;
      }
    | undefined;
  /** Each Mate's name by its project id, as its row names it. */
  readonly mateNames: Parameters<typeof deletionPlanView>[0]["mateNames"];
  /** Each Mate's tint by its row id, as every surface draws it. */
  readonly tintOf: (id: string) => MateTintId;
  readonly holdings: ApplicationHoldings;
  /** The deletion as the person reviews it; absent where the page shows no form. */
  readonly review: DeletionReview | undefined;
  readonly onReview: (change: (held: DeletionReview) => DeletionReview) => void;
  readonly pending: boolean;
  /** Why the last press did not start; `null` where it did not fail. */
  readonly error: string | null;
  /** HQ's reason for holding Delete. */
  readonly held?: string | undefined;
  readonly waiting?:
    | {
        /** Whom it waits for, as `deletionWaitingPerson` says it. */
        readonly person: string;
        readonly press: string;
        readonly onContinue?: () => void;
        readonly onEnd?: () => void;
      }
    | undefined;
  /** Whether there is a page before this one to go back to. */
  readonly canGoBack: boolean;
  /** The gone or refused page's one button, to the place `deletionReturn` names. */
  readonly onReturn: (to: DeletionReturn["to"]) => void;
  readonly onCancel: () => void;
  /** The press: HQ's plan with its basis and the choices it answers, and what becomes of the project. */
  readonly onConfirm: (press: DeletionPress) => void;
  readonly onAgain: () => void;
  /** Its way back to the project's page, over its title, as a part of the project's page has it. */
  readonly back?: ReactNode;
}) {
  const page = deletionPageWords("project" in state ? state.project.name : "");
  if (state.kind === "reading") return <Loading label={page.reading} shape="words" />;
  if (state.kind === "gone" || state.kind === "refused") {
    const away = deletionReturn({ gone: state.kind === "gone", canGoBack });
    return (
      <>
        <PageHeader
          title={state.kind === "gone" ? page.gone : page.title}
          line={state.kind === "refused" ? state.line : undefined}
        />
        <div>
          <Button onClick={() => onReturn(away.to)} type="button" variant="secondary">
            {away.label}
          </Button>
        </div>
      </>
    );
  }
  const { project, offer } = state;

  if (offer.kind === "standing") {
    const standing = deletionStandingWords(project, offer.deletion);
    return (
      <div className="contents" data-zerops-surface="delete-page-standing">
        <PageHeader
          line={standing.failed || waiting !== undefined ? undefined : standing.line}
          title={standing.failed ? page.title : page.runningTitle}
          trail={back}
        />
        <div className="flex flex-col gap-6">
          {standing.failed ? (
            <Failure
              action={
                standing.again ? (
                  <Button onClick={onAgain} size="sm" type="button" variant="destructive">
                    {page.again}
                  </Button>
                ) : undefined
              }
              cause={standing.line}
              details={standing.details ?? undefined}
              role="alert"
              size="line"
            >
              {standing.who}
            </Failure>
          ) : waiting !== undefined ? (
            <Alert surface="tint" variant="warning">
              <AlertTitle>
                {standing.line} · {page.waitingFor} {waiting.person}
              </AlertTitle>
              {offer.deletion.kind === "waiting" && offer.deletion.yours ? (
                <AlertDescription>{offer.deletion.line}</AlertDescription>
              ) : null}
              {waiting.onContinue === undefined && waiting.onEnd === undefined ? null : (
                <AlertAction>
                  {waiting.onEnd === undefined ? null : (
                    <ZeropsOperationEnd
                      disabled={pending}
                      kind="app_deletion"
                      name={project.name}
                      onEnd={waiting.onEnd}
                    />
                  )}
                  {waiting.onContinue === undefined ? null : (
                    <Button disabled={pending} onClick={waiting.onContinue} size="sm" type="button">
                      {waiting.press}
                    </Button>
                  )}
                </AlertAction>
              )}
            </Alert>
          ) : (
            <Text render={<p />} variant="description">
              {page.running}
            </Text>
          )}
          {error === null ? null : <Failure cause={error} role="alert" size="line" />}
          <Card variant="flat">
            <List>
              {standing.parts.map((part, index) => (
                <Row
                  key={`${part.part}:${part.label}`}
                  lead={<StepNumber n={index + 1} state={PART_STEP[part.state]} />}
                  meta={partStateWords(part)}
                  size="sm"
                  title={part.label}
                />
              ))}
            </List>
          </Card>
        </div>
      </div>
    );
  }

  const failed =
    state.kind !== "form" || state.failedDeletion === undefined
      ? undefined
      : deletionStandingWords(project, state.failedDeletion);
  const plan = review?.plan;
  const readFault = review === undefined ? null : deletionReadFault(review);
  const view =
    review === undefined || plan === undefined
      ? undefined
      : deletionPlanView({ project, plan, review, mate, mateNames, holdings });
  const renderRow = (row: DeletionRow) => (
    <div key={row.key} data-zerops-surface="delete-page-part">
      <Row
        badges={row.badge === row.title ? undefined : <Badge>{row.badge}</Badge>}
        control={
          row.may.length === 0 ? undefined : (
            <ToggleGroup
              aria-label={row.title}
              disabled={pending}
              value={[row.picked]}
              onValueChange={(value) => {
                const fate = row.may.find((each) => each === value[0]);
                if (fate !== undefined) onReview((held) => chooseDeletionFate(held, row, fate));
              }}
            >
              {[...row.may]
                .sort((a, b) => Number(a === "stays") - Number(b === "stays"))
                .map((fate) => (
                  <Toggle key={fate} value={fate}>
                    {FATE_WORDS[fate]}
                  </Toggle>
                ))}
            </ToggleGroup>
          )
        }
        meta={
          row.may.length > 0 ? undefined : (
            <Badge dot tone={row.fate === "goes" ? "danger" : "success"}>
              {FATE_WORDS[row.fate]}
            </Badge>
          )
        }
        lead={
          row.face !== undefined ? (
            <MateFace size={32} state="idle" tint={tintOf(row.face)} />
          ) : (
            <LogoTile>
              {row.part === "stage" ? (
                <BoxIcon />
              ) : row.part === "repo" || row.part === "setup" ? (
                <GitBranchIcon />
              ) : (
                <GlobeIcon />
              )}
            </LogoTile>
          )
        }
        line={row.line}
        lineWraps
        title={row.title}
      />
      {row.slide === undefined ? null : (
        <div className="flex flex-col gap-3 ps-14 pe-4 pb-4">
          {row.warning === undefined ? null : (
            <Text render={<p />} variant="description">
              {row.warning}
            </Text>
          )}
          <SlideConfirm
            label={row.slide.label}
            words={row.slide.words}
            confirmedLabel={row.slide.confirmedLabel}
            confirmed={row.slide.confirmed}
            locked={pending}
            onConfirmedChange={(confirmed) => {
              const says = confirmed ? (row.slide?.says ?? "") : "";
              onReview((held) => ({ ...held, slid: { ...held.slid, [row.key]: says } }));
            }}
          />
        </div>
      )}
    </div>
  );
  const mates = view?.rows.filter((row) => row.face !== undefined) ?? [];
  const code = view?.rows.filter((row) => row.part === "repo" || row.part === "setup") ?? [];
  const parts = view?.rows.filter((row) => !mates.includes(row) && !code.includes(row)) ?? [];
  const press =
    view?.start === undefined || plan === undefined || pending || held !== undefined
      ? undefined
      : { plan, start: view.start, becomes: view.becomes };
  const lines = (said: ReadonlyArray<string>) =>
    said.map((line) => (
      <span className="block" key={line}>
        {line}
      </span>
    ));
  return (
    <div className="contents" data-zerops-surface="delete-page-form">
      <PageHeader line={page.line} title={page.title} trail={back} />
      {held === undefined ? null : (
        <Text data-zerops-surface="delete-held" render={<p />} role="status" variant="remark">
          {held}
        </Text>
      )}
      {failed === undefined ? null : (
        <Failure
          cause={failed.line}
          details={failed.details ?? undefined}
          role="alert"
          size="line"
        />
      )}
      {review?.moved === true ? (
        <Alert data-zerops-surface="delete-moved" surface="tint" variant="warning">
          <AlertTitle>{page.moved}</AlertTitle>
        </Alert>
      ) : null}
      {readFault === null ? null : (
        <ZeropsReadFailure
          action="Read again"
          again={() => onReview((held) => deletionAskedAgain(held))}
          reason={readFault}
        />
      )}
      {view === undefined ? (
        review?.failure == null ? (
          <Loading label={page.holdingsReading} shape="words" />
        ) : null
      ) : (
        <>
          {mates.length === 0 ? null : (
            <Section title="Mates">
              <Card variant="flat">
                <List>{mates.map(renderRow)}</List>
              </Card>
            </Section>
          )}
          <Section title="Project parts">
            {parts.length === 0 ? (
              <Text render={<p />} variant="description">
                {page.nothing}
              </Text>
            ) : (
              <Card variant="flat">
                <List>{parts.map(renderRow)}</List>
              </Card>
            )}
          </Section>
          {code.length === 0 ? null : (
            <Section title="Code">
              <Card variant="flat">
                <List>{code.map(renderRow)}</List>
              </Card>
            </Section>
          )}
          <Section title="Confirm">
            <div className="flex flex-col gap-5">
              <Text render={<p />} variant="description">
                {view.offered ? `${view.summary} ${view.becomes.line}` : view.summary}
              </Text>
              {view.offered ? (
                <Card size="md" variant="inset">
                  <Facts>
                    <Fact label={page.goes}>
                      {view.goes.length === 0 ? "Nothing" : lines(view.goes)}
                    </Fact>
                    {view.letGo.length === 0 ? null : (
                      <Fact label={page.letGo}>{lines(view.letGo)}</Fact>
                    )}
                    <Fact label={page.stays}>{lines(view.stays)}</Fact>
                  </Facts>
                </Card>
              ) : null}
              <Card size="md" variant="flat">
                <ZeropsConfirmName
                  hold={view.missing ?? held ?? null}
                  name={project.name}
                  onTyped={(projectName) => onReview((held) => ({ ...held, projectName }))}
                  pending={pending}
                  subject="project"
                  typed={review?.projectName ?? ""}
                />
                {error === null ? null : <Failure cause={error} role="alert" size="line" />}
                <div className="flex items-center justify-end gap-3">
                  <Button onClick={onCancel} type="button" variant="ghost">
                    {page.cancel}
                  </Button>
                  <Button
                    aria-busy={pending || undefined}
                    data-zerops-surface="delete-page-confirm"
                    disabled={press === undefined}
                    onClick={() => {
                      if (press !== undefined) onConfirm(press);
                    }}
                    type="button"
                    variant={press === undefined ? "secondary" : "destructive"}
                  >
                    {pending ? MATE_DELETING_WORD : page.submit}
                  </Button>
                </div>
              </Card>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

/** How soon HQ is asked again about a hold that passes. */
const HOLD_ASKED_AGAIN_MS = 4_000;

/**
 * The person's review of the deletion, answered by HQ: its plan of exactly their choices, asked
 * again whenever they change one or the project's `facts` do. `form` names the form on the page.
 */
function useDeletionReview(appId: string, form: string | undefined, facts: string) {
  const api = useOfficialHq()?.api;
  const [held, setHeld] = useState<DeletionReview>();
  const review =
    form === undefined ? undefined : deletionReviewFor(held, `${appId}:${form}`, facts);
  if (review !== undefined && review !== held) setHeld(review);
  const onReview = (change: (held: DeletionReview) => DeletionReview) =>
    setHeld((now) => (now === undefined ? now : change(now)));
  const ask = review?.ask;
  const choices = review?.choices;
  useEffect(() => {
    if (api === undefined || ask === undefined || choices === undefined) return;
    const reading = new AbortController();
    const said = (change: (held: DeletionReview) => DeletionReview) => {
      if (!reading.signal.aborted) setHeld((now) => (now === undefined ? now : change(now)));
    };
    api.deletionPlan(appId, choices, reading.signal).then(
      (plan) => said((now) => deletionAnswered(now, ask, plan)),
      (cause: unknown) =>
        said((now) =>
          deletionUnanswered(now, ask, {
            invalid: cause instanceof HqError && cause.code === "invalid",
            words: zeropsErrorMessage(cause),
          }),
        ),
    );
    return () => reading.abort();
    // One question a number: the choices are those it was asked with.
  }, [api, appId, ask]);
  const passes = deletionHoldPasses(review);
  useEffect(() => {
    if (!passes) return;
    const timer = setTimeout(
      () => setHeld((now) => (now === undefined ? now : deletionAskedAgain(now))),
      HOLD_ASKED_AGAIN_MS,
    );
    return () => clearTimeout(timer);
  }, [passes, ask]);
  return { review, onReview };
}

/** Reads the page's facts and writes only the operation the person presses. */
export function ZeropsDeletionPageContainer({
  appId,
  mateId: address,
}: {
  readonly appId: string;
  readonly mateId: string | undefined;
}) {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const projectName = useProjectName(appId);
  const operations = useAccountOperations();
  const { activeOrganization } = useZeropsSession();
  const orgId = activeOrganization?.id;
  const calledOf = useHqPersonNames(orgId);
  const mateRows = useProjection(orgMateRows, orgId ?? null, NO_MATE_ROWS);
  const structure = useHqStructure();
  const environmentRead = useProjection(
    appEnvironments,
    orgId === undefined ? null : { orgId, appId },
    NO_ENVIRONMENTS,
  );
  const deletion = hqOperationOf(useAtomValue(applicationOperationAtom(appId)), "app_deletion");
  const answer = useProjection(
    pressOn,
    orgId === undefined ? null : { orgId, appId, act: "app_deletion" },
    UNANSWERED,
  );
  const held = pressWhy(answer);
  const identities = useAtomValue(shownHqMateIdentitiesAtom);
  const { listing } = useZeropsCandidates();
  const candidates = heldCandidates(listing).rows;
  const births = useAppBirths(appId);
  const project = deletionProjectOf(structure, appId, deletion, environmentRead, births);
  const mateId = deletionPageMate({ project, address });
  const candidate = candidates.find((row) => row.project.id === mateId);
  const holding = useCandidateHolding(mateId);
  // Its count is of its project's whole services, asked for while the page shows it.
  const servicesRead = useProjection(
    mateServicesRead,
    orgId === undefined || mateId === undefined ? null : { orgId, projectId: mateId },
    SERVICES_UNREAD,
  );
  const mateNameFor = (id: string) => mateRows[id]?.name ?? "Its Mate";
  const mateName = mateId === undefined ? "Its Mate" : mateNameFor(mateId);
  const mateFacts = mateId === undefined ? undefined : { projectId: mateId, name: mateName };
  const requestedMate =
    address === undefined
      ? undefined
      : { projectId: address, name: address === mateId ? mateName : mateNameFor(address) };
  const [past, setPast] = useState<string>();
  const [opened, setOpened] = useState<string>();
  const pageOf = `${orgId ?? ""}:${appId}`;
  const state = deletionPageState({
    structureRead: structure !== null,
    project,
    mate: requestedMate,
    formMate: mateFacts,
    past,
    opened: opened === pageOf,
  });
  if (state.kind === "form" && opened !== pageOf) setOpened(pageOf);
  const { openChanges } = useHqAppDetail(appId);
  const { all } = useProjection(
    projectRepositories,
    orgId === undefined ? null : { orgId, appId },
    UNREAD_REPOSITORIES,
  );
  const holdings = applicationHoldings(all, openChanges);
  const tintOf = (id: string): MateTintId =>
    (identities[id] ?? birthFaceOf(structure, id))?.tint ?? rowTint(mateRows, id);
  const mate =
    state.kind !== "form" || state.offer.mate === undefined
      ? undefined
      : {
          projectId: state.offer.mate.projectId,
          name: state.offer.mate.name,
          services:
            !servicesRead ||
            candidate === undefined ||
            candidate.project.id !== state.offer.mate.projectId
              ? undefined
              : deleteMateServiceCount(candidate, holding.services),
        };
  const failedFormId = state.kind === "form" ? state.failedDeletion?.id : undefined;
  const formId = failedFormId ?? past;
  const { review, onReview } = useDeletionReview(
    appId,
    state.kind === "form" ? (formId ?? "first") : undefined,
    JSON.stringify([project, all?.map(({ name, role }) => [name, role]), openChanges]),
  );
  const active = useRef(true);
  const landed = useRef(false);
  const [acceptedReview, setAcceptedReview] = useState<
    | {
        readonly orgId: string;
        readonly project: NonNullable<typeof project>;
        readonly becomes: DeletionBecomes;
      }
    | undefined
  >();
  const [pressing, setPressing] = useState(false);
  const pressingRef = useRef(false);
  const [acceptedForm, setAcceptedForm] = useState<{
    readonly orgId: string;
    readonly formId: string | undefined;
  }>();
  const formAccepted =
    acceptedForm !== undefined && acceptedForm.orgId === orgId && acceptedForm.formId === formId;
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (
      acceptedReview === undefined ||
      orgId !== acceptedReview.orgId ||
      structure === null ||
      deletion.kind !== "none" ||
      landed.current
    )
      return;
    landed.current = true;
    const landing = landingAfterProjectDelete(acceptedReview.becomes.place, appId);
    if (landing.to === "/git")
      tellKept(
        acceptedReview.project,
        acceptedReview.becomes,
        (id) => void navigate({ to: "/git", search: { appId: id } }),
      );
    void navigate(landing);
  }, [acceptedReview, appId, deletion.kind, navigate, orgId, structure]);
  const submit = (intent: Parameters<typeof operations.submit>[0]) =>
    operations.submit(intent).then(({ requestId, progress, evidence }) => {
      const trouble = writeTrouble(progress, evidence);
      if (trouble !== null) throw new Error(trouble);
      return requestId;
    });
  const settle = (press: Promise<unknown>) => {
    pressingRef.current = true;
    setPressing(true);
    setError(null);
    press.then(
      () => {
        pressingRef.current = false;
        if (active.current) setPressing(false);
      },
      (cause: unknown) => {
        pressingRef.current = false;
        if (!active.current) return;
        setPressing(false);
        setError(zeropsErrorMessage(cause));
      },
    );
  };
  const confirm = ({ plan, start, becomes }: DeletionPress) => {
    if (
      answer.kind !== "offered" ||
      orgId === undefined ||
      state.kind !== "form" ||
      pressingRef.current ||
      formAccepted
    )
      return;
    const intent =
      plan.act === "mate_deletion" && plan.projectId !== undefined
        ? {
            kind: "start-mate-deletion" as const,
            orgId,
            projectId: plan.projectId,
            review: { appId, ...start },
          }
        : { kind: "start-app-deletion" as const, orgId, appId, ...start };
    settle(
      operations
        .press((id) => ({ ...intent, id }))
        .then(async ({ requestId, progress, evidence }) => {
          // What HQ refused is not what it planned: the person reviews what it says now.
          if (progress.stage === "refused" && active.current) {
            const moved = progress.code === "held_changed";
            onReview((held) => deletionAskedAgain(held, moved));
            if (moved) return;
          }
          const trouble = writeTrouble(progress, evidence);
          if (trouble !== null) throw new Error(trouble);
          if (!active.current) return;
          setAcceptedForm({ orgId, formId });
          const application = await operations.untilApplied(requestId);
          if (!active.current) return;
          if (application === "unconfirmed") {
            setError("The deletion has started. Its progress has not arrived.");
            return;
          }
          if (intent.kind === "start-mate-deletion") {
            tellKept(
              state.project,
              becomes,
              (id) => void navigate({ to: "/git", search: { appId: id } }),
            );
            back();
            return;
          }
          landed.current = false;
          setAcceptedReview({ orgId, project: state.project, becomes });
        }),
    );
  };
  const end = endOperationIntent(deletion, orgId, appId);
  const waiting =
    deletion.kind !== "waiting" || orgId === undefined
      ? undefined
      : {
          person: deletionWaitingPerson(calledOf(deletion.continueBy)),
          press: deletion.press,
          ...(deletion.yours
            ? {
                onContinue: () =>
                  settle(submit({ kind: "continue-operation", orgId, id: deletion.id, appId })),
              }
            : {}),
          ...(end === undefined ? {} : { onEnd: () => settle(submit(end)) }),
        };
  const goTo = (to: DeletionReturn["to"]) => {
    if (to === "back") window.history.back();
    else void navigate({ to });
  };
  const back = () => goTo(canGoBack ? "back" : "/zerops");
  return (
    <ZeropsHostedFrame
      pill={<ProjectPagePill groupId={appId} page="delete" projectName={projectName} />}
      width="column"
    >
      <ZeropsDeletionPage
        back={
          state.kind === "gone" ? undefined : (
            <InlineButton
              data-zerops-surface="project-back"
              render={<Link params={{ groupId: appId }} to="/group/$groupId/settings" />}
              tone="muted"
            >
              <ChevronLeftIcon aria-hidden="true" />
              {projectName ?? "Project"}
            </InlineButton>
          )
        }
        state={state}
        mate={mate}
        mateNames={mateRows}
        tintOf={tintOf}
        holdings={holdings}
        review={review}
        onReview={onReview}
        pending={pressing || (state.kind === "form" && formAccepted)}
        error={error}
        held={held}
        waiting={waiting}
        canGoBack={canGoBack}
        onReturn={goTo}
        onCancel={back}
        onConfirm={confirm}
        onAgain={() => {
          if (state.kind !== "standing" || state.offer.deletion.kind !== "failed") return;
          setAcceptedReview(undefined);
          setError(null);
          setPast(state.offer.deletion.id);
        }}
      />
    </ZeropsHostedFrame>
  );
}
