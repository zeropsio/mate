/**
 * The crew's rows in the Crew tab — each the menu's Mate row
 * (`CrewRows.logic.ts` says what each line says): the face wearing its state,
 * the name and a time, what it is on and its current step, and what it needs
 * from you with the presses that settle it, right there; a row opens its
 * crewmate's conversation, and its ··· holds the rest.
 *
 * A crewmate that needs you says so the way it does on the conversation's
 * line: its face asks and wears the amber mark on its corner — red while
 * something of it is broken (`crewFace`). One press in the tab is filled
 * (`crewPrimaryNeed`): the plan's Start, else the first thing that needs you.
 *
 * Motion (T-rules): rows never reorder. When a row starts needing you, its
 * face greets once, its mark comes in, what it needs unfolds from the top, and
 * the rows below slide down by transform (FLIP, 220 ms). Answer opens its box
 * right in the row, with the focus in it. Nothing moves on a first paint.
 *
 * A row reads the same to everybody; a press that runs or changes what runs
 * on a login the viewer may not run is not offered (`crewActionOffered`, D6),
 * and a row whose ··· would offer nothing has none.
 */
import { useAtomValue } from "@effect/atom-react";
import type { CrewAccess, CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewNeedsByHandle } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  CREW_NEXT_WORD,
  CREW_THEN_WORD,
  CREW_ROW_VERBS,
  crewMenuOfWord,
  crewOpenConversationWord,
  crewRowVerbLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewmateView, CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type {
  CrewCommand,
  CrewCommandResult,
  CrewSnapshot,
  EnvironmentId,
  ThreadId,
} from "@t3tools/contracts";
import { ArrowUpIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { agentActivitySnippet, type ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { useCrewTry } from "~/components/zerops/crew/useCrewTry";
import { createLiveStepPacer, type ShownLiveSteps, type LiveStepWords } from "~/zerops/liveStep";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { elapsedWords } from "@t3tools/shared/timeWords";
import { formatRelativeTimeLabel } from "../../../timestampFormat";
import { compactSidebarTimeLabel } from "../../Sidebar.logic";
import { Failure } from "../../ui/failure";
import { Button, InlineButton } from "../../ui/button";
import { Input } from "../../ui/input";
import { Menu, MenuTrigger } from "../../ui/menu";
import { MateDot } from "../MateDot";
import { MateFace } from "../primitives";
import { crewmateMenuModel, type CrewmateMenuItemId } from "./CrewmateMenu.logic";
import { CrewmateMenuPopup } from "./CrewmateMenu";
import { CrewDots, CrewPress, CrewTextButton, CrewTip, useArrived } from "./CrewParts";
import {
  CREW_ORIGIN,
  crewActionOffered,
  crewPrimaryNeed,
  crewRowModel,
  crewRowThread,
  type CrewRowAction,
  type CrewRowLine,
  type CrewRowModel,
  type CrewRowNeed,
  type CrewRowSlot,
} from "./CrewRows.logic";
import { Text } from "~/components/ui/text";
import { DiffStat } from "~/components/ui/diff-stat";

interface CrewRowsProps {
  readonly environmentId: EnvironmentId;
  readonly snapshot: CrewSnapshot;
  readonly view: CrewView<EnvironmentThreadShell>;
  readonly mateName: string;
  /** A press of the tab's is on its way, or the crew is not current. */
  readonly busy: boolean;
  /** The last refusal's sentence at `origin`. */
  readonly errorAt: (origin: string) => string | null;
  readonly onOpenThread: (threadId: ThreadId) => void;
  /** Sends one press; its result, or `null` when it was refused. */
  readonly onCommand: (command: CrewCommand, origin: string) => Promise<CrewCommandResult | null>;
  /** Hands the Mate a draft, confirmed first: `what` says why. */
  readonly onAsk: (ask: string, what: string) => void;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
  /** A press in a row's ···. */
  readonly onMenu: (handle: string, item: CrewmateMenuItemId) => void;
  /** The lead's plan, drawn in its row while it waits for Start. */
  readonly renderPlan: (leadWords: string | null) => ReactNode;
  /** What this viewer may run or change on the crew. */
  readonly access: CrewAccess;
  /** The chat an ask for the Mate goes to is not this viewer's to run; `null` where it is. */
  readonly askLock: CrewLock | null;
}

/** Each working crewmate's step, paced as the menu paces its rows'. */
function usePacedSteps(
  rows: ReadonlyArray<CrewmateView<EnvironmentThreadShell>>,
  activityByThread: ReadonlyMap<ThreadId, ZeropsAgentActivity>,
): ReadonlyMap<string, LiveStepWords> {
  const [shown, setShown] = useState<ShownLiveSteps<string>>(new Map());
  const [pacer] = useState(() => createLiveStepPacer<string>(setShown));
  useEffect(() => () => pacer.dispose(), [pacer]);
  const latest = useMemo(
    () =>
      new Map(
        rows.map(
          (row) =>
            [
              row.crewmate.handle,
              row.shell === null ? undefined : activityByThread.get(row.shell.id)?.liveStep,
            ] as const,
        ),
      ),
    [activityByThread, rows],
  );
  // Before paint: a step let through now never shows its predecessor for a frame.
  useLayoutEffect(() => pacer.update(latest), [latest, pacer]);
  return useMemo(
    () => new Map([...shown].map(([handle, step]) => [handle, step.step] as const)),
    [shown],
  );
}

/**
 * The rows below one that grew slide down to where they now stand (FLIP, 220
 * ms, strong ease-out), from wherever a slide in flight has them; nothing on
 * the first paint, and nothing under reduced motion. A row grows by its own
 * state too (Answer opens its box), which the list's own render never sees:
 * the list's size is watched, and its rows are measured again before paint.
 */
function useRowsFlip(list: React.RefObject<HTMLDivElement | null>) {
  const tops = useRef(new Map<string, number>());
  const flights = useRef(new Map<string, Animation>());
  const settle = useCallback(() => {
    const element = list.current;
    if (element === null) return;
    const still = prefersReducedMotion();
    const seen = new Set<string>();
    for (const row of element.querySelectorAll<HTMLElement>("[data-crew-row]")) {
      const key = row.dataset.crewRow ?? "";
      seen.add(key);
      const top = row.offsetTop;
      const before = tops.current.get(key);
      tops.current.set(key, top);
      if (before === undefined || before === top || still) continue;
      const flying = flights.current.get(key);
      const from =
        flying === undefined ? 0 : new DOMMatrixReadOnly(getComputedStyle(row).transform).m42;
      flying?.cancel();
      const flight = row.animate(
        [{ transform: `translateY(${before - top + from}px)` }, { transform: "translateY(0)" }],
        { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
      flights.current.set(key, flight);
      flight.onfinish = () => flights.current.delete(key);
    }
    for (const key of tops.current.keys()) {
      if (!seen.has(key)) tops.current.delete(key);
    }
  }, [list]);
  // After each render of the list: a row added, gone, or grown with it.
  useLayoutEffect(settle);
  // A row grown by its own state: the list's size changes, seen before paint.
  useEffect(() => {
    const element = list.current;
    if (element === null) return;
    const watch = new ResizeObserver(settle);
    watch.observe(element);
    return () => watch.disconnect();
  }, [list, settle]);
}

export function CrewRows(props: CrewRowsProps) {
  const { snapshot, view, mateName } = props;
  const activityByThread = useAtomValue(environmentActivitiesAtom(props.environmentId));
  const steps = usePacedSteps(view.crewmates, activityByThread);
  const needs = useMemo(
    () => crewNeedsByHandle(snapshot.attention, snapshot.crewmates),
    [snapshot.attention, snapshot.crewmates],
  );
  const list = useRef<HTMLDivElement>(null);
  useRowsFlip(list);
  const rows = view.crewmates.map((row) => {
    const shell = row.shell;
    const thread = crewRowThread(
      shell,
      shell === null ? undefined : activityByThread.get(shell.id),
      steps.get(row.crewmate.handle),
    );
    return {
      row,
      shell,
      model: crewRowModel({
        row,
        snapshot,
        view,
        thread,
        attention: needs.get(row.crewmate.handle) ?? [],
        mateName,
      }),
    };
  });
  // The tab's one filled press; *Try it* is never a need's first press, so the list reads none.
  const primary = crewPrimaryNeed(
    rows.map((each) => each.model),
    (action) => crewActionOffered(action, props.access, props.askLock, false),
  );
  return (
    <div className="mt-5 flex flex-col gap-0.5 @max-md:mt-4" data-crew-rows ref={list}>
      {rows.map(({ row, shell, model }) => (
        <CrewRow
          {...props}
          key={row.crewmate.handle}
          leadWords={model.plan && shell !== null ? (agentActivitySnippet(shell) ?? null) : null}
          model={model}
          primary={primary}
          row={row}
        />
      ))}
    </div>
  );
}

const TONE_CLASS: Readonly<Record<CrewRowLine["tone"], string>> = {
  // The words' second ink, what a crewmate is on, as the menu's rows have it.
  "ink-2": "text-foreground/76",
  muted: "text-muted-foreground",
  ink: "text-foreground",
  failed: "text-status-failed-text",
};

/** One line of a row: 13/18, its ink by what it says; a step's command after it, in mono. */
function RowLine({
  line,
  wraps = false,
  className = "",
}: {
  readonly line: CrewRowLine;
  readonly wraps?: boolean;
  readonly className?: string;
}) {
  return (
    <p
      className={cn(
        !wraps && "truncate",
        "text-line leading-4.5",
        TONE_CLASS[line.tone],
        className,
      )}
    >
      {line.text}
      {line.diff === undefined ? null : (
        <>
          {" · "}
          <DiffStat additions={line.diff.insertions} deletions={line.diff.deletions} />
        </>
      )}
    </p>
  );
}

/**
 * The right edge of a row's first line: its time, or — on hover, with a keyboard's focus, or
 * while open — its ···, in the same 20 px.
 */
const ROW_TIME_CLASS =
  "flex-none text-body tabular-nums group-[:hover]/crewrow:hidden group-has-[[data-crew-row-open]:focus-visible]/crewrow:hidden group-has-[[data-crew-row-menu]:focus-visible]/crewrow:hidden group-has-[[data-crew-row-menu][data-popup-open]]/crewrow:hidden";

/** The row's right edge: its working clock in ink, ticking once a second, or when it last did something. */
function RowTime({ slot }: { readonly slot: CrewRowSlot }) {
  const nowMs = useSecondsNowMs(slot.kind === "clock");
  switch (slot.kind) {
    case "none":
      return null;
    case "clock":
      return (
        <span className={cn(ROW_TIME_CLASS, "text-foreground")}>
          {elapsedWords(nowMs - Date.parse(slot.since), { style: "clock" })}
        </span>
      );
    case "age": {
      const when = compactSidebarTimeLabel(formatRelativeTimeLabel(slot.at));
      return when === "" ? null : (
        <span className={cn(ROW_TIME_CLASS, "text-muted-foreground")}>{when}</span>
      );
    }
  }
}

function CrewRow(
  props: CrewRowsProps & {
    readonly row: CrewmateView<EnvironmentThreadShell>;
    readonly model: CrewRowModel;
    readonly leadWords: string | null;
    /** The need whose first press is the tab's one filled press (`crewPrimaryNeed`). */
    readonly primary: string | null;
  },
) {
  const { model, row, mateName } = props;
  // Its face and mark, as the conversation's line wears them; a crew the viewer may not change
  // asks nothing of them, so only what is broken keeps its mark.
  const mark = model.mark === "attention" && props.access.crew !== null ? null : model.mark;
  const tries = useCrewTry(props.environmentId, model.lead ? null : model.handle);
  const needed = useArrived(model.needsYou);
  // What the row needed when the tab first drew it stands still; only what arrives after unfolds.
  const [firstNeeds] = useState(() => new Set(model.needs.map((need) => need.id)));
  const origin = CREW_ORIGIN.crewmate(model.handle);
  const error = props.errorAt(origin);
  const menu = crewmateMenuModel({
    crewmate: row.crewmate,
    mateName,
    tries:
      tries === null
        ? null
        : {
            where: tries.tries.where,
            line: tries.address?.line.join(" · "),
            enabled: tries.enabled,
            stops: tries.stop !== null,
            offered: tries.offered,
          },
    busy: props.busy,
    removable: true,
    lock: props.access.crewmate(model.handle),
  });
  const offered = (action: CrewRowAction) =>
    crewActionOffered(action, props.access, props.askLock, tries?.offered ?? false);
  const open = model.threadId;
  return (
    <div
      // A crewmate's row: a 28 px face column, words 12 px on, the menu's corners; its face's mark
      // is cut out of the row's ground, lit or not.
      className={cn(
        "group/crewrow relative mx-2 grid grid-cols-[28px_minmax(0,1fr)] items-start gap-x-3 rounded-card px-2 pt-2.5 transition-colors duration-150 ease-out-strong hover:bg-sidebar-row-hover hover:[--row-ground:var(--color-sidebar-row-hover)] has-data-popup-open:bg-sidebar-row-hover has-data-popup-open:[--row-ground:var(--color-sidebar-row-hover)]",
        model.needsYou || model.plan ? "pb-3" : "pb-2.5",
      )}
      data-crew-row={model.handle}
    >
      <span className="relative flex">
        <MateFace greets size={24} state={model.pose} tint={model.tint} />
        {mark === null ? null : (
          <span
            className="contents data-arrived:*:motion-safe:animate-crew-dot-in data-arrived:*:motion-reduce:animate-zerops-appear"
            data-arrived={needed ? "" : undefined}
          >
            <MateDot ground="row" place="corner" tone={mark} />
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-col">
        <div className="flex h-5 items-center gap-2">
          {open === null ? (
            <Text className="min-w-0" truncate variant="heading">
              {model.name}
            </Text>
          ) : (
            <CrewTip tip={crewOpenConversationWord(model.name)}>
              {/* The row opens its crewmate's conversation: the name's press spans the whole
                  row, and the row's own presses stand over it. */}
              <InlineButton
                aria-label={crewOpenConversationWord(model.name)}
                className="min-w-0 after:absolute after:inset-0"
                data-crew-row-open=""
                onClick={() => props.onOpenThread(open)}
                tone="plain"
              >
                <span className="min-w-0 truncate text-body">{model.name}</span>
              </InlineButton>
            </CrewTip>
          )}
          <span className="grow" />
          <RowTime slot={model.slot} />
          {menu.items.length === 0 ? null : (
            <Menu>
              <MenuTrigger
                render={
                  // In the time's place on hover, and for the keyboard once it reaches the row.
                  <Button
                    aria-label={crewMenuOfWord(model.name)}
                    className="relative z-1 -my-1 -me-1.5 hidden group-[:hover]/crewrow:flex group-has-[[data-crew-row-open]:focus-visible]/crewrow:flex focus-visible:flex data-popup-open:flex"
                    data-crew-row-menu=""
                    size="icon-sm"
                    variant="sidebar"
                  />
                }
              >
                <CrewDots />
              </MenuTrigger>
              <CrewmateMenuPopup
                from="row"
                model={menu}
                onSelect={(item) => {
                  if (item === "try") tries?.press();
                  else if (item === "stop") tries?.stop?.();
                  else props.onMenu(model.handle, item);
                }}
              />
            </Menu>
          )}
        </div>
        {model.line2 === null ? null : <RowLine className="mt-0.5" line={model.line2} />}
        {model.line3 === null ? null : <RowLine line={model.line3} />}
        {model.plan ? (
          <div
            className="data-arrived:motion-safe:animate-crew-reveal data-arrived:motion-reduce:animate-zerops-appear"
            data-arrived={needed ? "" : undefined}
          >
            {props.renderPlan(props.leadWords)}
          </div>
        ) : null}
        {model.needs.map((need, index) => (
          <CrewNeed
            {...props}
            arrived={!firstNeeds.has(need.id)}
            first={index === 0}
            primary={need.id === props.primary}
            key={need.id}
            need={{ ...need, actions: need.actions.filter(offered) }}
            origin={origin}
            tryPress={tries === null ? null : tries.press}
            tryEnabled={tries?.enabled ?? false}
          />
        ))}
        {model.served === null ? null : (
          <p className="mt-1 text-line leading-4.5 text-muted-foreground">
            {model.served.line.text}
            {offered(model.served.action) ? (
              <>
                <span aria-hidden="true">{" · "}</span>
                <Action {...props} action={model.served.action} origin={origin} quiet="text" />
              </>
            ) : null}
          </p>
        )}
        {model.next.map((task, index) => (
          <p
            className={cn(
              "flex min-w-0 items-baseline text-line leading-4.5 text-muted-foreground",
              index === 0 ? "mt-1.5" : "mt-0.5",
            )}
            key={task.id}
          >
            <span className="min-w-0 truncate">
              <span className="me-1.5 font-medium text-foreground/76">
                {index === 0 ? CREW_NEXT_WORD : CREW_THEN_WORD}
              </span>
              {task.title}
            </span>
            {offered(task.drop) ? (
              <span className="shrink-0 ps-1">
                <span aria-hidden="true">{"· "}</span>
                <Action {...props} action={task.drop} origin={origin} quiet="text" />
              </span>
            ) : null}
          </p>
        ))}
        {error === null ? null : (
          <Failure className="mt-1.5" cause={error} role="alert" size="line" />
        )}
      </div>
    </div>
  );
}

/** What a row needs from you: its line, then its presses — or the answer box, once Answer opens it. */
function CrewNeed(
  props: CrewRowsProps & {
    readonly need: CrewRowNeed;
    /** It arrived while the tab watched: it unfolds. */
    readonly arrived: boolean;
    readonly first: boolean;
    /** Its first press is the tab's one filled press. */
    readonly primary: boolean;
    readonly origin: string;
    readonly tryPress: (() => void) | null;
    readonly tryEnabled: boolean;
  },
) {
  const { need } = props;
  const [answering, setAnswering] = useState(false);
  return (
    <div
      className={cn(
        "data-arrived:motion-safe:animate-crew-reveal data-arrived:motion-reduce:animate-zerops-appear",
        !props.first && "mt-2.5",
      )}
      data-arrived={props.arrived ? "" : undefined}
    >
      <RowLine line={need.line} wraps />
      {need.detail === undefined ? null : (
        <RowLine line={{ text: need.detail, tone: "muted" }} wraps />
      )}
      {answering ? (
        <AnswerBox
          {...props}
          answer={need.actions.find((action) => action.kind === "answer") ?? null}
          onDone={() => setAnswering(false)}
        />
      ) : need.actions.length === 0 ? null : (
        <div className="mt-2.5 flex flex-wrap items-center gap-1">
          {need.actions.map((action, index) => (
            <Action
              {...props}
              action={action}
              key={action.label}
              onAnswer={() => setAnswering(true)}
              quiet={index === 0 && props.primary ? "no" : "yes"}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Action(
  props: CrewRowsProps & {
    readonly action: CrewRowAction;
    readonly origin: string;
    /** The tab's one filled press; the rest are quiet; `text` is a word in a line. */
    readonly quiet: "no" | "yes" | "text";
    readonly onAnswer?: () => void;
    readonly tryPress?: (() => void) | null;
    readonly tryEnabled?: boolean;
  },
) {
  const { action } = props;
  const press = (event: React.MouseEvent<HTMLButtonElement>) => {
    switch (action.kind) {
      case "answer":
        props.onAnswer?.();
        return;
      case "review":
        props.onReview(action.taskId, event.currentTarget);
        return;
      case "try":
        props.tryPress?.();
        return;
      case "ask":
        props.onAsk(action.ask, action.line);
        return;
      case "command":
        void props.onCommand(action.command, props.origin);
        return;
    }
  };
  const disabled =
    (action.kind === "command" && props.busy) ||
    (action.kind === "try" && props.tryEnabled !== true);
  if (props.quiet === "text") {
    return (
      <CrewTextButton disabled={disabled} label={action.label} line={action.line} onPress={press} />
    );
  }
  return (
    <CrewPress
      disabled={disabled}
      label={action.label}
      line={action.line}
      onPress={press}
      variant={props.quiet === "no" ? "primary" : "secondary"}
    />
  );
}

/** The answer, right in the row that asked: the focus in it, Enter sends, Escape closes. */
function AnswerBox(
  props: CrewRowsProps & {
    readonly answer: CrewRowAction | null;
    readonly origin: string;
    readonly onDone: () => void;
  },
) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const answer = props.answer;
  if (answer?.kind !== "answer") return null;
  const ready = text.trim() !== "" && !props.busy;
  const send = () => {
    if (!ready) return;
    void props
      .onCommand(
        { _tag: "answer", handle: answer.handle, taskId: answer.taskId, text: text.trim() },
        props.origin,
      )
      .then((result) => {
        if (result !== null) props.onDone();
      });
  };
  return (
    <form
      // An answer, right in the row that asked, over the row's whole-row press.
      className="relative z-1 mt-2.5 flex h-10 items-center gap-2 rounded-full bg-card ps-3.5 pe-1.5 shadow-(--zerops-shadow-drawer) ring-1 ring-foreground/8 data-arrived:motion-safe:animate-crew-reveal data-arrived:motion-reduce:animate-zerops-appear"
      data-arrived=""
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Input
        aria-label={CREW_ROW_VERBS.answer}
        className="min-w-0 flex-1"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onDone();
        }}
        ref={input}
        unstyled
        value={text}
      />
      <CrewTip tip={crewRowVerbLine("send", props.mateName)}>
        <Button
          aria-label={CREW_ROW_VERBS.send}
          disabled={!ready}
          shape="round"
          size="icon-sm"
          type="submit"
          variant={ready ? "primary" : "secondary"}
        >
          <ArrowUpIcon aria-hidden="true" strokeWidth={2.4} />
        </Button>
      </CrewTip>
    </form>
  );
}
