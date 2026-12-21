/**
 * *Let the crew work on its own* (PRD §4.8): how a run works — where it builds, where a card chose
 * its conversation's own Draft, what happens to a finished piece of work, and whether crewmates
 * may show their work without asking. It opens from a run card's Start and *Start again on what's
 * left…*, and from a plan's Accept when no run is on; then (`CrewRunDialogAsk.after`) runs once
 * the run is on — a plan's accept. Its choices start from the last run (`CrewRunDialog.logic.ts`).
 * A run has no spend or time limit to pick: it stops at the plan's usage its start sets.
 */
import { useHourClock } from "../../../hooks/useHourClock";
import {
  CREW_RUN_LINE,
  CREW_RUN_TITLE,
  CREW_RUN_WORDS,
  crewDevGrantWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type { CrewCommand, CrewLandingMode, CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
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
import { Radio, RadioGroup } from "~/components/ui/radio-group";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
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
  crewRunDraft,
  crewStartBlocker,
  crewStartCommand,
  crewRunFromMain,
  crewStartFromCard,
  type CrewRunDraft,
  type CrewRunSource,
} from "./CrewRunDialog.logic";
import { useAgentLimitClock } from "../../chat/agentUsageLimit";
import { crewPlanUsedUp } from "./crewLimit.logic";

/** What opens the dialog: a run to start, and what follows once it is on. */
export interface CrewRunDialogAsk {
  readonly after: CrewCommand | null;
  /**
   * A crew-run card's press: the card the run it starts names (`CrewRun.ask`), the conversation
   * the card stands in, which the run reports to when it ends (`CrewRun.from`), and what goes
   * first once Start is pressed — the card's goal saved as the crew's brief — through the dialog's
   * own presses, so a failure shows in it and a cancel changes nothing.
   */
  readonly card?: CrewRunSource & {
    /** Writes what goes first and has the Mate press `then` after it, one job; absent: nothing first. */
    readonly before?: (
      commands: UseCrewCommand,
      then: ReadonlyArray<NonNullable<CrewRunDialogAsk["after"]>>,
    ) => Promise<boolean>;
  };
  /**
   * The start handed to the screen that opened the dialog, which presses it with what follows
   * (a plan's Accept) and says it in place; whether it took the press. Absent: the dialog presses.
   */
  readonly press?: (start: NonNullable<CrewRunDialogAsk["after"]>) => boolean;
}

export function CrewRunDialog({
  environmentId,
  snapshot,
  hasLead,
  current,
  mateName,
  ask,
  onClose,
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
}) {
  // Closed without a snapshot: no press goes, so the crew it names is never empty when one does.
  const commands = useCrewCommand(environmentId, undefined, snapshot?.crewId ?? "");
  const from = crewRunFromMain(useMateMainConversation(environmentId));
  const fromMain = from === undefined ? {} : { from };
  const providers = useServerConfigs().get(environmentId)?.providers;
  const limitClock = useAgentLimitClock();
  const clock = useHourClock();
  const { meter } = useCrewMeter(environmentId, snapshot);
  // Why the last press did not take, kept until the next press: a refusal in the crew's words, or
  // a press the Mate never answered (it restarted, or the connection went) — never dropped silently.
  const [dropped, setDropped] = useState<string | null>(null);
  const failedWords = () => crewPressFailedWords(commands.lastFailure());
  const submit = (command: Extract<CrewCommand, { readonly _tag: "start" }>, onMain: boolean) => {
    const card = ask?.card;
    const sent: CrewCommand =
      card !== undefined ? crewStartFromCard(command, card, onMain) : { ...command, ...fromMain };
    setDropped(null);
    if (ask?.press !== undefined) {
      if (ask.press(sent)) onClose();
      return;
    }
    // The start and what follows it, one job of the Mate's: a closed tab cuts neither.
    const after = ask?.after ?? null;
    const presses = after === null ? [sent] : [sent, after];
    void (async () => {
      const taken =
        card?.before !== undefined
          ? await card.before(commands, presses)
          : await commands.sendAll(presses);
      if (!taken) return setDropped(failedWords());
      onClose();
    })();
  };
  return (
    <CrewRunDialogView
      body={
        snapshot === null || ask === null
          ? null
          : {
              canAct: current && !commands.pending,
              current,
              error: dropped ?? commands.error,
              hasLead,
              initial: crewRunDraft(snapshot.run, hasLead),
              orMain: ask.card?.orMain ?? null,
              mateName,
              meter,
              planUsedUp: crewPlanUsedUp(
                snapshot.crewmates,
                providers ?? [],
                limitClock.now,
                clock,
              ),
              onCancel: onClose,
              onStart: submit,
            }
      }
      onClose={onClose}
    />
  );
}

/** The run dialog as it stands: open while it has a body. */
export function CrewRunDialogView({
  body,
  onClose,
}: {
  readonly body: ComponentProps<typeof CrewStartBody> | null;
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
        {body === null ? null : <CrewStartBody {...body} />}
      </DialogPopup>
    </Dialog>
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

export function CrewStartBody(props: {
  readonly initial: CrewRunDraft;
  /** Where a card chose the conversation's own Draft, what it says of it: main is offered instead. */
  readonly orMain?: string | null | undefined;
  /** The crew's logins as they bill (`crewMetered`): where its run stops (`crewStartOptions`). */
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
  readonly onStart: (
    command: Extract<CrewCommand, { readonly _tag: "start" }>,
    onMain: boolean,
  ) => void;
  readonly onCancel: () => void;
}) {
  const [draft, setDraft] = useState(props.initial);
  const change = (fields: Partial<CrewRunDraft>) => setDraft({ ...draft, ...fields });
  const [onMain, setOnMain] = useState(false);
  const orMain = props.orMain ?? null;
  const blocker = crewStartBlocker(props.current, props.planUsedUp);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{CREW_RUN_TITLE}</DialogTitle>
        <DialogDescription>{CREW_RUN_LINE}</DialogDescription>
      </DialogHeader>
      <DialogPanel data-crew-run-dialog="start">
        {orMain === null ? null : (
          <>
            <ChoiceGroup
              onChange={(where) => setOnMain(where === "main")}
              options={[
                { value: "draft", label: orMain, line: CREW_RUN_WORDS.inDraftLine },
                { value: "main", label: CREW_RUN_WORDS.onMain, line: CREW_RUN_WORDS.onMainLine },
              ]}
              title={CREW_RUN_WORDS.where}
              value={onMain ? "main" : "draft"}
            />
            <Hairline />
          </>
        )}
        <LandingChoice
          hasLead={props.hasLead}
          mateName={props.mateName}
          onChange={(landing) => change({ landing })}
          value={draft.landing}
        />
        <Hairline />
        <Choice>
          <Checkbox
            checked={draft.devGrant}
            className="mt-0.5"
            onCheckedChange={(checked) => change({ devGrant: checked })}
          />
          <span className="text-body">{crewDevGrantWord(props.mateName)}</span>
        </Choice>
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
          disabled={!props.canAct || blocker !== null}
          label={CREW_RUN_WORDS.start}
          onPress={() =>
            props.onStart(crewStartCommand(draft, props.meter), orMain !== null && onMain)
          }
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

/** "When a piece is done": who lands a finished piece, as a run starts. */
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
