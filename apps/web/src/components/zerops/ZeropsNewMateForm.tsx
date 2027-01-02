/**
 * The New Mate dialog: who the new Mate is, and Add. Its face is large and its own press: the colours
 * and shapes come out around it as a ring (`MateFaceRing`), with a die rolling a new face and name,
 * in room that is always there; its name is typed where it stands (`MateNameText`). Over Add's two
 * edges stand the two other things a person may decide, each as what it is: how it works with them
 * (`NewMatePersona`) and who can work with it (`people`), each changed in a card under that line. So
 * all there is to choose is in sight from the start, Add is one press away throughout, and the
 * dialog never changes size. Everything else is decided for them. The Mate gets its own copy of the
 * project with the project's recipe deployed (the tier read from the group repo's `main`), runs its
 * agent, and is called what the project calls its Mates (`proposedEnvironmentName`). A project with
 * no recipe on main and no Mate yet still gets its first, with nothing in it yet.
 *
 * A project that takes no Mate now — its Mates have not written its recipe yet, or it cannot be
 * read (`newMateDoor`) — gets no form: the description says why, and the one thing to do about it
 * stands where Add stood. The form gives its room back as the reason takes its own, in one move,
 * so the title and the buttons stay where they stood when the door shuts after the recipe is read.
 *
 * Until its person picks, the face follows the name as it is typed or rolled: the tint the account
 * would give that name (`newMateTint`, which never takes a tint another Mate wears) and that
 * tint's shape. A pick sticks. The face is HQ's record from the Mate's birth (its registration),
 * so the Mate wears it everywhere from its first moment.
 */
