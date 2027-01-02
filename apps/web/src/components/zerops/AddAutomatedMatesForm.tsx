/**
 * *Adding automated Mates to <project>*: the New Mate dialog's sibling (`ZeropsNewMateForm`) — who
 * they are, their faces big and their names under them, then one press. Automated Mates belong to
 * the organization — whoever sees the project sees them — so it asks nobody's access; it asks how
 * many (1–3), proposes each one's name and face (each re-rollable, each name editable), and says as
 * facts what a person decides by: where their tasks come from, the model, what they may spend
 * (`addAutomatedMates.logic.ts`); under Add, when they start and that they cost. A fact that is not
 * set yet carries the press that sets it.
 *
 * The faces' room is one height however many there are, so choosing how many moves nothing below
 * it; a Mate added to the row fades in, the one change here a person made.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { EnvironmentRecipeChoice, ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { TaskLimits } from "@t3tools/client-runtime/data";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateTintId } from "@t3tools/shared/brand";
import { useEffect, useEffectEvent, useId, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import type { CreationReadsTrouble } from "~/zerops/creationReads";
import { newMateKeyNote, type AutomatedKeyState } from "~/zerops/automatedMate.logic";

import { Button, InlineButton } from "../ui/button";
import { DialogHeader, DialogTitle } from "../ui/dialog";
import { Fact, Facts } from "../ui/facts";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  AUTOMATED_COUNTS,
  addAutomatedButton,
  addAutomatedTitle,
  automatedFaces,
  automatedModelSaid,
  automatedNames,
  automatedNext,
  automatedSourcesSaid,
  automatedSubmit,
  automatedSpend,
  type AutomatedSources,
} from "./addAutomatedMates.logic";
import { MateNameInput } from "./MateNameInput";
import { MateFace } from "./primitives";
import {
  CHECKING_NAMES,
  newMateRecipe,
  READING_RECIPE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { ZEROPS_PRICING_URL } from "./whatHappensNext.logic";

/** One automated Mate the form hands over: its name and its face. */
interface AutomatedMateChoice {
  readonly name: string;
  readonly face: ZeropsMateFace;
}

/** What Add hands over: the Mates and the project's recipe. Who reaches each is HQ's to read. */
interface AutomatedMatesChoice {
  readonly mates: ReadonlyArray<AutomatedMateChoice>;
  readonly recipe: EnvironmentRecipeChoice;
}

export interface AddAutomatedMatesFormProps {
  readonly groupName: string;
  /** The first Mate's name: an Add started over keeps it; else one proposed. */
  readonly firstName?: string | undefined;
  /** A name free on the account and among `taken` (`generateBotName`). */
  readonly propose: (taken: ReadonlyArray<string>) => string;
  readonly takenBotNames: TakenBotNames;
  /** Why what a press waits on is not coming, said once Add is pressed (`useCreationReadsTrouble`). */
  readonly unanswered?: CreationReadsTrouble | undefined;
  /** The tint the account gives a new Mate of this name (`newMateTint`). */
  readonly tintFor: (name: string) => MateTintId;
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  readonly tierLoading: boolean;
  /** Where the project's tasks come from, as read (`automatedSourcesWords`). */
  readonly sources: AutomatedSources;
  /** The press to the project's Task sources page, said where nothing feeds the Board yet. */
  readonly sourcesLink: ReactNode;
  /** Whether the organization holds the key they run on, and whether the viewer may set it. */
  readonly keyState: AutomatedKeyState;
  readonly admin: boolean;
  /** What one task may take, and the month's budget; `undefined` where not shown to the viewer. */
  readonly limits: TaskLimits | undefined;
  /** Leaves the dialog for where the organization's key is set (Settings › Automation). */
  readonly onOpenKeySettings?: (() => void) | undefined;
  /** The line on Zerops' project limit (`CreditForecastLine`): while it stands, Add waits. */
  readonly forecast?: ReactNode;
  readonly onCancel: () => void;
  readonly onCreate: (choice: AutomatedMatesChoice) => void;
}

