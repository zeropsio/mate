/**
 * *Automated Mates for <project>* (`ZeropsEnvironmentCreationDialog`):
 * who they are, how many, and what a person decides by, then one press. Automated Mates belong to
 * the organization and nobody talks to them, so it asks nobody's access and no name: they are
 * proposed, and each is renamed or given another face from its menu. What they take, when they are ready, what they may spend and that their computers
 * cost stand as facts (`addAutomatedMates.logic.ts`); the model is the organization's setting, said
 * where it is set.
 *
 * One, two or three, the picture keeps its height: choosing how many moves only the faces.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { EnvironmentRecipeChoice, ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { TaskLimits } from "@t3tools/client-runtime/data";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateTintId } from "@t3tools/shared/brand";
import { ArrowUpRightIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import type { CreationReadsTrouble } from "~/zerops/creationReads";

import { Button, InlineButton } from "../ui/button";
import { OrganizationKeyForm } from "../settings/OrganizationKeyForm";
import { DialogDescription } from "../ui/dialog";
import { Fact, Facts } from "../ui/facts";
import { Skeleton } from "../ui/skeleton";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { TooltipWhole } from "../ui/tooltip";
import {
  AUTOMATED_COUNTS,
  addAutomatedButton,
  automatedFaces,
  automatedNames,
  automatedReadyIn,
  automatedSourcesSaid,
  automatedSpend,
  automatedSubmit,
  type AutomatedSources,
} from "./addAutomatedMates.logic";
import { MateFace } from "./primitives";
import {
  CHECKING_NAMES,
  newMateRecipe,
  READING_RECIPE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { ZEROPS_PRICING_URL } from "./whatHappensNext.logic";

/** One automated Mate the form hands over: its name and its face. */
export interface AutomatedMateChoice {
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
  /** The first Mate: an Add started over; else one proposed. */
  readonly first?: AutomatedMateChoice | undefined;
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
  /** What one task may take, and the month's budget; `undefined` where not shown to the viewer. */
  readonly limits: TaskLimits | undefined;
  /** The line on Zerops' project limit (`CreditForecastLine`): while it stands, Add waits. */
  readonly forecast?: ReactNode;
  readonly onCreate: (choice: AutomatedMatesChoice) => void;
}

const MOST = AUTOMATED_COUNTS[AUTOMATED_COUNTS.length - 1]!;

