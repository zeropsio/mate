/**
 * *Let the crew work on its own* (PRD §4.8): the limits a run works under —
 * how much it may spend and for how long, each an amount or *No limit*, and a
 * stop before the plan's limit — what happens to a finished piece of
 * work, and what the lead and the crewmates may do without asking. It opens
 * from the tab's *Let it work on its own…* and from a plan's Start when no run
 * is on; then (`CrewRunDialogAsk.after`) runs once the run is on — a plan's
 * accept. Its choices start from the last run; the first run has no budget
 * picked (`CrewRunDialog.logic.ts`).
 *
 * *Keep going*: the same dialog after a stop. The limit that stopped the run
 * is set apart and asks for more money or more time, never a new figure.
 */
import {
  crewRunPhase,
  crewRunResumeLimit,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_RESUME_TITLE,
  CREW_RUN_LINE,
  CREW_RUN_TITLE,
  CREW_RUN_WORDS,
  crewDevGrantWord,
  crewKeepGoingLine,
  crewResumeBudgetHint,
  crewResumeTimeHint,
  crewResumeUsageHint,
  crewUsageOfWord,
  crewUsageStopWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  crewShowsMoney,
  crewShowsPlan,
  crewSpendOf,
  type CrewMeter,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type {
  CrewCommand,
  CrewLandingMode,
  CrewRun,
  CrewSnapshot,
  EnvironmentId,
} from "@t3tools/contracts";
import { useState, type ComponentProps, type ReactNode } from "react";

import { Failure } from "~/components/ui/failure";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Toggle } from "~/components/ui/toggle";
import { useServerConfigs } from "~/state/entities";
import {
  crewPressFailedWords,
  type UseCrewCommand,
  useCrewCommand,
} from "~/zerops/crew/useCrewCommand";
import { useCrewMeter } from "~/zerops/crew/useCrewMeter";
import { useMateMainConversation } from "~/zerops/useBoardTasks";

import { CrewPress } from "./CrewParts";
import {
  crewLandingOptions,
  crewResumeCommand,
  crewResumeDraft,
  crewDraftShown,
  crewRunDraft,
  crewStartBlocker,
  crewStartCommand,
  crewRunFromMain,
  crewStartFromCard,
  type CrewLimitKind,
  type CrewResumeDraft,
  type CrewRunDraft,
  type CrewRunSource,
} from "./CrewRunDialog.logic";
import { useAgentLimitClock } from "../../chat/agentUsageLimit";
import { crewPlanUsedUp } from "./crewLimit.logic";

/** What opens the dialog: a run to start or to keep going, and what follows once it is on. */
export interface CrewRunDialogAsk {
  readonly mode: "start" | "resume";
  readonly after: CrewCommand | null;
  /**
   * A crew-run card's press: the card the run it starts names (`CrewRun.ask`), the conversation
   * the card stands in, which the run reports to when it ends (`CrewRun.from`), and what goes
   * first once Start is pressed — the card's goal saved as the crew's brief — through the dialog's
   * own presses, so a failure shows in it and a cancel changes nothing.
   */
  readonly card?: CrewRunSource & {
    readonly before: (commands: UseCrewCommand) => Promise<boolean>;
  };
}

