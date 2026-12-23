/**
 * The Subagents page: what the conversation's subagents do now, then what the ended ones came to,
 * each list one card of rows with a subagent's own subagents hanging from it, and the card of the
 * subagent the person opened.
 */
import { useAtomValue } from "@effect/atom-react";
import type { AgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { formatSubagentTokenCount } from "@t3tools/client-runtime/state/subagentRuntime";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  OrchestrationThreadActivity,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { Bot, ChevronDown, ChevronLeft, ChevronUp, FileCode, X } from "lucide-react";
import {
  createContext,
  type ReactElement,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { HelperCard } from "~/components/chat/HelperCard";
import { StandClock, StandMark, StandWord } from "~/components/chat/SubagentStand";
import {
  type SubagentRow,
  type SubagentSpan,
  type SubagentsPage,
  subagentsPage,
  type WorkflowPhaseRow,
  type WorkflowRow,
} from "~/components/chat/subagentsPage.logic";
import { answeredHelperAsk, answerHelperAsk, useHelperFocus } from "~/components/chat/helperFocus";
import {
  groupHelpers,
  type HelperGroup,
  type HelperTarget,
} from "~/components/chat/helperGroups.logic";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { orchestrationEnvironment } from "~/state/orchestration";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { CodeBlock } from "~/components/ui/code-block";
import { Text } from "~/components/ui/text";
import {
  PanelEmpty,
  PanelGroup,
  PanelPageBody,
  PanelRowEnd,
  PanelRows,
} from "~/components/sidePanel/PanelPageParts";
import { useRowsGlide } from "~/components/useRowsGlide";

/**
 * The list and an opened subagent are never wider than the conversation's column: past it a row's
 * time drifts from its name and a report's lines run too long to read.
 */
const PAGE_MEASURE = "flex w-full min-w-0 max-w-3xl flex-col";

interface MapState {
  readonly onOpen: ((id: string) => void) | null;
  /** Draws a workflow's script, for whom its file opens. */
  readonly viewScript: ((scriptPath: string, onClose: () => void) => ReactNode) | null;
  /** The call the person came from: its subagents' rows stand lit. */
  readonly litGroup: string | null;
}

const MapCtx = createContext<MapState>({ onOpen: null, viewScript: null, litGroup: null });

/**
 * A row's second line, the same on every row of the page: its words, cut at their end, and what it
 * spent under its time.
 */
function SaidAndSpent({ tokens = 0, children }: { tokens?: number; children: ReactNode }) {
  return (
    <span className="flex items-baseline gap-4 text-line leading-5">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {tokens > 0 ? (
        <span className="hidden shrink-0 tabular-nums @min-[30rem]/subagents:block">
          {`${formatSubagentTokenCount(tokens)} tokens`}
        </span>
      ) : null}
    </span>
  );
}

/** Its time at the size of the line under it, on its name's line. */
function RowClock(span: SubagentSpan) {
  return (
    <span className="text-line">
      <StandClock {...span} />
    </span>
  );
}

/**
 * A subagent's row: its state as its mark, its name over what it does now or what it came to, its
 * time over what it spent, and the mark of the card it opens.
 */
function SubagentLine({ row, lit = false }: { row: SubagentRow; lit?: boolean }) {
  const { onOpen } = use(MapCtx);
  return (
    <Row
      data-helper-row={row.id}
      data-highlighted={lit ? "" : undefined}
      size="sm"
      pressable={onOpen !== null}
      render={
        onOpen === null ? undefined : <Button onClick={() => onOpen(row.id)} variant="bare" />
      }
      lead={<StandMark mark={row.mark} />}
      title={row.name}
      meta={<RowClock {...row.span} />}
      control={<PanelRowEnd does={onOpen === null ? "none" : "opens"} />}
      controlStays
      line={
        <SaidAndSpent tokens={row.tokens}>
          <StandWord ink={row.ink} word={row.word} />
          {row.word !== null && row.words !== null ? " · " : null}
          {row.words}
        </SaidAndSpent>
      }
    />
  );
}

const NOTHING_UNDER: ReadonlyArray<ReactElement> = [];

/**
 * A row and what hangs from it, one step in: a line goes down from its mark and turns to the mark of
 * each. A step is 35 px, so a mark stands under the name it hangs from.
 */
function Branch({
  row,
  children = NOTHING_UNDER,
}: {
  row: ReactElement;
  children?: ReadonlyArray<ReactElement>;
}) {
  return (
    <div className="min-w-0">
      <div className="relative">
        {row}
        {children.length === 0 ? null : (
          <span
            aria-hidden
            className="pointer-events-none absolute start-5.5 top-8 bottom-0 border-s border-border"
          />
        )}
      </div>
      {children.length === 0 ? null : (
        <div className="ps-7.25" role="group">
          {children.map((child, index) => (
            <div className="relative min-w-0" key={child.key}>
              {child}
              <span
                aria-hidden
                className="pointer-events-none absolute -start-1.75 top-0 h-5 w-4 rounded-es-control border-s border-b border-border"
              />
              {index === children.length - 1 ? null : (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 -start-1.75 border-s border-border"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A subagent, the ones it started hanging from it. */
function SubagentTree({ row, lit }: { row: SubagentRow; lit: boolean }): ReactElement {
  return (
    <Branch row={<SubagentLine lit={lit} row={row} />}>
      {row.under.map((one) => (
        <SubagentTree key={one.id} lit={lit} row={one} />
      ))}
    </Branch>
  );
}

/**
 * Read-only workflow script viewer, fetched through the contained
 * getWorkflowScript RPC (never a raw filesystem read from the client).
 */
function WorkflowScriptView({
  environmentId,
  threadId,
  scriptPath,
  onClose,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  scriptPath: string;
  onClose: () => void;
}) {
  const result = useAtomValue(
    orchestrationEnvironment.workflowScript({ environmentId, input: { threadId, scriptPath } }),
  );
  return (
    <CodeBlock
      actions={
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close script">
          <X aria-hidden />
        </Button>
      }
      className="mx-2.5 my-1"
      height="md"
      title={scriptPath.split("/").at(-1)}
      tone={result._tag === "Failure" ? "error" : "default"}
    >
      {result._tag === "Success"
        ? `${result.value.contents}${result.value.truncated ? "\n… (truncated)" : ""}`
        : result._tag === "Failure"
          ? "Could not load the script."
          : "Reading the script…"}
    </CodeBlock>
  );
}

/** A row that unfolds what hangs from it. */
function FoldRow({
  open,
  onToggle,
  ...row
}: {
  open: boolean;
  onToggle: () => void;
  lead: ReactNode;
  title: ReactNode;
  line: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <Row
      size="sm"
      pressable
      render={<button aria-expanded={open} onClick={onToggle} type="button" />}
      control={<PanelRowEnd does="unfolds" open={open} />}
      controlStays
      {...row}
    />
  );
}

/**
 * A workflow's phase, its subagents under it. A phase opens when it becomes active, then keeps that
 * shape as it settles so completion never yanks rows out from under the user. Manual toggles stick
 * until a later activation begins.
 */
function PhaseBranch({ phase, defaultOpen }: { phase: WorkflowPhaseRow; defaultOpen: boolean }) {
  const [chosen, setOpen] = useState(defaultOpen || phase.runs);
  const ran = useRef(phase.runs);

  useEffect(() => {
    if (!ran.current && phase.runs) {
      setOpen(true);
    }
    ran.current = phase.runs;
  }, [phase.runs]);

  return (
    <Branch
      row={
        <FoldRow
          open={chosen}
          onToggle={() => setOpen(!chosen)}
          lead={<StandMark mark={phase.mark} />}
          title={phase.title}
          line={
            <SaidAndSpent>
              {phase.words}
              <FailedCount after={phase.words !== ""} count={phase.failed} />
            </SaidAndSpent>
          }
        />
      }
    >
      {chosen ? phase.members.map((member) => <SubagentLine key={member.id} row={member} />) : []}
    </Branch>
  );
}

/**
 * A workflow: how far it is, and its phases with their subagents hanging from it, its script last
 * where the viewer may open the file. It keeps its fold when it settles, and opens again when the
 * transcript points at it.
 */
function WorkflowTree({ workflow, focusAt }: { workflow: WorkflowRow; focusAt: number | null }) {
  const { viewScript } = use(MapCtx);
  const { scriptPath, runs } = workflow;
  const [chosen, setChosen] = useState({ at: focusAt, open: focusAt !== null || runs });
  if (focusAt !== null && chosen.at !== focusAt) setChosen({ at: focusAt, open: true });
  const open = chosen.open || (focusAt !== null && chosen.at !== focusAt);
  const [scriptOpen, setScriptOpen] = useState(false);
  const parts = open
    ? [
        ...workflow.phases.map((phase) => (
          <PhaseBranch key={phase.index} phase={phase} defaultOpen={!runs} />
        )),
        ...workflow.members.map((member) => <SubagentLine key={member.id} row={member} />),
        ...(viewScript !== null && scriptPath !== null
          ? [
              <div className="min-w-0" key="script">
                <FoldRow
                  open={scriptOpen}
                  onToggle={() => setScriptOpen((value) => !value)}
                  lead={<FileCode />}
                  title={scriptPath.split("/").at(-1)}
                  line={<SaidAndSpent>Its script</SaidAndSpent>}
                />
                {scriptOpen ? viewScript(scriptPath, () => setScriptOpen(false)) : null}
              </div>,
            ]
          : []),
      ]
    : [];
  return (
    <Branch
      row={
        <FoldRow
          open={open}
          onToggle={() => setChosen({ at: focusAt, open: !open })}
          lead={<StandMark mark={workflow.mark} />}
          title={workflow.name}
          meta={<RowClock {...workflow.span} />}
          line={
            <SaidAndSpent tokens={workflow.tokens}>
              {workflow.words}
              <FailedCount count={workflow.failed} after />
            </SaidAndSpent>
          }
        />
      }
    >
      {parts}
    </Branch>
  );
}

/** How many failed, in the failure's ink wherever it is said; nothing at none. */
function FailedCount({ count, after = false }: { count: number; after?: boolean }) {
  if (count === 0) return null;
  return (
    <>
      {after ? " · " : null}
      <span className="text-status-failed-text">{`${count} failed`}</span>
    </>
  );
}

/** The page's lists: what is at work, and what ended. A subagent that ends glides from one to the other. */
function SubagentLists({
  page: { atWork, ended },
  focusAt,
}: {
  page: SubagentsPage;
  /** When the call the person came from was asked for: its workflow opens. */
  focusAt: number;
}) {
  const { litGroup } = use(MapCtx);
  const list = useRef<HTMLDivElement>(null);
  // The last one to end keeps its place in the order and still changes lists, so both are named.
  const order = [atWork, ended].map(({ branches }) => branches.map(({ id }) => id).join(" "));
  useRowsGlide(list, order.join(" / "));
  const rowsOf = ({ branches }: Pick<SubagentsPage["atWork"], "branches">) => (
    <PanelRows>
      {branches.map(({ id, groupId, holds }) => (
        <div key={id} className="min-w-0" data-glide-row={id} data-helper-group={groupId}>
          {holds.kind === "subagent" ? (
            <SubagentTree lit={groupId === litGroup} row={holds.row} />
          ) : (
            <WorkflowTree
              focusAt={groupId === litGroup ? focusAt : null}
              workflow={holds.workflow}
            />
          )}
        </div>
      ))}
    </PanelRows>
  );
  return (
    <div className={cn("@container/subagents relative gap-7", PAGE_MEASURE)} ref={list}>
      {atWork.branches.length === 0 ? null : (
        <PanelGroup count={atWork.count} title="At work">
          {rowsOf(atWork)}
        </PanelGroup>
      )}
      {ended.branches.length === 0 ? null : (
        <PanelGroup
          action={
            <Text variant="note">
              <FailedCount count={ended.failed} />
            </Text>
          }
          count={ended.count}
          title="Ended"
        >
          {rowsOf(ended)}
        </PanelGroup>
      )}
    </div>
  );
}

/** Where the opened one stands in the list, and the way to the one before and after it. */
function SubagentSteps({
  order,
  at,
  onStep,
}: {
  order: ReadonlyArray<string>;
  at: number;
  onStep: (id: string) => void;
}) {
  if (at < 0 || order.length < 2) return null;
  const before = order[at - 1];
  const after = order[at + 1];
  return (
    <div className="flex items-center gap-1" data-subagent-steps>
      <Text variant="note" className="me-1">
        <span className="tabular-nums">{`${at + 1} of ${order.length}`}</span>
      </Text>
      <Button
        aria-label="The one before"
        disabled={before === undefined}
        onClick={() => before !== undefined && onStep(before)}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ChevronUp aria-hidden />
      </Button>
      <Button
        aria-label="The one after"
        className="-me-1.5"
        disabled={after === undefined}
        onClick={() => after !== undefined && onStep(after)}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ChevronDown aria-hidden />
      </Button>
    </div>
  );
}

const NO_ACTIVITIES: ReadonlyArray<OrchestrationThreadActivity> = [];

export function AgentsPanel({
  model,
  groups,
  activities = NO_ACTIVITIES,
  environmentId = null,
  threadId = null,
  waitingOn = null,
  showsScript = false,
  onAnswer,
}: {
  model: AgentPanelModel;
  groups: ReadonlyMap<string, HelperGroup>;
  /** The thread's activities: each helper's steps are read off them. */
  activities?: ReadonlyArray<OrchestrationThreadActivity>;
  environmentId?: EnvironmentId | null;
  threadId?: ThreadId | null;
  waitingOn?: string | null;
  /** A workflow's script is a file of the container: offered only to whom the file page opens. */
  showsScript?: boolean;
  onAnswer?: (() => void) | undefined;
}) {
  const threadRef: ScopedThreadRef | null =
    environmentId === null || threadId === null ? null : { environmentId, threadId };
  const threadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  const [opened, setOpened] = useState<{ target: HelperTarget; at: number }>(() => ({
    target: { kind: "list", rowId: null },
    at: answeredHelperAsk(),
  }));
  const focus = useHelperFocus(threadKey);
  const asked = focus !== null && focus.at > opened.at ? focus : null;
  const target = asked?.target ?? opened.target;
  const at = asked?.at ?? opened.at;
  const select = useCallback((next: HelperTarget) => setOpened({ target: next, at }), [at]);
  const groupOfCard =
    target.kind === "helper"
      ? [...groups.values()].find((group) => groupHelpers(group).some(({ id }) => id === target.id))
      : undefined;
  const helper =
    target.kind === "helper" && groupOfCard !== undefined
      ? groupHelpers(groupOfCard).find(({ id }) => id === target.id)
      : undefined;
  const parent =
    helper?.spawnedBy == null
      ? undefined
      : model.directAgents.find(
          ({ id, toolUseId }) => helper.spawnedBy === id || helper.spawnedBy === toolUseId,
        );
  const helperId = helper?.id;
  const lists = useMemo(() => subagentsPage(groups, waitingOn), [groups, waitingOn]);
  const askedGroup = target.kind === "group" ? target.id : null;
  const askedRow = target.kind === "list" ? target.rowId : null;
  const map = useMemo<MapState>(
    () => ({
      onOpen: threadRef === null ? null : (id) => select({ kind: "helper", id }),
      viewScript:
        threadRef === null || !showsScript
          ? null
          : (scriptPath, onClose) => (
              <WorkflowScriptView {...threadRef} onClose={onClose} scriptPath={scriptPath} />
            ),
      litGroup: askedGroup,
    }),
    [askedGroup, select, showsScript, threadRef],
  );
  // The call's first row, once the page holds it; the row asked for.
  const standsAt =
    askedGroup !== null && (groups.get(askedGroup)?.helpers.length ?? 0) > 0
      ? `[data-helper-group="${CSS.escape(askedGroup)}"]`
      : askedRow !== null &&
          [...groups.values()].some((group) =>
            groupHelpers(group).some(({ id }) => id === askedRow),
          )
        ? `[data-helper-row="${CSS.escape(askedRow)}"]`
        : null;
  const pageRef = useRef<HTMLDivElement>(null);
  const mate = useKnownMate(environmentId ?? ("" as EnvironmentId));

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (page === null) return;
    if (target.kind === "helper" && helperId === undefined) return;
    if (target.kind === "group" && standsAt === null) return;
    if (asked !== null) answerHelperAsk(asked.at);
    // The page's own scroll: an opened card or an ask starts at its top.
    const top = () => page.querySelector("[data-panel-page-body]")?.scrollTo({ top: 0 });
    if (standsAt !== null) {
      const row = page.querySelector<HTMLElement>(standsAt);
      const press = row?.matches("button") ? row : row?.querySelector<HTMLElement>("button");
      press?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    } else if (target.kind === "helper") {
      const title = page.querySelector<HTMLElement>("[data-helper-title]");
      // Stepping on from one to the next keeps the keyboard on the step.
      if (document.activeElement?.closest("[data-subagent-steps]") == null)
        title?.focus({ preventScroll: true });
      top();
    } else if (asked !== null) {
      top();
    }
  }, [asked, helperId, standsAt, target.kind]);

  if (!model.hasAgents) {
    return (
      <PanelEmpty mark={<Bot />} title="No subagents yet">
        When {mate?.name ?? "this Mate"} starts subagents, each shows here with what it does now.
      </PanelEmpty>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" ref={pageRef}>
      <PanelPageBody>
        {helper !== undefined && groupOfCard !== undefined && threadRef !== null ? (
          <div className={cn(PAGE_MEASURE, "gap-2")}>
            {/* The way back stands first, where the page's words start; the way on to the next one at
                the line's end, in the list's order. */}
            <div className="flex items-center justify-between gap-2">
              <Button
                className="-ms-2.5 self-start"
                onClick={() => select({ kind: "list", rowId: helper.id })}
                size="sm"
                variant="ghost-muted"
              >
                <ChevronLeft aria-hidden />
                All subagents
              </Button>
              <SubagentSteps
                at={lists.order.indexOf(helper.id)}
                onStep={(id) => select({ kind: "helper", id })}
                order={lists.order}
              />
            </div>
            <HelperCard
              key={helper.id}
              activities={activities}
              helper={helper}
              startedBy={
                helper.spawnedBy === null
                  ? (mate?.name ?? "the Mate")
                  : (parent?.title ?? "another subagent")
              }
              threadRef={threadRef}
              waitingOn={waitingOn}
              onAnswer={onAnswer}
            />
          </div>
        ) : (
          <MapCtx value={map}>
            <SubagentLists focusAt={at} page={lists} />
          </MapCtx>
        )}
      </PanelPageBody>
    </div>
  );
}
