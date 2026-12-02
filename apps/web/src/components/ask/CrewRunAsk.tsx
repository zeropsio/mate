/**
 * A Mate's crew run ask (`crew-run` fence) as its card: the run's title and the Mate's why, with
 * the goal it gives the crew this Mate has and who's on it, as the crew stands, behind Details. Its
 * press opens the run's limits right here, in the conversation (`CrewRunDialog`); Start saves the
 * goal as the crew's brief, starts the crew from this conversation, which the run reports to when
 * it ends, and tells its lead to plan the goal (`crewRunTell`). The run names this card, so the
 * card follows it (`crewRunAskState`): once its run is on, the card is the run's one line
 * (`CrewRunLine`), and once the run's report arrived in this conversation, the line says how it
 * ended in the report's words, whichever run the crew is on since. A viewer who may not run the
 * crew (D6) reads the card with the reason in place of the press. A card in a taken Board task's
 * chapter says the run is for that task, on the card and on its line, and Start names it, where
 * the Mate keeps it (`crewRunFrom`).
 */
import {
  CREW_SETUP_WORDS,
  crewJobLine,
  crewLockWords,
  crewRoleTag,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewRunEndReceipt, Crewmate, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { type ReactNode, use, useMemo, useState } from "react";

import { type ChapterTask, ChapterTaskContext } from "../chat/chapterTask";
import { usePanelDraws } from "../chat/conversationWatch";
import { TimelineCrewEndsCtx } from "../chat/timelineContext";
import { useServerConfigs } from "~/state/entities";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { withBrief } from "~/zerops/crew/crewHome";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { type UseCrewCommand, useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useRightPanelStore } from "~/rightPanelStore";
import { taskBeside } from "../zerops/board/boardAsk.logic";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { List } from "../ui/list";
import { Row } from "../ui/row";
import { Failure } from "../ui/failure";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import { CrewRunDialog, type CrewRunDialogAsk } from "../zerops/crew/CrewRunDialog";
import { AskCard, AskFooter } from "./AskCard";
import { type CrewReportFace, useCrewReportFaces } from "./CrewReport";
import { CrewRunLine } from "./CrewRunLine";
import { type CrewRunLineCrew, crewRunLineState, crewStartRefused } from "./crewRunLine.logic";
import { type CrewDraftLine, crewAskGoalLead, crewDraftLine } from "./crewAsk.logic";
import {
  type CrewRunAsk,
  crewRunAskState,
  crewRunBrief,
  crewRunFrom,
  crewRunTell,
  parseCrewRunAsk,
} from "./crewRunAsk.logic";

/** A fence's card once its words are whole; words that give the crew no work stay the code they are. */
export function CrewRunAskFence({
  code,
  isStreaming,
  threadRef,
  children,
}: {
  readonly code: string;
  readonly isStreaming: boolean;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly children: ReactNode;
}) {
  const ask = useMemo(() => (isStreaming ? null : parseCrewRunAsk(code)), [code, isStreaming]);
  const chapter = use(ChapterTaskContext);
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    // The answer's full width: the run's line, which takes the card's place, says a title and a
    // state on one line, and the compact card stands as wide as every other ask.
    <div className="chat-markdown-island my-4">
      <CrewRunAskCard ask={ask} chapter={chapter} threadRef={threadRef} />
    </div>
  );
}

