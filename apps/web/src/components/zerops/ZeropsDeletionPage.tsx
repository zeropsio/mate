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
import { birthFaceOf } from "@t3tools/client-runtime/zerops/hq";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { randomUUID } from "~/lib/utils";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useProjection } from "~/zerops/accountData";
import { changeHeld } from "@t3tools/client-runtime/data/projections/project";
import { useHqAppDetail, useHqAppFailure } from "~/zerops/useHqAppDetail";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useAppBirthDeletes } from "~/zerops/sharedBirths";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useCandidateHolding, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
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
  deletionChoiceAgain,
  deletionPageMate,
  deletionPageState,
  deletionCodeRead,
  deletionProjectOf,
  deletionReview,
  deletionStart,
  sameDeletionStart,
  deletionPageWords,
  deletionReturn,
  deletionStandingWords,
  deletionWaitingPerson,
  firstMatesStanding,
  partStateWords,
  type ApplicationHoldings,
  type DeletionChoice,
  type DeletionMateNames,
  type DeletionPart,
  type DeletionReturn,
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
const NOT_HELD = Atom.make<string | null>(null);

const UNREAD_REPOSITORIES = Atom.make<ProjectRepositories>({
  all: undefined,
  shown: undefined,
  onGithub: undefined,
});

export function ZeropsDeletionPage({
  state,
  mate,
  mateNames,
  tintOf,
  holdings,
  holdingsFailure,
  pending,
  error,
  held,
  waiting,
  canGoBack,
  onReturn,
  onCancel,
  onConfirm,
  onAgain,
  initial,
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
  readonly mateNames: DeletionMateNames;
  /** Each Mate's tint by its row id, as every surface draws it. */
  readonly tintOf: (id: string) => MateTintId;
  readonly holdings: ApplicationHoldings | undefined;
  /** Why HQ cannot read the application's holdings, with *Read again*; `undefined` where it can. */
  readonly holdingsFailure?: { readonly reason: string; readonly again: () => void } | undefined;
  readonly pending: boolean;
  /** Why the last press did not start; `null` where it did not fail. */
  readonly error: string | null;
  /**
   * Another change holds the application, said before anything is chosen or typed: which one runs
   * and that the deletion waits for its end (`changeHeldBy`). Delete stays shut until it ends.
   */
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
  readonly onConfirm: (review: ReturnType<typeof deletionReview>) => void;
  readonly onAgain: () => void;
  readonly initial?: DeletionChoice | undefined;
  /** Its way back to the project's page, over its title, as a part of the project's page has it. */
  readonly back?: ReactNode;
}) {
  const [choice, setChoice] = useState<DeletionChoice>(
    () => initial ?? { fates: {}, repoFates: {}, slid: {}, projectName: "" },
  );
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
    state.kind === "form" && state.failedDeletion !== undefined
      ? deletionStandingWords(project, state.failedDeletion)
      : undefined;
  const review = deletionReview({ project, mate, mateNames, holdings, choice });
  const codeRead = deletionCodeRead(holdings, holdingsFailure?.reason);
  const renderRow = (row: DeletionRow) => (
    <div key={`${row.kind}:${row.id}`} data-zerops-surface="delete-page-part">
      <Row
        badges={<Badge>{row.badge}</Badge>}
        control={
          row.switchable ? (
            <ToggleGroup
              aria-label={row.title}
              disabled={pending}
              value={[row.fate]}
              onValueChange={(value) => {
                const fate = value[0];
                if (fate === "goes" || fate === "stays")
                  setChoice((held) => chooseDeletionFate(held, row, fate));
              }}
            >
              <Toggle value="goes">Goes</Toggle>
              <Toggle value="stays">Stays</Toggle>
            </ToggleGroup>
          ) : undefined
        }
        meta={
          row.switchable ? undefined : (
            <Badge dot tone={row.fate === "goes" ? "danger" : "success"}>
              {row.fate === "goes" ? page.goes : page.stays}
            </Badge>
          )
        }
        lead={
          row.kind === "mate" ? (
            <MateFace size={32} state="idle" tint={tintOf(row.id)} />
          ) : (
            <LogoTile>
              {row.kind === "stage" ? (
                <BoxIcon />
              ) : row.kind === "code" || row.kind === "setup" ? (
                <GitBranchIcon />
              ) : (
                <GlobeIcon />
              )}
            </LogoTile>
          )
        }
        line={row.line}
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
            confirmedLabel={row.slide.confirmedLabel}
            confirmed={row.slide.confirmed}
            locked={pending}
            onConfirmedChange={(confirmed) =>
              setChoice((held) => ({ ...held, slid: { ...held.slid, [row.id]: confirmed } }))
            }
          />
        </div>
      )}
    </div>
  );
  const mates = review.rows.filter((row) => row.kind === "mate");
  const zerops = review.rows.filter(
    (row) => row.kind !== "mate" && row.kind !== "code" && row.kind !== "setup",
  );
  const code = review.rows.filter((row) => row.kind === "code" || row.kind === "setup");
  const canDelete = review.ready && !pending && held === undefined;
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
      {mates.length === 0 ? null : (
        <Section title="Mates">
          <Card variant="flat">
            <List>{mates.map(renderRow)}</List>
          </Card>
        </Section>
      )}
      <Section title="Project parts">
        {project.environmentRecordsRead ? null : (
          <Text render={<p />} variant="description">
            Environment details are unavailable, so this list may be incomplete.
          </Text>
        )}
        {zerops.length === 0 ? (
          <Text render={<p />} variant="description">
            {page.nothing}
          </Text>
        ) : (
          <Card variant="flat">
            <List>{zerops.map(renderRow)}</List>
          </Card>
        )}
      </Section>
      <Section title="Code">
        {codeRead.kind === "reading" ? (
          <Loading label={page.holdingsReading} shape="words" />
        ) : codeRead.kind === "failed" ? (
          <ZeropsReadFailure
            action="Read again"
            again={holdingsFailure?.again}
            reason={codeRead.reason}
          />
        ) : (
          <Card variant="flat">
            <List>{code.map(renderRow)}</List>
          </Card>
        )}
      </Section>
      <Section title="Confirm">
        <div className="flex flex-col gap-5">
          <Text render={<p />} variant="description">
            {review.becomes.line}
          </Text>
          <Card size="md" variant="inset">
            <Facts>
              <Fact label={page.goes}>
                {review.goes === undefined
                  ? "…"
                  : review.goes.map((line) => (
                      <span className="block" key={line}>
                        {line}
                      </span>
                    ))}
              </Fact>
              <Fact label={page.stays}>
                {review.stays.map((line) => (
                  <span className="block" key={line}>
                    {line}
                  </span>
                ))}
              </Fact>
            </Facts>
          </Card>
          <Card size="md" variant="flat">
            <ZeropsConfirmName
              hold={review.missing ?? held ?? null}
              name={project.name}
              onTyped={(projectName) => setChoice((held) => ({ ...held, projectName }))}
              pending={pending}
              subject="project"
              typed={choice.projectName}
            />
            {error === null ? null : <Failure cause={error} role="alert" size="line" />}
            <div className="flex items-center justify-end gap-3">
              <Button onClick={onCancel} type="button" variant="ghost">
                {page.cancel}
              </Button>
              <Button
                aria-busy={pending || undefined}
                data-zerops-surface="delete-page-confirm"
                disabled={!canDelete}
                onClick={() => {
                  if (canDelete) onConfirm(review);
                }}
                type="button"
                variant={canDelete ? "destructive" : "secondary"}
              >
                {pending ? MATE_DELETING_WORD : review.submit}
              </Button>
            </div>
          </Card>
        </div>
      </Section>
    </div>
  );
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
  // HQ holds the whole application for one change: a Stage or Production being added or removed
  // refuses the deletion `operation_in_flight`, so the page says which runs before anything is typed.
  const held =
    useProjection(
      changeHeld,
      orgId === undefined ? null : { orgId, appId, press: { act: "delete-project" } },
      NOT_HELD,
    ) ?? undefined;
  const identities = useAtomValue(shownHqMateIdentitiesAtom);
  const { listing } = useZeropsCandidates();
  const candidates = heldCandidates(listing).rows;
  const births = useAppBirthDeletes(appId);
  const project = deletionProjectOf(structure, appId, deletion, environmentRead, births);
  // The births as they stand now, so each Delete sent after the review still meets its offer.
  const birthsNow = useRef(births);
  useEffect(() => {
    birthsNow.current = births;
  }, [births]);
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
  const [againChoice, setAgainChoice] = useState<DeletionChoice>();
  const state = deletionPageState({
    structureRead: structure !== null,
    project,
    mate: requestedMate,
    formMate: mateFacts,
    past,
  });
  const { openChanges } = useHqAppDetail(appId);
  const holdingsFailure = useHqAppFailure(appId);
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
  const startId = useRef<{
    readonly formId: string | undefined;
    readonly start: NonNullable<ReturnType<typeof deletionStart>>;
  } | null>(null);
  const active = useRef(true);
  const landed = useRef(false);
  const [acceptedReview, setAcceptedReview] = useState<
    | {
        readonly orgId: string;
        readonly project: NonNullable<typeof project>;
        readonly becomes: ReturnType<typeof deletionReview>["becomes"];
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
  /**
   * What a press waits for before the project's one deletion (`review.first`): a birth beside the
   * project, deleted by its own Delete, or a Mate HQ deletes already. Every live Mate goes in HQ's
   * deletion itself, so leaving the tab here leaves at most a birth gone and the project standing.
   */
  const [chain, setChain] = useState<{
    readonly orgId: string;
    readonly formId: string | undefined;
    readonly mates: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly started?: string;
    }>;
    readonly review: ReturnType<typeof deletionReview>;
  }>();
  const confirm = (review: ReturnType<typeof deletionReview>) => {
    if (
      orgId === undefined ||
      state.kind !== "form" ||
      pressingRef.current ||
      formAccepted ||
      chain !== undefined
    )
      return;
    if (review.first.length === 0) {
      sendStart(review, formId);
      return;
    }
    if (!review.ready) return;
    settle(
      (async () => {
        const mates: Array<{
          readonly id: string;
          readonly name: string;
          readonly started?: string;
        }> = [];
        for (const mate of review.first) {
          if (mate.body === undefined) {
            mates.push({
              id: mate.id,
              name: mate.name,
              ...(mate.running === undefined ? {} : { started: mate.running }),
            });
            continue;
          }
          const { body } = mate;
          if (
            body.kind === "delete-birth" &&
            birthsNow.current.find((birth) => birth.id === body.birthId)?.deletes !== "birth"
          )
            throw new Error(
              `${mate.name} can no longer be deleted on its own. ${state.project.name} stays.`,
            );
          const id = randomUUID();
          try {
            await submit({ ...body, orgId, id });
          } catch (cause) {
            throw new Error(
              `${mate.name} was not deleted · ${zeropsErrorMessage(cause)} ${state.project.name} stays.`,
              { cause },
            );
          }
          mates.push({ id: mate.id, name: mate.name, started: id });
        }
        if (active.current) setChain({ orgId, formId, mates, review });
      })(),
    );
  };
  const sendStart = (
    review: ReturnType<typeof deletionReview>,
    startFormId: string | undefined,
  ) => {
    if (orgId === undefined || state.kind !== "form") return;
    const previous =
      startId.current?.formId === startFormId ? (startId.current?.start ?? null) : null;
    let start = deletionStart({
      orgId,
      id: previous?.id ?? randomUUID(),
      offer: state.offer,
      review,
    });
    if (start === undefined) return;
    if (previous !== null && !sameDeletionStart(previous, start))
      start = { ...start, id: randomUUID() };
    startId.current = { formId: startFormId, start };
    const accepted = start;
    settle(
      submit(accepted).then(async (requestId) => {
        if (!active.current) return;
        setAcceptedForm({ orgId, formId: startFormId });
        const application = await operations.untilApplied(requestId);
        if (!active.current) return;
        if (application === "unconfirmed") {
          setError("HQ accepted the deletion. Its progress has not arrived.");
          return;
        }
        if (accepted.kind === "start-mate-deletion") {
          tellKept(
            state.project,
            review.becomes,
            (id) => void navigate({ to: "/git", search: { appId: id } }),
          );
          back();
          return;
        }
        landed.current = false;
        setAcceptedReview({ orgId, project: state.project, becomes: review.becomes });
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
  const chainStanding =
    chain === undefined || chain.orgId !== orgId || structure === null
      ? undefined
      : firstMatesStanding(project, chain.mates);
  useEffect(() => {
    if (chain === undefined || chainStanding === undefined || chainStanding.kind === "waiting")
      return;
    setChain(undefined);
    if (chainStanding.kind === "failed") setError(chainStanding.line);
    else if (chain.review.start === undefined) back();
    else sendStart(chain.review, chain.formId);
  }, [back, chain, chainStanding, sendStart]);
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
        key={failedFormId === undefined ? `past:${past ?? "first"}` : `failed:${failedFormId}`}
        state={state}
        mate={mate}
        mateNames={mateRows}
        tintOf={tintOf}
        holdings={holdings}
        holdingsFailure={holdingsFailure}
        pending={pressing || chain !== undefined || (state.kind === "form" && formAccepted)}
        error={error}
        held={held}
        waiting={waiting}
        initial={failedFormId === undefined ? againChoice : undefined}
        canGoBack={canGoBack}
        onReturn={goTo}
        onCancel={back}
        onConfirm={confirm}
        onAgain={() => {
          if (state.kind !== "standing" || state.offer.deletion.kind !== "failed") return;
          startId.current = null;
          setAcceptedReview(undefined);
          setError(null);
          setAgainChoice(deletionChoiceAgain(state.project, holdings));
          setPast(state.offer.deletion.id);
        }}
      />
    </ZeropsHostedFrame>
  );
}