import type { EnvironmentRecipeChoice, ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { MatePersona } from "@t3tools/contracts";
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { DicesIcon, PencilIcon } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";

import { Button } from "../ui/button";
import { SpinnerOver } from "../ui/spinner";
import { DialogDescription, DialogFooter } from "../ui/dialog";
import { Text } from "../ui/text";
import { cn } from "~/lib/utils";
import type { CreationReadsTrouble } from "~/zerops/creationReads";
import {
  faceName,
  newMateFace,
  newMateRecipe,
  newMateWords,
  offeredBotName,
  READING_RECIPE,
} from "./ZeropsEnvironmentCreationDialog.logic";
import type {
  NewMateDoorAction,
  NewMateDoorClosed,
  NewMateRecipe,
} from "@t3tools/client-runtime/zerops/newMateDoor";
import { NewMatePersona } from "../persona/NewMatePersona";
import { MateFaceRing } from "./MateFacePicker";
import { MateNameText } from "./MateNameText";
import type { PeopleAnchor } from "./projects/NewMatePeople";
import type { AccessHeld } from "./projects/ProjectAccessChips";
import { PressLine } from "./PressLine";
import { useMateShuffle } from "./useMateShuffle";

/** What the form hands over: the Mate's own name, which its project's is built from, the recipe and the face. */
interface NewMateChoice {
  readonly name: string;
  readonly recipe: EnvironmentRecipeChoice;
  readonly face: ZeropsMateFace;
  /** Whose access to its project the person changed in the form. */
  readonly accessChanges?: ReadonlyArray<AccessChange>;
  /** How it works with its person, from the start: its stand-up already runs with it. */
  readonly persona?: MatePersona;
}

interface ZeropsNewMateFormProps {
  readonly groupName: string;
  /** The name to propose, offered once the account's names vouch for it. */
  readonly defaultBotName: string;
  /** The name an Add started over was asked with: the person's own, never swapped. */
  readonly askedBotName?: string | undefined;
  /** Another name free on the account, never the one given: the die at the name's end. */
  readonly proposeAnotherName?: ((current: string) => string) | undefined;
  /** The account's Mates' names, and whether the listing read them all (`takenBotNames`). */
  readonly takenBotNames: TakenBotNames;
  /** Why what a press waits on is not coming, said once Add is pressed (`useCreationReadsTrouble`). */
  readonly unanswered?: CreationReadsTrouble | undefined;
  /** The tier read from the group repo's `main`, when one is merged. */
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  /** True while the group repo is still being read. */
  readonly tierLoading: boolean;
  /** The tint the account gives a new Mate of this name (`newMateTint`). */
  readonly defaultTintFor: (name: string) => MateTintId;
  /** The shape a name was asked with before (an Add started over); its tint's where none. */
  readonly defaultShapeFor?: ((name: string) => MateShapeId | undefined) | undefined;
  /** Why the project takes no Mate now, and what to do about it (`newMateDoor`): no form. */
  readonly closed?: NewMateDoorClosed | undefined;
  /** The one thing to do while the project takes no Mate, pressed. */
  readonly onDoorAction?: ((action: NewMateDoorAction) => void) | undefined;
  readonly onCancel: () => void;
  readonly onCreate: (choice: NewMateChoice) => void;
  /**
   * Who will reach its project, as a press over the card that changes it: what was changed, held by
   * the form, the Mate by its name or "this Mate", and the line the press stands on.
   */
  readonly people: (held: AccessHeld, mate: string, line: PeopleAnchor) => ReactNode;
  /** The line on Zerops' project limit (`CreditForecastLine`): while it stands, Create waits. */
  readonly forecast?: ReactNode;
}

/**
 * A room that opens and gives itself back in one move: a grid row from 0fr to 1fr. It may shrink
 * below its content (`min-h-0`, rows `minmax(0, 1fr)`), so a long form scrolls inside the dialog's
 * panel and its footer — Add — stays in view: an organization with many people pushed Add below
 * the window, and a press there closed the dialog instead.
 */
const ROOM_CLASS =
  "grid min-h-0 transition-[grid-template-rows] duration-200 ease-(--ease-out-strong) motion-reduce:transition-none";
const ROOM_OPEN = "minmax(0, 1fr)";

export function ZeropsNewMateForm({
  groupName,
  defaultBotName,
  askedBotName,
  proposeAnotherName,
  takenBotNames,
  unanswered,
  tier,
  tierLoading,
  defaultTintFor,
  defaultShapeFor,
  closed,
  onDoorAction,
  onCancel,
  onCreate,
  people,
  forecast,
}: ZeropsNewMateFormProps) {
  const id = useId();
  // Whose access the person changed; everyone else is HQ's to read, so Add waits for no list.
  const [chosen, setChosen] = useState<ReadonlyArray<AccessChange>>([]);
  const [persona, setPersona] = useState<MatePersona | null>(null);
  const mateName = useRef<HTMLInputElement>(null);
  // The line the two presses over Add stand on: their cards are as wide as it.
  const line = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState<string | null>(askedBotName ?? null);
  const [proposal, setProposal] = useState(defaultBotName);
  // The last name typed: a blank field keeps the face it had rather than flashing another.
  const [heldName, setHeldName] = useState(askedBotName ?? defaultBotName);
  const [picked, setPicked] = useState<{
    readonly tint?: MateTintId | undefined;
    readonly shape?: MateShapeId | undefined;
  }>({});
  // Add was pressed before everything it needs was read, knowing the recipe as it then stood;
  // it goes the moment the rest is read. A name changed since lets it go.
  const [pressedFor, setPressedFor] = useState<{
    readonly recipe: NewMateRecipe;
    /** The name on show then; blank while the names are unread. */
    readonly bot: string;
  } | null>(null);
  // Add was pressed: from then on a blank name is said to be missing.
  const [pressed, setPressed] = useState(false);
  // A press waiting on the recipe is dropped once the project is read as taking no Mate: were the
  // door to open later, Add goes only when pressed again.
  if (closed !== undefined && pressedFor !== null) setPressedFor(null);
  // The last reason said: it keeps its words while its room gives itself back, after the door opens.
  const [reason, setReason] = useState(closed?.reason);
  if (closed !== undefined && closed.reason !== reason) setReason(closed.reason);

  const offered = offeredBotName({
    typed,
    proposal,
    appName: groupName,
    takenBotNames,
    tier,
    tierLoading,
    another: proposeAnotherName,
  });
  // A proposal swapped under a waiting press is not the name that was pressed: the press lets go.
  // Pressed with no name on show yet, it goes with the first one offered.
  if (offered.proposal !== proposal) {
    setProposal(offered.proposal);
    if (pressedFor?.bot !== "") setPressedFor(null);
  }
  const { botName, submit } = offered;

  const face = newMateFace({
    name: faceName(botName, heldName),
    picked,
    defaultTint: defaultTintFor,
    defaultShape: defaultShapeFor,
  });
  const recipe = newMateRecipe({ tier, tierLoading });
  const bot = botName.replace(/\s+/g, " ").trim();
  // A pressed Add whose name and recipe would do goes, unless the recipe it was
  // pressed for is not there: a project read as having none after Add was pressed for one with it
  // says so, and waits for another press.
  const due =
    pressedFor !== null &&
    submit.kind === "create" &&
    (submit.recipe.kind === "tier" || pressedFor.recipe === "none");
  // A press never waits in silence on a read that is not coming: it says why, and lets go.
  const stalled =
    pressed && closed === undefined && submit.kind === "wait" ? unanswered : undefined;
  const ended = stalled?.ends === true;
  if (ended && pressedFor !== null) setPressedFor(null);
  const waiting = !ended && pressedFor !== null && submit.kind === "wait";
  const words = newMateWords({
    botName,
    recipe,
    waitingOn: waiting ? submit.on : null,
  });
  // A name that will not do is said as it is typed; a blank one once Add was pressed.
  const refused = submit.kind === "refuse" && (pressed || bot !== "") ? submit.error : undefined;
  const limited = (forecast ?? null) !== null;
  const error = closed === undefined && ended ? stalled?.line : undefined;
  const action = closed?.action;
  const waitLine =
    closed !== undefined
      ? action?.kind === "retry" && action.busy
        ? READING_RECIPE
        : undefined
      : (error ?? words.line);

  const name = (value: string) => {
    setTyped(value);
    setPressedFor(null);
    const called = value.replace(/\s+/g, " ").trim();
    if (called.length > 0) setHeldName(called);
  };
  const create = (choice: EnvironmentRecipeChoice) => {
    onCreate({
      name: bot,
      recipe: choice,
      face,
      ...(chosen.length === 0 ? {} : { accessChanges: chosen }),
      ...(persona === null ? {} : { persona }),
    });
  };
  const press = () => {
    if (closed !== undefined || limited || ended) return;
    setPressed(true);
    // What is wrong is the name: the press leads to it.
    if (submit.kind === "refuse") mateName.current?.focus();
    if (submit.kind === "create") return create(submit.recipe);
    setPressedFor(submit.kind === "wait" ? { recipe, bot } : null);
  };

  // The reads a press waited on have arrived: it goes. A name refused meanwhile is said instead.
  const goes = closed === undefined && !limited && due;
  const go = useEffectEvent(() => {
    if (submit.kind === "create") create(submit.recipe);
  });
  useEffect(() => {
    if (goes) go();
  }, [goes]);

  // The colours and shapes stand around the face.
  const [ring, setRing] = useState(false);
  const shuffle = useMateShuffle({
    name: bot,
    pickTint: (tint) => {
      setPicked((current) => ({ ...current, tint }));
    },
    pickShape: (shape) => {
      setPicked((current) => ({ ...current, shape }));
    },
    // A rolled name is a proposal, as the die's was: never the person's typed one.
    setName: (next) => {
      setProposal(next);
      setTyped(null);
      setPressedFor(null);
    },
    // Until every name is read no proposal is offered, so the roll keeps the name.
    proposeAnotherName: takenBotNames.complete ? proposeAnotherName : undefined,
  });

  const styles = `Edit ${bot === "" ? "the Mate" : bot}`;
  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="new-mate-form"
      onKeyDown={(event) => {
        // Escape shuts one thing at a time: the ring, then the dialog.
        if (event.key !== "Escape" || !ring || event.defaultPrevented) return;
        // A card over the form hears its own: React hands it up from wherever the card is drawn.
        if (!event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        setRing(false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!shuffle.rolling) press();
      }}
    >
      {/* Why the project takes no Mate now, where it takes none: its room opens as the form
          gives its own back below, so the dialog's height follows in one move. */}
      <div
        className={ROOM_CLASS}
        style={{ gridTemplateRows: closed === undefined ? "0fr" : ROOM_OPEN }}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              "px-6 pt-1 pb-6 text-pretty transition-[opacity,visibility] ease-out-strong",
              // The form is gone before the reason shows: never both at once.
              closed === undefined ? "invisible opacity-0 duration-150" : "delay-100 duration-200",
            )}
          >
            <DialogDescription>{closed?.reason ?? reason}</DialogDescription>
          </div>
        </div>
      </div>
      {/* While the project takes no Mate the form gives its room back, easing shut rather than
          leaving a blank under the reason: a grid row from 1fr to 0fr, so the dialog's height
          follows without a measurement. It stays mounted, out of sight and out of reach, keeping
          what was picked for a door that opens again. */}
      <div
        className={ROOM_CLASS}
        style={{ gridTemplateRows: closed === undefined ? ROOM_OPEN : "0fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={cn(
              // It scrolls with no scrollbar drawn: none takes width, so nothing moves sideways.
              "scrollbar-none max-h-full overflow-y-auto overscroll-contain transition-[opacity,visibility] ease-out-strong",
              closed === undefined ? "delay-100 duration-200" : "invisible opacity-0 duration-150",
            )}
            inert={closed !== undefined}
          >
            {/* The Mate: its face and, 12 px under it, its name. The ring opens in the same room,
                the face easing smaller about its own middle and the name 16 px lower. */}
            <div
              className="group/mate flex flex-col items-center px-6 pt-4 pb-10.25"
              data-open={ring ? "" : undefined}
            >
              <div className="relative">
                <MateFaceRing
                  face={face}
                  onPickShape={(shape) => {
                    setPicked((current) => ({ ...current, shape }));
                  }}
                  onPickTint={(tint) => {
                    setPicked((current) => ({ ...current, tint }));
                  }}
                  open={ring}
                  press={{ label: styles, onPress: () => setRing(!ring) }}
                  size="dialog"
                />
                <span
                  className="absolute bottom-0 left-1/2 -translate-x-1/2 opacity-0 transition-opacity duration-150 ease-out-strong group-data-open/mate:opacity-100 group-data-open/mate:delay-120"
                  inert={!ring}
                >
                  <Button
                    aria-busy={shuffle.rolling || undefined}
                    aria-label="Shuffle"
                    onClick={shuffle.roll}
                    shape="round"
                    size="icon-md"
                    type="button"
                    variant="ghost-muted"
                  >
                    <DicesIcon aria-hidden />
                  </Button>
                </span>
                {/* The face's own sign, riding its lower right corner: the keyboard has the face. */}
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-1/2 grid translate-14 rounded-full bg-background/60 p-1 transition-[translate] duration-260 ease-out-strong group-data-open/mate:translate-7.5 motion-reduce:transition-none pointer-coarse:translate-12.5 pointer-coarse:group-data-open/mate:translate-6"
                >
                  <Button
                    aria-pressed={ring}
                    onClick={() => setRing(!ring)}
                    shape="round"
                    size="icon-md"
                    tabIndex={-1}
                    type="button"
                    variant="secondary"
                  >
                    <PencilIcon />
                  </Button>
                </span>
              </div>
              {/* Its name, at the headline's size, typed where it stands: its line shows under the
                  pointer, while it is typed and with the ring open, and always under a finger. */}
              <div className="relative -mt-1 flex w-full flex-col items-center transition-[translate] duration-260 ease-out-strong group-data-open/mate:translate-y-4 motion-reduce:transition-none">
                <p
                  className={cn(
                    "m-0 max-w-full truncate border-b px-0.5 pb-1.5 text-display tracking-tight text-foreground transition-colors duration-150 ease-out-strong",
                    refused === undefined
                      ? "border-transparent group-data-open/mate:border-border focus-within:border-border hover:border-border pointer-coarse:border-border"
                      : "border-status-failed",
                  )}
                >
                  <MateNameText
                    describedBy={`${id}-name`}
                    inputRef={mateName}
                    invalid={refused !== undefined}
                    onValueChange={name}
                    placeholder={typed === null ? undefined : "Name"}
                    value={botName}
                  />
                </p>
                {/* What is wrong with it, in a seat of its own: nothing under it moves. */}
                <span
                  aria-live="polite"
                  className="absolute top-full mt-1 w-max max-w-full text-center"
                  id={`${id}-name`}
                >
                  {refused === undefined ? null : <Text variant="error">{refused}</Text>}
                </span>
              </div>
            </div>
            <div className="mx-6 flex flex-col gap-4 pb-6">
              {/* On Add's two edges, each mark over its edge and its ground hanging past it. */}
              <div className="flex items-center justify-between gap-2" ref={line}>
                <span className="-ms-3 flex min-w-0">
                  <NewMatePersona
                    anchor={line}
                    mate={bot}
                    onChange={setPersona}
                    persona={persona}
                  />
                </span>
                <span className="-me-3 flex flex-none [--mark-ground:var(--color-popover)]">
                  {people({ chosen, choose: setChosen }, bot === "" ? "this Mate" : bot, line)}
                </span>
              </div>
              <div className="flex flex-col gap-2.5">
                <Button
                  aria-busy={waiting || undefined}
                  aria-disabled={refused !== undefined || undefined}
                  className="w-full"
                  disabled={waiting || ended || shuffle.rolling || limited}
                  size="lg"
                  type="submit"
                >
                  <SpinnerOver waitsFor={waiting ? words.line : undefined}>
                    {words.button}
                  </SpinnerOver>
                </Button>
                {/* Why what it waited on never came; saying nothing, it gives its gap back. */}
                <PressLine
                  className="text-center empty:-mt-2.5"
                  id={`${id}-line`}
                  refusal={error}
                  slow={ended ? undefined : stalled?.line}
                  waiting={error === undefined ? waitLine : undefined}
                />
              </div>
              {forecast}
            </div>
          </div>
        </div>
      </div>
      {closed === undefined ? null : (
        <DialogFooter>
          <Button onClick={onCancel} type="button" variant="ghost">
            Close
          </Button>
          {/* Where Add stood: the one thing to do about it, where there is one. */}
          {action === undefined ? null : (
            <Button
              aria-busy={(action.kind === "retry" && action.busy) || undefined}
              disabled={action.kind === "retry" && action.busy}
              onClick={() => {
                onDoorAction?.(action);
              }}
              type="button"
            >
              {action.label}
            </Button>
          )}
          <PressLine className="sr-only" id={`${id}-line`} waiting={waitLine} />
        </DialogFooter>
      )}
    </form>
  );
}