export function CrewRunDialog({
  environmentId,
  snapshot,
  hasLead,
  current,
  mateName,
  ask,
  onClose,
  onDone,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew as the screen that opens the dialog shows it; `null` keeps it closed. */
  readonly snapshot: CrewSnapshot | null;
  readonly hasLead: boolean;
  /** The snapshot is current: a press acts on what is shown. */
  readonly current: boolean;
  readonly mateName: string;
  /** `null` keeps it closed. */
  readonly ask: CrewRunDialogAsk | null;
  readonly onClose: () => void;
  /** The run is on: what the ask said follows. */
  readonly onDone: (after: CrewCommand | null) => void;
}) {
  // Closed without a snapshot: no press goes, so the crew it names is never empty when one does.
  const commands = useCrewCommand(environmentId, undefined, snapshot?.crewId ?? "");
  const from = crewRunFromMain(useMateMainConversation(environmentId));
  const fromMain = from === undefined ? {} : { from };
  const providers = useServerConfigs().get(environmentId)?.providers;
  const limitClock = useAgentLimitClock();
  const { meter, plan } = useCrewMeter(environmentId, snapshot);
  const spend = crewSpendOf(
    meter,
    (snapshot?.crewmates ?? []).map((crewmate) => crewmate.login.id),
    providers,
  );
  const spendBlocker = spend.kind === "unkept" ? spend.why : null;
  const run = snapshot?.run ?? null;
  const phase = run === null ? null : crewRunPhase(run);
  const resuming = ask?.mode === "resume" && (phase === "paused" || phase === "limit") ? run : null;
  // Why the last press did not take, kept until the next press: a refusal in the crew's words, or
  // a press the Mate never answered (it restarted, or the connection went) — never dropped silently.
  const [dropped, setDropped] = useState<string | null>(null);
  const failedWords = () => crewPressFailedWords(commands.lastFailure());
  const submit = (command: CrewCommand, onMain = false) => {
    const card = command._tag === "start" ? ask?.card : undefined;
    const sent: CrewCommand =
      command._tag !== "start"
        ? command
        : card !== undefined
          ? crewStartFromCard(command, card, onMain)
          : { ...command, ...fromMain };
    setDropped(null);
    void (async () => {
      if (card !== undefined && !(await card.before(commands))) return setDropped(failedWords());
      const result = await commands.send(sent);
      if (result === null) return setDropped(failedWords());
      const after = ask?.after ?? null;
      onClose();
      onDone(after);
    })();
  };
  return (
    <CrewRunDialogView
      body={
        snapshot === null || ask === null
          ? null
          : resuming === null
            ? {
                kind: "start",
                props: {
                  canAct: current && !commands.pending,
                  current,
                  error: dropped ?? commands.error,
                  hasLead,
                  initial: crewRunDraft(run, hasLead),
                  orMain: ask.card?.orMain ?? null,
                  mateName,
                  meter,
                  plan,
                  planUsedUp: crewPlanUsedUp(snapshot.crewmates, providers ?? [], limitClock.now),
                  spendBlocker,
                  onCancel: onClose,
                  onStart: submit,
                },
              }
            : {
                kind: "resume",
                props: {
                  canAct: current && !commands.pending,
                  error: dropped ?? commands.error,
                  hasLead,
                  mateName,
                  onCancel: onClose,
                  onResume: submit,
                  run: resuming,
                  meter,
                  plan,
                  spendBlocker,
                },
              }
      }
      onClose={onClose}
    />
  );
}

/** The run dialog's body: starting a run, or keeping one going after a stop. */
export type CrewRunDialogBody =
  | { readonly kind: "start"; readonly props: ComponentProps<typeof CrewStartBody> }
  | { readonly kind: "resume"; readonly props: ComponentProps<typeof CrewResumeBody> };

/** The run dialog as it stands: open while it has a body. */
export function CrewRunDialogView({
  body,
  onClose,
}: {
  readonly body: CrewRunDialogBody | null;
  readonly onClose: () => void;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open={body !== null}
    >
      <DialogPopup className="max-w-120">
        {body === null ? null : body.kind === "start" ? (
          <CrewStartBody {...body.props} />
        ) : (
          <CrewResumeBody {...body.props} />
        )}
      </DialogPopup>
    </Dialog>
  );
}

/** An amount's box as wide as what is typed, so its unit follows it: "8 hours", "90 %". */
/**
 * An amount, typed, beside its unit — and *No limit* after it. While *No limit* is the pick the
 * field holds no figure, so it never reads as the limit; the figure comes back on a focus.
 */