/** Start's first step: the goal saved as the crew's brief, which each crewmate reads next. */
const saveGoal =
  (ask: CrewRunAsk) =>
  async (commands: UseCrewCommand): Promise<boolean> => {
    const files = await commands.readFiles();
    if (files === null) return false;
    const definition = parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return false;
    const brief = crewRunBrief(ask);
    const written = renderCrewHome(withBrief(definition, brief.title, brief.text)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    if (!(await commands.writeFiles({ files: written }))) return false;
    return (await commands.send({ _tag: "briefSave", apply: "nextTurn" })) !== null;
  };

function CrewRunAskCard({
  ask,
  chapter,
  threadRef,
}: {
  readonly ask: CrewRunAsk;
  /** The taken Board task whose chapter the card stands in; `null` for none. */
  readonly chapter: ChapterTask | null;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  const capabilities = useServerConfigs().get(environmentId)?.environment.capabilities;
  // A client's thread is its engine conversation, which the run reports to.
  const { from, forTask } = crewRunFrom(threadRef.threadId, chapter, capabilities ?? {});
  const opens = taskBeside(useMateAppId(environmentId), forTask?.taskId ?? null);
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const { status, snapshot, view, current } = useCrew(environmentId);
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId);
  const [dialog, setDialog] = useState<CrewRunDialogAsk | null>(null);
  const { faces, onOpenChat } = useCrewReportFaces(environmentId, threadRef);
  const report = use(TimelineCrewEndsCtx).get(ask.key) ?? null;
  const lock = access.reach({ kind: "crew" });
  const draft = crewDraftLine(ask.draft, useMateOpenDrafts(mate));
  // `null` while the crew is unread: who is on it is not known yet, never no one.
  const crewmates = useMemo(
    () => (view === null ? null : view.crewmates.map((row) => row.crewmate)),
    [view],
  );
  const working = useMemo(
    () =>
      new Set(
        view === null
          ? []
          : view.crewmates.filter((row) => row.working).map((row) => row.crewmate.handle),
      ),
    [view],
  );
  return (
    <>
      <CrewRunAskCardView
        ask={ask}
        crew={snapshot}
        crewmates={crewmates}
        draft={draft}
        faces={faces}
        forTask={forTask?.title ?? null}
        lock={access.reading ? null : (lock?.ownership ?? null)}
        mate={mate}
        onOpenChat={onOpenChat}
        onOpenCrew={() => openCrewTab(threadRef, { setUp: false })}
        onOpenTask={
          opens === null
            ? undefined
            : () => {
                useRightPanelStore.getState().openTask(threadRef, opens);
              }
        }
        onStop={
          !current || access.reading || access.reach({ kind: "stops" }) !== null
            ? undefined
            : (runId) => void commands.send({ _tag: "stop", runId })
        }
        onStart={
          !current || access.reading || lock !== null
            ? null
            : () =>
                setDialog({
                  mode: "start",
                  after: crewRunTell(ask),
                  card: {
                    key: ask.key,
                    from,
                    draft: ask.draft,
                    before: saveGoal(ask),
                  },
                })
        }
        report={report}
        run={snapshot?.run ?? null}
        status={status}
        working={working}
      />
      <CrewRunDialog
        ask={dialog}
        current={current}
        environmentId={environmentId}
        hasLead={view?.lead != null}
        mateName={mate?.name ?? "the Mate"}
        onClose={() => setDialog(null)}
        onDone={(after) => {
          if (after !== null) void commands.send(after);
        }}
        snapshot={snapshot}
      />
    </>
  );
}

/** The card as it reads the Mate's crew: the goal and who's on it while nothing it started runs. */
export function CrewRunAskCardView({
  ask,
  mate,
  status,
  run,
  report,
  crew,
  crewmates,
  faces,
  draft,
  forTask,
  working,
  lock,
  onStart,
  onOpenCrew,
  onOpenTask,
  onStop,
  onOpenChat,
}: {
  readonly ask: CrewRunAsk;
  readonly mate: { readonly name: string } | undefined;
  readonly status: Parameters<typeof crewRunAskState>[0]["status"];
  readonly run: Parameters<typeof crewRunAskState>[0]["run"];
  /** The newest end report in this conversation that names this card; `null` before one. */
  readonly report: CrewRunEndReceipt | null;
  /** What the run's line reads where it stands (`crewRunLineState`); `null` while unread. */
  readonly crew: CrewRunLineCrew | null;
  /** The crewmates whose turn runs now, by handle. */
  readonly working: ReadonlySet<string>;
  /** `null` while the crew is unread. */
  readonly crewmates: ReadonlyArray<
    Pick<Crewmate, "handle" | "displayName" | "tint" | "kind" | "jobFirstLine">
  > | null;
  /** The crew's faces on the run's line, each at work while its turn runs. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  /** The Draft its run works in; `null` for work of its own. */
  readonly draft: CrewDraftLine | null;
  /** The title of the Board task its run is for; `null` for a run for none. */
  readonly forTask: string | null;
  /** Why this viewer may not run the crew; `null` where they may, or while that is read. */
  readonly lock: Parameters<typeof crewLockWords>[0] | null;
  /** Opens the run's limits; `null` while the crew is not current here or not this viewer's to run. */
  readonly onStart: (() => void) | null;
  readonly onOpenCrew: () => void;
  /** Opens the Board task its run is for beside the conversation; absent where none is known. */
  readonly onOpenTask?: (() => void) | undefined;
  /** Ends a start still waiting past its bound; absent where this viewer may not. */
  readonly onStop?: ((runId: string) => void) | undefined;
  /** A crewmate's chat, by its name in the ended run's groups; absent where there is none to open. */
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}) {
  const opensCrew = usePanelDraws({ kind: "crew" });
  const hasLead =
    crewmates === null ? null : crewmates.some((crewmate) => crewmate.kind === "lead");
  const state = crewRunAskState({ status, run, hasLead }, ask.key, mate?.name);
  const live = state.kind === "waiting";
  const refused = crewStartRefused(crew, ask.key);
  const line = crewRunLineState({
    key: ask.key,
    run,
    crew,
    report,
    working,
    mateName: mate?.name ?? "this Mate",
  });
  if (line !== null)
    return (
      <CrewRunLine
        faces={faces}
        onOpen={opensCrew ? onOpenCrew : undefined}
        onOpenChat={onOpenChat}
        onStop={onStop}
        forTask={crewRunForWords(forTask)}
        state={line}
        title={ask.title}
      />
    );
  return (
    <AskCard
      askId={`crew-run:${ask.key}`}
      density="full"
      footer={
        <AskFooter
          action={
            !live && status === "applied" ? (
              <InlineButton onClick={onOpenCrew}>Open crew</InlineButton>
            ) : undefined
          }
          density="full"
          main={
            live && lock === null
              ? {
                  label: "Start the crew…",
                  disabled: onStart === null || draft?.closed === true,
                  onPress: () => onStart?.(),
                }
              : null
          }
          state={state}
        />
      }
      details={
        live ? (
          // Two sections, as the crew card's: the goal, then who's on it.
          <div className="grid min-w-0 gap-4">
            <section className="grid min-w-0 gap-1">
              <Text render={<h3 />} variant="label">
                {CREW_SETUP_WORDS.goal}
              </Text>
              <p className="line-clamp-3 whitespace-pre-line text-body text-foreground">
                {crewAskGoalLead(ask.goal)}
              </p>
            </section>
            {crewmates === null || crewmates.length === 0 ? null : (
              <section className="grid min-w-0 gap-1.5">
                <Text render={<h3 />} variant="label">
                  {CREW_SETUP_WORDS.whosOnIt}
                </Text>
                <Card variant="inset">
                  <List render={<ul />}>
                    {crewmates.map((crewmate) => {
                      const sentence = crewJobLine(crewmate.jobFirstLine, crewmate.displayName);
                      const tag = crewRoleTag(crewmate.kind, crewmate.displayName, sentence);
                      return (
                        // Inside an answer's words (`chat-markdown-island`), as a crew card's rows.
                        <li data-md-li="" key={crewmate.handle}>
                          <Row
                            lead={<MateFace size={24} state="idle" tint={crewmate.tint} />}
                            line={sentence}
                            lineWraps
                            title={
                              <>
                                {crewmate.displayName}
                                {tag === null ? null : (
                                  <span className="font-normal text-muted-foreground">{` · ${tag}`}</span>
                                )}
                              </>
                            }
                          />
                        </li>
                      );
                    })}
                  </List>
                </Card>
              </section>
            )}
          </div>
        ) : undefined
      }
      note={live && lock !== null ? crewLockWords(lock) : undefined}
      kind="crew"
      label="Crew run"
      line={live ? crewRunCardLine(forTask, draft, onOpenTask) : undefined}
      state={state.kind}
      title={ask.title}
      where={null}
      why={
        live && ask.why !== undefined ? { who: mate?.name ?? "this Mate", words: ask.why } : null
      }
    >
      {/* A start its Draft refused says why in place; Start, above, tries again. */}
      {live && refused !== null ? (
        <Failure cause={refused} data-crew-start-refused="" role="alert" size="line" />
      ) : null}
    </AskCard>
  );
}

/** The Board task a run is for, as its card and its line say it; `null` for a run for none. */
function crewRunForWords(forTask: string | null): string | null {
  return forTask === null ? null : `For “${forTask}”`;
}

/**
 * The card's one line under its title: the Board task its run is for — its title the press that
 * opens it beside the conversation, where it is known — then where its work goes.
 */
function crewRunCardLine(
  forTask: string | null,
  draft: CrewDraftLine | null,
  onOpenTask: (() => void) | undefined,
): ReactNode {
  const goes = draft?.words ?? null;
  if (forTask === null) return goes ?? undefined;
  const task =
    onOpenTask === undefined ? (
      crewRunForWords(forTask)
    ) : (
      <>
        For “
        <InlineButton aria-label={`Open task ${forTask}`} onClick={onOpenTask} tone="plain">
          {forTask}
        </InlineButton>
        ”
      </>
    );
  return goes === null ? (
    task
  ) : (
    <>
      {task}
      {` · ${goes}`}
    </>
  );
}