export function AddAutomatedMatesForm(props: AddAutomatedMatesFormProps) {
  const { groupName, first, propose, takenBotNames, tier, tierLoading, limits } = props;
  const id = useId();
  // All three stand ready from the start, so a count lowered and raised again is the same Mates.
  const [names, setNames] = useState<ReadonlyArray<string>>(() =>
    automatedNames(first === undefined || first.name === "" ? [] : [first.name], MOST, propose),
  );
  const [count, setCount] = useState<number>(1);
  // Add was pressed: what is wrong is said from then on, and a press waiting on a read goes once
  // it lands.
  const [pressed, setPressed] = useState(false);
  const [waitingPress, setWaitingPress] = useState(false);
  const faces = automatedFaces(names, props.tintFor, first);
  const recipe = newMateRecipe({ tier, tierLoading });
  const submit = automatedSubmit({
    names: names.slice(0, count),
    appName: groupName,
    takenBotNames,
    tier,
    tierLoading,
  });
  // Nobody types these names: one that will not do is swapped for a free one.
  if (submit.kind === "refuse") {
    const free = propose(names);
    if (!names.includes(free))
      setNames(names.map((name, index) => (index === submit.index ? free : name)));
  }

  const refused = pressed && submit.kind === "refuse" ? submit.error : undefined;
  // A press never waits in silence on a read that is not coming: it says why, and lets go.
  const stalled = pressed && submit.kind === "wait" ? props.unanswered : undefined;
  const ended = stalled?.ends === true;
  if (ended && waitingPress) setWaitingPress(false);
  const line =
    refused ??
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
      mates: names.slice(0, count).map((name, index) => ({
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

  return (
    <form
      className="flex min-h-0 flex-auto flex-col"
      data-zerops-surface="add-automated-mates"
      onSubmit={(event) => {
        event.preventDefault();
        press();
      }}
    >
      <div className="scrollbar-none flex min-h-0 flex-auto flex-col overflow-y-auto overscroll-contain px-6 pt-4 pb-4 in-data-swap-moving:overflow-visible">
        <ul className="m-0 flex list-none justify-center p-0" data-zerops-automated-mates="">
          {names.map((name, index) => {
            const face = faces[index]!;
            const stands = index < count;
            return (
              // A face that comes or goes opens and gives back its seat, so the others slide: it
              // shows once its seat has opened, and is gone before it closes.
              <li
                aria-hidden={stands ? undefined : true}
                className={cn(
                  "min-w-0 shrink grow-0 transition-[flex-basis] duration-200 ease-out-strong motion-reduce:transition-none",
                  stands ? "basis-28" : "pointer-events-none basis-0 delay-75",
                )}
                data-zerops-automated-mate={stands ? index : undefined}
                key={AUTOMATED_COUNTS[index]}
              >
                <div
                  className={cn(
                    "flex flex-col items-center gap-2 transition-[opacity,scale] ease-out-strong motion-reduce:transition-none",
                    stands ? "delay-75 duration-150" : "scale-85 opacity-0 duration-75",
                  )}
                >
                  <span data-mate-hero={index === 0 ? "" : undefined}>
                    <MateFace
                      className="block size-24"
                      shape={face.shape}
                      size={124}
                      state="idle"
                      tint={face.tint}
                    />
                  </span>
                  <TooltipWhole
                    render={
                      <span
                        // No tooltip under a finger: there a long name takes two lines instead.
                        className="w-26 truncate text-center font-medium text-foreground text-line pointer-coarse:line-clamp-2 pointer-coarse:text-balance pointer-coarse:whitespace-normal pointer-coarse:wrap-anywhere"
                        data-swap-in="late"
                      />
                    }
                  >
                    {name}
                  </TooltipWhole>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex justify-center" data-swap-in="">
          <ToggleGroup
            aria-label="How many"
            className="w-35"
            onValueChange={([next]) => {
              const chosen = Number(next);
              if (!AUTOMATED_COUNTS.some((one) => one === chosen)) return;
              setCount(chosen);
              setWaitingPress(false);
            }}
            value={[String(count)]}
          >
            {AUTOMATED_COUNTS.map((one) => (
              <Toggle
                aria-label={oneOrMany(one, "1 Mate", `${String(one)} Mates`)}
                className="flex-1"
                data-swap-focus={one === count ? "" : undefined}
                key={one}
                size="segmented-body"
                value={String(one)}
              >
                <span className="tabular-nums">{one}</span>
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        <Facts className="mt-8" data-swap-in="" size="body">
          <Fact label="Tasks from">{automatedSourcesSaid(props.sources)}</Fact>
          <Fact label="Ready in">
            {recipe === "reading" ? (
              <Skeleton className="my-0.5 h-4 w-28" />
            ) : (
              automatedReadyIn(recipe)
            )}
          </Fact>
          {limits === undefined ? null : <Fact label="May spend">{automatedSpend(limits)}</Fact>}
          <Fact label="Computers">
            Billed by use{" "}
            <InlineButton render={<a href={ZEROPS_PRICING_URL} rel="noreferrer" target="_blank" />}>
              Prices
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </Fact>
        </Facts>
      </div>
      {/* Out of the scroll, so Add is always on screen. */}
      <div className="flex flex-col gap-2.5 px-6 pt-4 pb-4" data-swap-foot="">
        {props.forecast}
        <Button
          aria-busy={waits || undefined}
          className="w-full"
          disabled={waits || ended || limited}
          size="lg"
          type="submit"
        >
          {addAutomatedButton(count)}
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
      </div>
    </form>
  );
}

/**
 * The organization holds no key for them, and without one they cannot run: who may set it pastes it
 * here, and the dialog goes on to what it was asked for; anyone else reads who can.
 */
export function NoAutomatedKey({
  keys,
}: {
  /** The organization's keys and their write, for who may set one. */
  readonly keys:
    | (Pick<ComponentProps<typeof OrganizationKeyForm>, "read" | "onSet" | "onSaved"> & {
        readonly provider: ComponentProps<typeof OrganizationKeyForm>["provider"];
      })
    | undefined;
}) {
  if (keys === undefined)
    return (
      <div className="px-6 pt-1 pb-6 text-pretty" data-zerops-surface="no-automated-key">
        <DialogDescription>
          They run on the organization’s API key. An Owner or Admin sets it.
        </DialogDescription>
      </div>
    );
  const { action } = keys.read;
  const refused = action.kind === "failed" || action.kind === "unresolved" ? action.words : null;
  return (
    <div
      className="flex min-h-0 flex-col gap-5 px-6 pt-1 pb-4"
      data-zerops-surface="no-automated-key"
    >
      <DialogDescription>They run on the organization’s API key.</DialogDescription>
      <OrganizationKeyForm className="grid gap-2" {...keys}>
        {(ready) => (
          <div className="mt-3 flex flex-col gap-2.5" data-swap-foot="">
            <Button
              aria-busy={action.kind === "working" || undefined}
              className="w-full"
              disabled={!ready}
              size="lg"
              type="submit"
            >
              <SpinnerOver waitsFor={action.kind === "working" ? "Saving the key…" : undefined}>
                Save key
              </SpinnerOver>
            </Button>
            {refused === null ? null : (
              <Text render={<p />} role="alert" variant="error">
                {refused}
              </Text>
            )}
          </div>
        )}
      </OrganizationKeyForm>
    </div>
  );
}