export function LimitField(props: {
  readonly label: string;
  readonly kind: CrewLimitKind | null;
  readonly text: string;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly onChange: (kind: CrewLimitKind, text: string) => void;
}) {
  return (
    <div className="flex h-9 items-center gap-2">
      <span className="grow text-body">{props.label}</span>
      {/* While No limit is the pick, the amount sits back. */}
      <div className={props.kind === "unlimited" ? "w-24 opacity-50" : "w-24"}>
        <InputGroup>
          {props.prefix === undefined ? null : (
            <InputGroupAddon>
              <span className="text-muted-foreground">{props.prefix}</span>
            </InputGroupAddon>
          )}
          <InputGroupInput
            aria-label={props.label}
            inputMode="decimal"
            onChange={(event) => props.onChange("amount", event.target.value)}
            onFocus={() => props.onChange("amount", props.text)}
            value={props.kind === "unlimited" ? "" : props.text}
          />
          {props.suffix === undefined ? null : (
            <InputGroupAddon align="inline-end">
              <span className="text-muted-foreground">{props.suffix}</span>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>
      <Toggle
        onPressedChange={() => props.onChange("unlimited", props.text)}
        pressed={props.kind === "unlimited"}
        variant="ghost"
      >
        {CREW_RUN_WORDS.noLimit}
      </Toggle>
    </div>
  );
}

function Hairline() {
  return <Separator className="my-4" />;
}

function Choice({ children }: { readonly children: ReactNode }) {
  return <label className="flex cursor-pointer items-start gap-2.5">{children}</label>;
}

function Foot({
  error,
  children,
}: {
  readonly error: string | null;
  readonly children: ReactNode;
}) {
  return (
    <>
      {error === null ? null : (
        <div className="px-6">
          <Failure cause={error} role="alert" size="line" />
        </div>
      )}
      <DialogFooter variant="bare">{children}</DialogFooter>
    </>
  );
}

/** Why the crew can't keep a dollar budget, under the budget's field. */
function SpendBlocker({ words }: { readonly words: string | null }) {
  return words === null ? null : (
    <p className="text-line leading-4.5 text-muted-foreground">{words}</p>
  );
}

/**
 * The start's choices. A crew keeps no dollar budget where a crewmate's agent can't report what it
 * spends, or where no login costs money (`crewShowsMoney`): it starts on *No limit* then. A crew
 * with no plan to watch (`crewShowsPlan`) has no usage stop.
 */
export function useCrewStartOptions(
  initial: CrewRunDraft,
  spendBlocker: string | null,
  meter: CrewMeter,
) {
  const [chosen, setDraft] = useState(initial);
  const [budgetPicked, setBudgetPicked] = useState(false);
  const noBudget = spendBlocker !== null || !crewShowsMoney(meter);
  const shown = crewDraftShown(chosen, noBudget, budgetPicked);
  return {
    noBudget,
    // A crew all on metered logins has no plan whose usage could stop it.
    draft: crewShowsPlan(meter) ? shown : { ...shown, usageStop: false },
    change: (fields: Partial<CrewRunDraft>) => setDraft((draft) => ({ ...draft, ...fields })),
    chooseBudget: (budget: CrewLimitKind, budgetText: string) => {
      setBudgetPicked(true);
      setDraft((draft) => ({ ...draft, budget, budgetText }));
    },
  };
}

export function CrewStartFields(props: {
  readonly options: ReturnType<typeof useCrewStartOptions>;
  /** The plan the usage stop watches (`crewPlanOf`). */
  readonly plan: string;
  /** The crew's logins as they bill (`crewMetered`): a plan's usage stop is offered by it. */
  readonly meter: CrewMeter;
  readonly hasLead: boolean;
  readonly mateName: string;
}) {
  const { draft, change, chooseBudget } = props.options;
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2">
        {props.options.noBudget ? null : (
          <LimitField
            kind={draft.budget}
            label={CREW_RUN_WORDS.spent}
            onChange={chooseBudget}
            prefix="$"
            text={draft.budgetText}
          />
        )}
        <LimitField
          kind={draft.time}
          label={CREW_RUN_WORDS.after}
          onChange={(time, timeText) => change({ time, timeText })}
          suffix={CREW_RUN_WORDS.hours}
          text={draft.timeText}
        />
        {crewShowsPlan(props.meter) ? (
          <Choice>
            <Checkbox
              checked={draft.usageStop}
              className="mt-0.5"
              onCheckedChange={(checked) => change({ usageStop: checked })}
            />
            <span className="text-body">{crewUsageStopWord(draft.usagePercent, props.plan)}</span>
          </Choice>
        ) : null}
      </div>
      <Hairline />
      <LandingChoice
        hasLead={props.hasLead}
        mateName={props.mateName}
        onChange={(landing) => change({ landing })}
        value={draft.landing}
      />
      <Hairline />
      <div className="flex flex-col gap-2.5">
        {props.hasLead ? (
          <Choice>
            <Checkbox
              checked={draft.leadMayStart}
              className="mt-0.5"
              onCheckedChange={(checked) => change({ leadMayStart: checked })}
            />
            <span className="text-body">{CREW_RUN_WORDS.leadMayStart}</span>
          </Choice>
        ) : null}
        <Choice>
          <Checkbox
            checked={draft.devGrant}
            className="mt-0.5"
            onCheckedChange={(checked) => change({ devGrant: checked })}
          />
          <span className="text-body">{crewDevGrantWord(props.mateName)}</span>
        </Choice>
      </div>
    </div>
  );
}

export function CrewStartBody(props: {
  readonly initial: CrewRunDraft;
  /** Where a card chose the conversation's own Draft, what it says of it: main is offered instead. */
  readonly orMain?: string | null | undefined;
  readonly spendBlocker: string | null;
  readonly plan: string;
  readonly meter: CrewMeter;
  readonly hasLead: boolean;
  readonly mateName: string;
  readonly canAct: boolean;
  /** The crew as shown is the crew as it stands: a press acts on it. */
  readonly current: boolean;
  /** A crewmate whose plan is used up, in Start's words (`crewPlanUsedUp`); `null`: none. */
  readonly planUsedUp: string | null;
  readonly error: string | null;
  /** `onMain`: the person picked main over the Draft the card chose. */
  readonly onStart: (command: CrewCommand, onMain: boolean) => void;
  readonly onCancel: () => void;
}) {
  const options = useCrewStartOptions(props.initial, props.spendBlocker, props.meter);
  const [onMain, setOnMain] = useState(false);
  const orMain = props.orMain ?? null;
  const command = crewStartCommand(options.draft, props.hasLead, options.noBudget);
  const blocker = crewStartBlocker(
    options.draft,
    options.noBudget,
    props.current,
    props.planUsedUp,
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>{CREW_RUN_TITLE}</DialogTitle>
        <DialogDescription>{CREW_RUN_LINE}</DialogDescription>
      </DialogHeader>
      <DialogPanel data-crew-run-dialog="start">
        {orMain === null ? null : (
          <div className="flex flex-col">
            <ChoiceGroup
              onChange={(where) => setOnMain(where === "main")}
              options={[
                { value: "draft", label: orMain, line: CREW_RUN_WORDS.inDraftLine },
                { value: "main", label: CREW_RUN_WORDS.onMain, line: CREW_RUN_WORDS.onMainLine },
              ]}
              title={CREW_RUN_WORDS.where}
              value={onMain ? "main" : "draft"}
            />
            {/* The limits' first row is a field's height: the rule sits closer to keep the gaps even. */}
            <Separator className="mt-4 mb-2" />
          </div>
        )}
        <CrewStartFields
          hasLead={props.hasLead}
          mateName={props.mateName}
          meter={props.meter}
          options={options}
          plan={props.plan}
        />
      </DialogPanel>
      <Foot error={props.error}>
        {blocker === null ? null : (
          // Start never sits disabled without saying why.
          <div className="mr-auto self-center">
            <Text variant="note">{blocker}</Text>
          </div>
        )}
        <CrewPress
          label={CREW_RUN_WORDS.cancel}
          onPress={props.onCancel}
          size="md"
          variant="ghost"
        />
        <CrewPress
          disabled={!props.canAct || command === null || props.planUsedUp !== null}
          label={CREW_RUN_WORDS.start}
          onPress={() => {
            if (command !== null) props.onStart(command, orMain !== null && onMain);
          }}
          size="md"
        />
      </Foot>
    </>
  );
}

/** One of a few, under its title: each a label with its line under it. */
function ChoiceGroup<V extends string>(props: {
  readonly title: string;
  readonly options: ReadonlyArray<{
    readonly value: V;
    readonly label: string;
    readonly line: string;
  }>;
  readonly value: V;
  readonly onChange: (value: V) => void;
}) {
  return (
    <>
      <span className="font-medium text-body">{props.title}</span>
      <div className="mt-2.5">
        <RadioGroup
          aria-label={props.title}
          onValueChange={(value) => props.onChange(value as V)}
          value={props.value}
        >
          {props.options.map((option) => (
            <Choice key={option.value}>
              <Radio className="mt-0.5" value={option.value} />
              <span className="flex flex-col">
                <span className="text-body">{option.label}</span>
                <span className="text-line leading-4.5 text-muted-foreground">{option.line}</span>
              </span>
            </Choice>
          ))}
        </RadioGroup>
      </div>
    </>
  );
}

/** "When a piece is done": who lands a finished piece, as a run starts or goes on. */
function LandingChoice(props: {
  readonly hasLead: boolean;
  readonly mateName: string;
  readonly value: CrewLandingMode;
  readonly onChange: (landing: CrewLandingMode) => void;
}) {
  return (
    <ChoiceGroup
      onChange={props.onChange}
      options={crewLandingOptions(props.hasLead, props.mateName).map((option) => ({
        value: option.mode,
        label: option.label,
        line: option.line,
      }))}
      title={CREW_RUN_WORDS.whenDone}
      value={props.value}
    />
  );
}

export function CrewResumeBody(props: {
  readonly run: CrewRun;
  readonly hasLead: boolean;
  readonly mateName: string;
  /** The plan the usage stop watches (`crewPlanOf`). */
  readonly plan: string;
  /** Whether money means anything for this crew (`crewMetered`). */
  readonly meter: CrewMeter;
  /** A crewmate's agent doesn't report its spend: a dollar budget can't go on. */
  readonly spendBlocker: string | null;
  readonly canAct: boolean;
  readonly error: string | null;
  readonly onResume: (command: CrewCommand) => void;
  readonly onCancel: () => void;
}) {
  const { run } = props;
  const [draft, setDraft] = useState<CrewResumeDraft>(() => crewResumeDraft(run));
  const limit = crewRunResumeLimit(run);
  const command = crewResumeCommand(draft, run);
  const { budgetUsd, timeLimitHours } = run.options;
  const line =
    limit === "budget" && budgetUsd !== "unlimited"
      ? crewResumeBudgetHint(run.spentUsd, budgetUsd)
      : limit === "time" && timeLimitHours !== "unlimited"
        ? crewResumeTimeHint(timeLimitHours)
        : limit === "usage"
          ? crewResumeUsageHint(
              Math.round(run.usagePercent ?? run.options.stopAtUsagePercent ?? 0),
              props.plan,
            )
          : crewKeepGoingLine(run.options, props.meter, props.plan);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{CREW_RESUME_TITLE}</DialogTitle>
        <DialogDescription>{line}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-2" data-crew-run-dialog="resume">
          <SpendBlocker
            words={
              budgetUsd === "unlimited" || !crewShowsMoney(props.meter) ? null : props.spendBlocker
            }
          />
          {limit === "budget" ? (
            <LimitField
              kind={draft.more}
              label={CREW_RUN_WORDS.moreMoney}
              onChange={(more, moreText) => setDraft({ ...draft, more, moreText })}
              prefix="$"
              suffix={CREW_RUN_WORDS.more}
              text={draft.moreText}
            />
          ) : null}
          {limit === "time" ? (
            <LimitField
              kind={draft.more}
              label={CREW_RUN_WORDS.moreTime}
              onChange={(more, moreText) => setDraft({ ...draft, more, moreText })}
              suffix={CREW_RUN_WORDS.hoursMore}
              text={draft.moreText}
            />
          ) : null}
          {limit === "usage" ? (
            <Choice>
              <Checkbox
                checked={draft.usageStop}
                className="mt-0.5"
                onCheckedChange={(checked) => setDraft({ ...draft, usageStop: checked })}
              />
              <span className="flex flex-wrap items-center gap-1.5 text-body">
                {CREW_RUN_WORDS.usageFurther}
                <span className="w-14">
                  <Input
                    aria-label={CREW_RUN_WORDS.usageFurther}
                    inputMode="numeric"
                    onChange={(event) =>
                      setDraft({ ...draft, usagePercent: Number(event.target.value) || 0 })
                    }
                    size="sm"
                    value={String(draft.usagePercent)}
                  />
                </span>
                {crewUsageOfWord(props.plan)}
              </span>
            </Choice>
          ) : null}
        </div>
        {limit === null ? null : <Hairline />}
        <LandingChoice
          hasLead={props.hasLead}
          mateName={props.mateName}
          onChange={(landing) => setDraft({ ...draft, landing })}
          value={draft.landing}
        />
      </DialogPanel>
      <Foot error={props.error}>
        <CrewPress
          label={CREW_RUN_WORDS.cancel}
          onPress={props.onCancel}
          size="md"
          variant="ghost"
        />
        <CrewPress
          disabled={!props.canAct || command === null}
          label={CREW_RUN_WORDS.keepGoing}
          onPress={() => {
            if (command !== null) props.onResume(command);
          }}
          size="md"
        />
      </Foot>
    </>
  );
}