export function AddAutomatedMatesForm(props: AddAutomatedMatesFormProps) {
  const { groupName, propose, takenBotNames, tier, tierLoading } = props;
  const key = props.keyState;
  const id = useId();
  const [names, setNames] = useState<ReadonlyArray<string>>(() =>
    automatedNames(props.firstName === undefined ? [] : [props.firstName], 1, propose),
  );
  // Add was pressed: what is wrong is said from then on, and a press waiting on a read goes once
  // it lands.
  const [pressed, setPressed] = useState(false);
  const [waitingPress, setWaitingPress] = useState(false);
  const count = names.length;
  const faces = automatedFaces(names, props.tintFor);
  const recipe = newMateRecipe({ tier, tierLoading });
  const submit = automatedSubmit({ names, appName: groupName, takenBotNames, tier, tierLoading });

  const refused = pressed && submit.kind === "refuse" ? submit : undefined;
  // A press never waits in silence on a read that is not coming: it says why, and lets go.
  const stalled = pressed && submit.kind === "wait" ? props.unanswered : undefined;
  const ended = stalled?.ends === true;
  if (ended && waitingPress) setWaitingPress(false);
  const line =
    refused?.error ??
    stalled?.line ??
    (!waitingPress || submit.kind !== "wait"
      ? undefined
      : submit.on === "names"
        ? CHECKING_NAMES
        : READING_RECIPE);
  const failed = refused !== undefined;
  const waits = waitingPress && !failed && !ended;

  const ready = submit.kind === "create";
  const create = () => {
    if (submit.kind !== "create") return;
    props.onCreate({
      mates: names.map((name, index) => ({
        name: name.replace(/\s+/g, " ").trim(),
        face: faces[index]!,
      })),
      recipe: submit.recipe,
    });
  };
  const limited = (props.forecast ?? null) !== null;
  const press = () => {
    if (limited || ended) return;
    setPressed(true);
    if (ready) create();
    else setWaitingPress(submit.kind === "wait");
  };
  const go = useEffectEvent(create);
  const goes = waitingPress && ready && !limited;
  useEffect(() => {
    if (goes) go();
  }, [goes]);

  const rename = (index: number, name: string) => {
    setNames((current) => current.map((one, at) => (at === index ? name : one)));
    setWaitingPress(false);
  };
  const keyNote = newMateKeyNote(key, props.admin);
  const { limits } = props;

  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="add-automated-mates"
      onSubmit={(event) => {
        event.preventDefault();
        press();
      }}
    >
      <DialogHeader>
        <DialogTitle lead>{addAutomatedTitle(groupName)}</DialogTitle>
      </DialogHeader>
      <div className="scrollbar-none flex max-h-full flex-col gap-6 overflow-y-auto overscroll-contain px-6 pt-2 pb-5">
        <ul className="flex h-44 items-end justify-center gap-3" data-zerops-automated-mates="">
          {names.map((name, index) => {
            const face = faces[index]!;
            return (
              <li
                className={cn(
                  "flex min-w-0 flex-col items-center gap-3",
                  count === 1 ? "w-48" : "flex-1",
                  index > 0 && "animate-zerops-appear motion-reduce:animate-none",
                )}
                data-zerops-automated-mate={index}
                key={AUTOMATED_COUNTS[index]}
              >
                <MateFace
                  className={count === 1 ? undefined : "size-20"}
                  shape={face.shape}
                  size={124}
                  state="idle"
                  tint={face.tint}
                />
                <MateNameInput
                  describedBy={`${id}-line`}
                  id={`${id}-name-${String(index)}`}
                  invalid={refused?.index === index}
                  label={oneOrMany(count, "Name", `Name ${String(index + 1)}`)}
                  onAnother={() => {
                    rename(index, propose(names.filter((_one, at) => at !== index).concat(name)));
                  }}
                  onValueChange={(typed) => {
                    rename(index, typed);
                  }}
                  value={name}
                />
              </li>
            );
          })}
        </ul>
        <Facts data-zerops-automated-what="" size="body">
          <Fact label="How many">
            <ToggleGroup
              aria-label="How many"
              className="-my-1"
              onValueChange={(next) => {
                const chosen = Number(next[0]);
                if (!AUTOMATED_COUNTS.some((one) => one === chosen)) return;
                setNames((current) => automatedNames(current, chosen, (taken) => propose(taken)));
                setWaitingPress(false);
              }}
              value={[String(count)]}
            >
              {AUTOMATED_COUNTS.map((one) => (
                <Toggle
                  aria-label={oneOrMany(one, "1 Mate", `${String(one)} Mates`)}
                  key={one}
                  value={String(one)}
                >
                  <span className="tabular-nums">{one}</span>
                </Toggle>
              ))}
            </ToggleGroup>
          </Fact>
          <Fact label="Tasks from">
            {automatedSourcesSaid(props.sources)}
            {props.sources.kind === "none" ? <>. {props.sourcesLink}</> : null}
          </Fact>
          <Fact label="Model">
            {keyNote?.kind !== "missing" ? (
              automatedModelSaid(limits?.model)
            ) : (
              <>
                No key yet.{" "}
                {!keyNote.canSet ? (
                  "An Owner or Admin sets it."
                ) : props.onOpenKeySettings === undefined ? null : (
                  <InlineButton onClick={props.onOpenKeySettings} type="button">
                    Set the key
                  </InlineButton>
                )}
              </>
            )}
          </Fact>
          {limits === undefined ? null : <Fact label="May spend">{automatedSpend(limits)}</Fact>}
        </Facts>
        {props.forecast}
        <div className="flex flex-col gap-2.5">
          <Button
            aria-busy={waits || undefined}
            className="w-full"
            disabled={waits || ended || limited}
            size="lg"
            type="submit"
          >
            {addAutomatedButton(names, groupName)}
          </Button>
          <p
            aria-live="polite"
            className={cn(
              "m-0 text-center text-line empty:-mt-2.5",
              failed || ended ? "text-status-failed-text" : "text-muted-foreground",
            )}
            id={`${id}-line`}
          >
            {line}
          </p>
          <Text
            className="text-center text-pretty"
            data-zerops-mate-cost=""
            render={<p />}
            variant="remark"
          >
            {automatedNext(count, recipe)}{" "}
            <InlineButton render={<a href={ZEROPS_PRICING_URL} rel="noreferrer" target="_blank" />}>
              Prices
            </InlineButton>
          </Text>
        </div>
      </div>
    </form>
  );
}
