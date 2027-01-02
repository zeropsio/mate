/**
 * The New Mate dialog: who the new Mate is, as the New project page's Mate step asks it
 * (`ZeropsNewProjectPage`, pen.dev v4WZU): its face big, wearing the first run's pencil, its name, and
 * Add. The pencil opens the Mate's edit, as on the first run: the colours and shapes as a ring around
 * the face (`MateFaceRing`) with a die rolling a new face and name, the name typed in place
 * (`MateNameText`), and *Save changes* or *Cancel*, which puts the Mate back as it was. *More settings* opens how it works with its person (`NewMatePersona`) and who can
 * work with it, under the rest, the dialog scrolling down to them. Everything else is decided for them. The Mate gets its own copy of the project
 * with the project's recipe deployed (the tier read from the group repo's `main`), runs its agent,
 * and is called what the project calls its Mates (`proposedEnvironmentName`). A project with no
 * recipe on main and no Mate yet still gets its first, with nothing in it yet.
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
import { FoldButton, OpensSign } from "~/components/ui/opens";
import type { EnvironmentRecipeChoice, ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { MatePersona } from "@t3tools/contracts";
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { BotIcon, DicesIcon, PencilIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { Button } from "../ui/button";
import { Row } from "../ui/row";
import { Separator } from "../ui/separator";
import { SpinnerOver } from "../ui/spinner";
import { DialogDescription, DialogFooter } from "../ui/dialog";
import { LogoTile } from "../ui/logo-tile";
import { prefersReducedMotion } from "~/lib/reducedMotion";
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
import type { ProjectAccessSlot } from "./projects/ProjectAccessChips";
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
  /** Who will reach its project, as people chips. */
  readonly access: ProjectAccessSlot;
  /** Turns the dialog to automated Mates, the last of *More settings*, the Mate on show their first. */
  readonly onAutomated: (first: { readonly name: string; readonly face: ZeropsMateFace }) => void;
  /** The dialog has turned from it: it comes back with its settings shut. */
  readonly away?: boolean | undefined;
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
  access,
  onAutomated,
  away = false,
  forecast,
}: ZeropsNewMateFormProps) {
  const id = useId();
  // Whose access the person changed; everyone else is HQ's to read, so Add waits for no list.
  const [chosen, setChosen] = useState<ReadonlyArray<AccessChange>>([]);
  const [persona, setPersona] = useState<MatePersona | null>(null);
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
  // Add was pressed: from then on what is wrong with the name is said, as it is typed.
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
  const refused = pressed && submit.kind === "refuse" ? submit.error : undefined;
  const limited = (forecast ?? null) !== null;
  const error = closed === undefined ? (refused ?? (ended ? stalled?.line : undefined)) : undefined;
  const action = closed?.action;
  const line =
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

  // *More settings* open: the persona and who can work with it, under the Mate.
  const [options, setOptions] = useState(false);
  if (away && options) setOptions(false);
  // While the Mate is edited (the pencil pressed): who it was, which Cancel puts back.
  const [heldMate, setHeldMate] = useState<{
    readonly typed: string | null;
    readonly proposal: string;
    readonly heldName: string;
    readonly picked: typeof picked;
  } | null>(null);
  const styling = heldMate !== null;
  const mateName = useRef<HTMLInputElement>(null);
  // The edit opens on the name, ready to type, where a keyboard is at hand: a frame later, once the
  // dialog has put back the focus the pressed pencil took with it.
  useEffect(() => {
    if (!styling || !window.matchMedia("(pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => mateName.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [styling]);
  const optionsRoom = useOptionsGlide(options);
  const { form, seat, hold, gliding } = useEditGlide(optionsRoom);
  // The edit's own controls come once the dialog has grown to hold them, never cut off on the way.
  const editShown = styling && !gliding;
  const editFade = cn(
    "transition-opacity duration-200 ease-out-strong motion-reduce:transition-none",
    editShown ? undefined : "opacity-0",
  );
  const edit = () => {
    hold();
    setOptions(false);
    setHeldMate({ typed, proposal, heldName, picked });
  };
  const save = () => {
    if (bot === "" || shuffle.rolling) return;
    hold();
    setHeldMate(null);
  };
  const cancel = () => {
    if (heldMate === null) return;
    hold();
    setTyped(heldMate.typed);
    setProposal(heldMate.proposal);
    setHeldName(heldMate.heldName);
    setPicked(heldMate.picked);
    setPressedFor(null);
    setHeldMate(null);
  };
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

  return (
    <form
      className="flex min-h-0 flex-col"
      ref={form}
      data-options={options ? "" : undefined}
      data-zerops-surface="new-mate-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (styling) save();
        else if (!shuffle.rolling) press();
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
        <div className="min-h-0 overflow-hidden in-data-swap-moving:overflow-visible">
          <div
            className={cn(
              // It scrolls with no scrollbar drawn: none takes width, so nothing moves sideways.
              "scrollbar-none max-h-full overflow-y-auto overscroll-contain transition-[opacity,visibility] ease-out-strong in-data-swap-moving:overflow-visible",
              closed === undefined ? "delay-100 duration-200" : "invisible opacity-0 duration-150",
            )}
            inert={closed !== undefined}
          >
            {/* The face ring and the name, centred. As on the first run, the face wears its pencil;
                pressed, the Mate is edited: the colours and shapes stand as a ring around it with
                the die under it, and the name takes its underline. */}
            <div className={cn("flex flex-col items-center px-6", styling ? "pb-6" : "pb-8")}>
              {/* The ring's room stands 41.5 px past the face each way: shut, the face sits 16 px under
                  the header and the name 12 px under it; open, the ring 16 px under the header and
                  the name 32 px under the ring. */}
              <div
                className={cn("relative", styling ? "z-1 mt-4" : "-mt-[25.5px] -mb-[29.5px]")}
                ref={seat}
              >
                <MateFaceRing
                  face={face}
                  onPickShape={(shape) => {
                    setPicked((current) => ({ ...current, shape }));
                  }}
                  onPickTint={(tint) => {
                    setPicked((current) => ({ ...current, tint }));
                  }}
                  open={editShown}
                  size="dialog"
                />
                {styling ? (
                  <span className={cn("absolute bottom-0 left-1/2 -translate-x-1/2", editFade)}>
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
                ) : (
                  // On the face's lower right, as on the first run.
                  <span
                    className="absolute top-[calc(50%+38.5px)] left-[calc(50%+38.5px)] grid rounded-full bg-background/60 p-1"
                    data-swap-in=""
                  >
                    <Button
                      aria-label={`Edit ${bot === "" ? "the Mate" : bot}`}
                      onClick={edit}
                      shape="round"
                      size="icon-md"
                      type="button"
                      variant="secondary"
                    >
                      <PencilIcon aria-hidden />
                    </Button>
                  </span>
                )}
              </div>
              {/* The Mate's name, at the headline's size, cut to one line; typed while edited. */}
              {styling ? (
                <div
                  className={cn("mt-8 max-w-full border-b border-border px-0.5 pb-1.5", editFade)}
                >
                  <p className="m-0 max-w-full truncate text-display tracking-tight text-foreground">
                    <MateNameText
                      describedBy={`${id}-line`}
                      inputRef={mateName}
                      invalid={refused !== undefined}
                      onValueChange={name}
                      value={botName}
                    />
                  </p>
                </div>
              ) : (
                <p
                  className="m-0 max-w-full truncate text-display tracking-tight text-foreground"
                  data-swap-in=""
                >
                  {bot}
                </p>
              )}
            </div>
            {/* Add and *More settings* under the Mate; the settings open under them, scrolled to. */}
            {closed === undefined && !styling ? (
              <div className="mx-6 flex flex-col gap-2.5 pb-4" data-swap-foot="">
                <Button
                  aria-busy={waiting || undefined}
                  className="w-full"
                  disabled={waiting || ended || shuffle.rolling || limited}
                  size="lg"
                  type="submit"
                >
                  <SpinnerOver waitsFor={waiting ? words.line : undefined}>
                    {words.button}
                  </SpinnerOver>
                </Button>
                {/* The one quiet line under the button it is about: why it refused. Saying
                          nothing, it gives the foot's gap back. */}
                <PressLine
                  className="text-center empty:-mt-2.5"
                  id={`${id}-line`}
                  refusal={error}
                  slow={ended ? undefined : stalled?.line}
                  waiting={error === undefined ? line : undefined}
                />
                <FoldButton
                  aria-expanded={options}
                  className="w-full"
                  data-swap-focus=""
                  onClick={() => {
                    setOptions(!options);
                  }}
                  size="lg"
                  type="button"
                >
                  {options ? "Close" : "More settings"}
                </FoldButton>
              </div>
            ) : null}
            {/* The options open as a glide, the dialog growing with them (`useOptionsGlide`),
                their words fading in behind it. */}
            <div
              className="group/room max-h-0 overflow-hidden transition-[max-height] duration-260 ease-in-out-strong motion-reduce:transition-none"
              data-open={options ? "" : undefined}
              ref={optionsRoom}
            >
              <div className="min-h-0 overflow-hidden" inert={!options}>
                {/* Where no one but its person can be given access (`draftSpeaks`), the access
                    section draws nothing, and the persona's rule goes with it: nothing follows it. */}
                <div className="mx-6 pb-4 opacity-0 transition-opacity duration-200 ease-out-strong group-data-open/room:opacity-100 group-data-open/room:delay-200 group-data-open/room:duration-260 [&:not(:has([data-mate-access]>*))>section]:border-b-0">
                  {/* Another kind of Mate, for the few who want one: a page of this dialog. First, since
                      it makes the rest moot, and nothing may stand after a list of everybody. */}
                  <Row
                    className="-mx-2.5 w-auto"
                    lead={
                      <LogoTile>
                        <BotIcon />
                      </LogoTile>
                    }
                    line="Take tasks from the Board by themselves"
                    meta={<OpensSign />}
                    onPress={() => onAutomated({ name: bot, face })}
                    pressable
                    size="md"
                    title="Automated Mates"
                  />
                  <Separator className="mt-3 mb-5" />
                  <NewMatePersona mate={bot} onChange={setPersona} persona={persona} />
                  {/* Who can work with it: 20 px under the persona's rule, its press 20 px under
                      its line. */}
                  <div className="*:mt-5 *:gap-5" data-mate-access>
                    {access({ chosen, choose: setChosen }, bot)}
                  </div>
                </div>
              </div>
            </div>
            {/* Inset to the press's 24 px, as the options are, and as far from the dialog's foot. */}
            {forecast === undefined || styling ? null : <div className="mx-6 mb-6">{forecast}</div>}
          </div>
        </div>
      </div>
      {closed === undefined && styling ? (
        <div className={cn("flex flex-col gap-2.5 px-6 py-4", editFade)}>
          <Button
            className="w-full"
            disabled={bot === "" || shuffle.rolling}
            size="lg"
            type="submit"
          >
            Save changes
          </Button>
          <PressLine className="text-center empty:-mt-2.5" id={`${id}-line`} refusal={refused} />
          <Button
            className="w-full"
            disabled={shuffle.rolling}
            onClick={cancel}
            size="lg"
            type="button"
            variant="ghost-muted"
          >
            Cancel
          </Button>
        </div>
      ) : closed === undefined ? null : (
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
          <PressLine className="sr-only" id={`${id}-line`} waiting={line} />
        </DialogFooter>
      )}
    </form>
  );
}

/**
 * Into the edit and back as one glide of the dialog's height, rather than a jump to the other
 * layout's: `hold`, called by the press that switches, notes the height before it, and the form
 * eases from it to its new one. The options' room shuts on the way in, so the new height leaves it
 * out. `gliding` holds while it moves, for the edit's controls to come in after it.
 */
function useEditGlide(optionsRoom: RefObject<HTMLDivElement | null>) {
  const form = useRef<HTMLFormElement>(null);
  // The face's room, which moves between the layouts: it slides from where it stood.
  const seat = useRef<HTMLDivElement>(null);
  const from = useRef<{ readonly height: number; readonly seatTop: number } | null>(null);
  const [gliding, setGliding] = useState(false);
  const hold = () => {
    const element = form.current;
    if (element === null || prefersReducedMotion()) return;
    from.current = {
      height: element.getBoundingClientRect().height,
      seatTop: seatOffset(element, seat.current),
    };
    setGliding(true);
  };
  useLayoutEffect(() => {
    const element = form.current;
    const start = from.current;
    from.current = null;
    if (!gliding || element === null || start === null) return;
    const end = element.getBoundingClientRect().height - (optionsRoom.current?.offsetHeight ?? 0);
    const timing = { duration: 260, easing: "cubic-bezier(0.65, 0, 0.35, 1)" };
    element.style.overflow = "hidden";
    const glide = element.animate(
      [{ height: `${String(start.height)}px` }, { height: `${String(end)}px` }],
      timing,
    );
    const slide = seat.current?.animate(
      [
        { translate: `0 ${String(start.seatTop - seatOffset(element, seat.current))}px` },
        { translate: "0 0" },
      ],
      timing,
    );
    const settle = () => {
      element.style.overflow = "";
      setGliding(false);
    };
    glide.addEventListener("finish", settle);
    glide.addEventListener("cancel", settle);
    return () => {
      glide.cancel();
      slide?.cancel();
    };
  }, [gliding, optionsRoom]);
  return { form, seat, hold, gliding };
}

/** How far the face's room stands under the form's top. */
function seatOffset(form: HTMLElement, seat: HTMLElement | null) {
  return (seat?.getBoundingClientRect().top ?? 0) - form.getBoundingClientRect().top;
}

/**
 * The options' room opening and shutting as one glide of the dialog. It grows only as far as the
 * dialog can (the window's room), then lets go, the rest scrolled to: a glide to the options' whole
 * height would spend its first frames reaching the window's edge and stand still after, a jump.
 * Shutting, it leaves from what shows.
 */
function useOptionsGlide(open: boolean) {
  const room = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const element = room.current;
    if (element === null) return;
    if (first.current || prefersReducedMotion()) {
      first.current = false;
      element.style.maxHeight = open ? "none" : "0px";
      return;
    }
    const body = element.parentElement;
    const popup = element.closest<HTMLElement>("[data-slot=dialog-popup]");
    let to: number;
    if (open) {
      const free = window.innerHeight - (popup?.getBoundingClientRect().height ?? 0) - 48;
      to = Math.max(0, Math.min(element.scrollHeight, free));
      element.style.maxHeight = "0px";
    } else {
      body?.scrollTo({ top: 0 });
      const shown =
        (body?.getBoundingClientRect().bottom ?? 0) - element.getBoundingClientRect().top;
      element.style.maxHeight = `${String(Math.max(0, Math.min(element.offsetHeight, shown)))}px`;
      to = 0;
    }
    void element.offsetHeight;
    element.style.maxHeight = `${String(to)}px`;
    const settle = (event: TransitionEvent) => {
      if (event.target !== element || event.propertyName !== "max-height") return;
      if (open) element.style.maxHeight = "none";
    };
    element.addEventListener("transitionend", settle);
    return () => element.removeEventListener("transitionend", settle);
  }, [open]);
  return room;
}
