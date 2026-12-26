/**
 * The New project form's parts: the project's name, its region and people, and its first Mate, drawn
 * by `NewProjectStage` as the page beside the menu (`/zerops/new`) and as an account's first run.
 *
 * Every choice has its default, so a name and a press start a project. A name that will not do is
 * said under the button, Zerops' project limit under that; the Mates' names are read in the
 * background, and only a press made before they are read waits on them, on the button. Create hands
 * over at once; the person lands on the first Mate's own view.
 */
import type { LocationChoice, ProjectNameCheck } from "@t3tools/client-runtime/data";
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  ChevronUpIcon,
  InfoIcon,
  MapPinIcon,
  ServerIcon,
  Settings2Icon,
  ZapIcon,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { cn } from "~/lib/utils";
import type { CreateRefusalField, NewProjectAsk } from "~/zerops/newProjectBirth";
import type { CreationReadsTrouble } from "~/zerops/creationReads";
import type { ProjectNames } from "~/zerops/useProjectNames";

import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { SectionHeader } from "../ui/section";
import { Spinner } from "../ui/spinner";
import type { FirstProjectCost } from "./FirstProjectCost";
import { MateNameText } from "./MateNameText";
import { PressLine } from "./PressLine";
import { ProjectNameProblem } from "./ProjectNameProblem";
import { useMateShuffle, type MateShuffle } from "./useMateShuffle";
import type { AccessHeld, ProjectAccessSlot } from "./projects/ProjectAccessChips";
import {
  CHECKING_NAMES_PRESS,
  faceName,
  newMateFace,
  newProjectMateName,
  offeredBotName,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { newProjectButton, regionPlace, fastestLocation } from "./ZeropsNewProjectForm.logic";
import { Text } from "~/components/ui/text";

/** What the form hands over: the project's name, its first Mate's, and the Mate's face. */
export interface NewProjectChoice {
  readonly name: string;
  readonly botName: string;
  readonly face: ZeropsMateFace;
  /** Whose access to its first Mate's project the person changed here. */
  readonly accessChanges?: ReadonlyArray<AccessChange>;
}

/** What a New project form is given: its host's reads, and what Create hands over to. */
export interface NewProjectFormInput {
  /** The platform's locations; only more than one is a choice to offer. */
  readonly locations: ReadonlyArray<LocationChoice>;
  readonly locationId: string | null;
  readonly onLocation: (id: string) => void;
  /** The locations, or whether the organization has its HQ, are still being read: a press waits on them, with a spinner. */
  readonly loading: boolean;
  /** Why the locations could not be read; `null` when they were. */
  readonly locationError: string | null;
  /** Why what a press waits on is not coming, said once Create is pressed (`useCreationReadsTrouble`). */
  readonly unanswered?: CreationReadsTrouble | undefined;
  /** The first Mate's name to propose, offered once the account's names vouch for it. */
  readonly defaultBotName: string;
  /** Another name free on the account, never the one given. */
  readonly proposeAnotherName: (current: string) => string;
  /** The account's Mates' names, and whether the listing read them all (`takenBotNames`). */
  readonly takenBotNames: TakenBotNames;
  /** The tint the account gives a new Mate of this name (`newMateTint`). */
  readonly defaultTintFor: (name: string) => MateTintId;
  /** Create was pressed: its first Mate's view is on its way, and a second press makes nothing. */
  readonly creating: boolean;
  /** The project's name as it is typed, against the organization's. */
  readonly names: ProjectNames;
  /** A Create that stopped and may be sent again as it was. */
  readonly retry?: { readonly reason: string; readonly send: () => void } | undefined;
  /** A Create HQ refused for what the form asked: the next press is a new Create. */
  readonly refusal?:
    | {
        readonly reason: string;
        readonly field: CreateRefusalField;
        /** What was asked: the press waits for something else. */
        readonly asked: Pick<NewProjectAsk, "name" | "botName" | "face" | "accessChanges">;
      }
    | undefined;
  /** A Create that ended, with a way back to the form when HQ refused it for certain. */
  readonly ended?:
    | { readonly reason: string; readonly startAgain?: (() => void) | undefined }
    | undefined;
  /**
   * Why nothing can be created here, as the page's headline in the form's place, with the way on:
   * the projects the person can open.
   */
  readonly closed?: { readonly reason: string; readonly browse: () => void } | undefined;
  readonly onCreate: (choice: NewProjectChoice) => void;
  /** What a first project costs now, said at a first run (`firstProjectCost`). */
  readonly cost?: FirstProjectCost | undefined;
  /** Who will reach its first Mate's project, as people chips; absent, nothing of access. */
  readonly access?: ProjectAccessSlot | undefined;
  /** The line on Zerops' project limit (`CreditForecastLine`): while it stands, Create and
   * its *Try again* wait, the line saying why and how to verify the organization. */
  readonly forecast?: ReactNode;
}

/** What a Create pressed with no project name says, at the name. */
const NAME_YOUR_PROJECT = "Name your project.";

const PROJECT_FIELD = "zerops-new-project";
const REGION_LABEL = "zerops-new-project-region";
const LINE = "zerops-new-project-line";

/**
 * A New project form's state, wherever it is drawn — the dialog (`ZeropsNewProjectForm`) or an
 * account's first run (`FirstRunScreen`), which draws the same fields in its own place.
 */
export interface NewProjectForm {
  readonly input: NewProjectFormInput;
  readonly name: string;
  readonly setName: (name: string) => void;
  readonly botName: string;
  readonly nameMate: (typed: string) => void;
  /** The die at the name's end; absent until every name is read. */
  readonly another: (() => void) | undefined;
  /** Offers a name as the proposal (*Shuffle*'s roll), never as one the person typed. */
  readonly propose: (offer: string) => void;
  readonly face: ZeropsMateFace;
  readonly pickTint: (tint: MateTintId) => void;
  readonly pickShape: (shape: MateShapeId) => void;
  /** The Mate as it is now, its name and face: calling what this returns puts it back. */
  readonly holdMate: () => () => void;
  /** Create was pressed with no project name. */
  readonly unnamed: boolean;
  /** Why the project's name will not do, said at its field; Create waits for another. */
  readonly nameRefused: ReactNode | undefined;
  /** Why the people chosen will not do; Create waits for other ones. */
  readonly peopleRefused: string | undefined;
  /** What is wrong, said beside the button; none when nothing is. */
  readonly failed: string | undefined;
  /** The one quiet line beside the button: what is wrong, or what it waits on; none when neither. */
  readonly line: string | undefined;
  /** Why what a kept press waits on is late, while it waits on. */
  readonly slow: string | undefined;
  /** Create cannot be pressed now: it is on its way, pressed already, or refused. */
  readonly held: boolean;
  /** Create was pressed while something it needs is unread: it goes by itself, once. */
  readonly kept: boolean;
  /** What a kept press waits on is the Mates' names: the button says so. */
  readonly checking: boolean;
  readonly press: () => void;
  /** Whose access the person changed in *Project access*, kept here so the Mate's edit, which takes the
   * section off the page, does not forget it. */
  readonly accessHeld: AccessHeld;
}

/** The form's state; `nameField` is the project's name field, which a nameless Create focuses. */
export function useNewProjectForm(
  input: NewProjectFormInput,
  nameField: RefObject<HTMLInputElement | null>,
): NewProjectForm {
  const {
    defaultBotName,
    takenBotNames: taken,
    creating,
    retry,
    closed,
    names,
    refusal,
    ended,
  } = input;
  const [name, setName] = useState("");
  const [accessChosen, setAccessChosen] = useState<ReadonlyArray<AccessChange>>([]);
  const accessHeld = useMemo(
    () => ({ chosen: accessChosen, choose: setAccessChosen }),
    [accessChosen],
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [proposal, setProposal] = useState(defaultBotName);
  // A new project has no recipe to wait on: only the name, new on the account.
  const named = offeredBotName({
    typed,
    proposal,
    takenBotNames: taken,
    tier: undefined,
    tierLoading: false,
    another: input.proposeAnotherName,
  });
  if (named.proposal !== proposal) setProposal(named.proposal);
  const { botName, submit } = named;
  // The last name typed: a blank field keeps the face it had rather than flashing another.
  const [heldName, setHeldName] = useState(defaultBotName);
  const [picked, setPicked] = useState<{
    readonly tint?: MateTintId | undefined;
    readonly shape?: MateShapeId | undefined;
  }>({});
  // Create was pressed: from then on a blank Mate's name is said too.
  const [pressed, setPressed] = useState(false);
  // Create was pressed while something it needs was unread: it goes once that is read. A name
  // changed since lets it go.
  const [waiting, setWaiting] = useState(false);
  const mate = newProjectMateName({ submit, typed: typed !== null, pressed, waiting });

  const calledName = faceName(botName, heldName);
  const face = newMateFace({
    name: calledName,
    picked,
    defaultTint: input.defaultTintFor,
  });
  const refused = mate.refusal;
  // Create stays on with no project name: its press asks for one, at the name.
  const unnamed = pressed && name.trim().length === 0;
  // A Create under way or to be sent again has its name already: HQ may list it as its own.
  const checked: ProjectNameCheck =
    creating || retry !== undefined || ended !== undefined ? { kind: "ok" } : names.check(name);
  const called = botName.replace(/\s+/g, " ").trim();
  // HQ's refusal of what was asked stands until that answer is another one.
  const stands =
    refusal === undefined || creating
      ? undefined
      : {
          name: refusal.field === "name" && name.trim() === refusal.asked.name,
          people:
            refusal.field === "people" &&
            sameValue(accessChosen, refusal.asked.accessChanges ?? []),
          mate:
            refusal.field === "mate" &&
            called === refusal.asked.botName &&
            sameValue(face, refusal.asked.face),
        };
  const nameRefused =
    checked.kind === "taken" || checked.kind === "too_long" ? (
      <ProjectNameProblem opensKeptCode={names.opensKeptCode} problem={checked} />
    ) : stands?.name === true ? (
      refusal?.reason
    ) : undefined;
  const peopleRefused = stands?.people === true ? refusal?.reason : undefined;
  const mateRefused = stands?.mate === true ? refusal?.reason : undefined;
  // Still being read, and nothing is wrong yet: a press made now is kept.
  const reading = input.loading || (input.locations.length > 0 && !input.locationId);
  // A press never waits in silence on a read that is not coming: it says why, and lets go.
  const stalled = pressed && (reading || submit.kind === "wait") ? input.unanswered : undefined;
  const failed =
    retry?.reason ??
    ended?.reason ??
    (unnamed ? NAME_YOUR_PROJECT : undefined) ??
    peopleRefused ??
    mateRefused ??
    refused ??
    input.locationError ??
    (stalled?.ends === true ? stalled.line : undefined);
  // The names are read in the background: a press waiting on them says so on the button.
  const line = failed;
  const slow = stalled?.ends === false ? stalled.line : undefined;
  const limited = (input.forecast ?? null) !== null;
  const blocked =
    creating ||
    (limited && ended?.startAgain === undefined) ||
    (ended === undefined
      ? nameRefused !== undefined ||
        peopleRefused !== undefined ||
        mateRefused !== undefined ||
        (retry === undefined && (input.locationError !== null || stalled?.ends === true))
      : ended.startAgain === undefined);
  const kept = waiting && !blocked && (reading || mate.checking);
  const held = blocked || kept;
  // What was read refuses it, and says why: were that to change, Create goes only when pressed again.
  if (waiting && (blocked || closed !== undefined || submit.kind === "refuse")) setWaiting(false);

  const nameMate = (value: string) => {
    setTyped(value);
    setWaiting(false);
    const called = value.replace(/\s+/g, " ").trim();
    if (called.length > 0) setHeldName(called);
  };
  const propose = (offer: string) => {
    setProposal(offer);
    setWaiting(false);
    setTyped(null);
  };
  const another = taken.complete
    ? () => {
        propose(input.proposeAnotherName(botName.replace(/\s+/g, " ").trim()));
      }
    : undefined;
  const create = () =>
    input.onCreate({
      name: name.trim(),
      botName: called,
      face,
      ...(accessChosen.length === 0 ? {} : { accessChanges: accessChosen }),
    });
  const press = () => {
    if (creating || closed !== undefined) return;
    if (ended !== undefined) {
      ended.startAgain?.();
      return;
    }
    if (limited) return;
    if (retry !== undefined) {
      retry.send();
      return;
    }
    setPressed(true);
    if (name.trim().length === 0) {
      nameField.current?.focus();
      return;
    }
    if (held) return;
    if (submit.kind === "refuse") return;
    if (reading || submit.kind === "wait") setWaiting(true);
    else create();
  };
  // What a press waited on is read and the name is free: the press goes, as it was made.
  const goes = mate.go && !blocked && !reading && closed === undefined && name.trim().length > 0;
  const go = useEffectEvent(() => {
    setWaiting(false);
    create();
  });
  useEffect(() => {
    if (goes) go();
  }, [goes]);
  return {
    input,
    name,
    setName: (value) => {
      setName(value);
      setWaiting(false);
    },
    botName,
    nameMate,
    another,
    propose,
    face,
    pickTint: (tint) => {
      if (!creating) setPicked((current) => ({ ...current, tint }));
    },
    pickShape: (shape) => {
      if (!creating) setPicked((current) => ({ ...current, shape }));
    },
    holdMate: () => () => {
      setTyped(typed);
      setProposal(proposal);
      setHeldName(heldName);
      setPicked(picked);
    },
    unnamed,
    nameRefused,
    peopleRefused,
    failed,
    line,
    slow,
    held,
    kept,
    checking: kept && mate.checking,
    press,
    accessHeld,
  };
}

/** The form element: Enter anywhere in it presses Create, or what the step on show does (`onPress`). */
export function NewProjectFormFrame({
  form,
  onPress = form.press,
  className,
  children,
}: {
  readonly form: NewProjectForm;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <form
      className={className}
      data-zerops-surface="new-project-form"
      onSubmit={(event) => {
        event.preventDefault();
        onPress();
      }}
    >
      {children}
    </form>
  );
}

/**
 * Where it lives, as tiles, the nearest to this browser marked *Fastest* where there is more than
 * one to choose from.
 */
function NewProjectLocation({
  form,
  className,
}: {
  readonly form: NewProjectForm;
  /** Its room in the form around it. */
  readonly className?: string;
}) {
  const { locations, locationId, onLocation, creating, retry, ended, closed } = form.input;
  if (closed !== undefined || locations.length === 0) return null;
  const held = creating || retry !== undefined || ended !== undefined;
  const fastest = fastestLocation(locations);
  return (
    <div className={cn("flex flex-col gap-4", className)} data-zerops-surface="region">
      <SectionHeader
        id={REGION_LABEL}
        level={3}
        mark={<ServerIcon aria-hidden className="size-4" />}
        title="Where your project & services should run"
      />
      <RadioGroup
        aria-labelledby={REGION_LABEL}
        disabled={held}
        layout="row"
        onValueChange={(picked) => {
          const location = locations.find((candidate) => candidate.id === picked);
          if (location !== undefined) onLocation(location.id);
        }}
        value={locationId}
      >
        {locations.map((location) => {
          const place = regionPlace(location.name);
          return (
            <RadioCard
              align="center"
              aria-label={location.name}
              key={location.id}
              title={<span className="truncate">{place.name}</span>}
              value={location.id}
            >
              {place.city === undefined ? null : (
                <span className="flex max-w-full items-center gap-1">
                  <MapPinIcon aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">{place.city}</span>
                </span>
              )}
              {location.id === fastest?.id ? (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full bg-background">
                  <Badge tone="success">
                    <ZapIcon aria-hidden />
                    Fastest
                  </Badge>
                </span>
              ) : null}
            </RadioCard>
          );
        })}
      </RadioGroup>
      <Text
        className="m-0 mt-2 flex items-center justify-center gap-2 py-2"
        render={<p />}
        variant="description"
      >
        <InfoIcon aria-hidden className="size-4 shrink-0" />
        Selected region can't be changed later.
      </Text>
    </div>
  );
}

/** The one quiet line, beside the button it is about: what it waits on, or why it will not do. */
export function NewProjectLine({
  form,
  className,
}: {
  readonly form: NewProjectForm;
  /** Layout: whether it holds its room while it says nothing. */
  readonly className?: string;
}) {
  return (
    <PressLine
      className={className}
      id={LINE}
      refusal={form.nameRefused ?? form.failed}
      slow={form.slow}
      waiting={form.nameRefused === undefined && form.failed === undefined ? form.line : undefined}
    />
  );
}

/**
 * Create, by what it makes ("Create Acme CRM with Quinn"). It spins only once pressed: a read the
 * form makes again on its own never says something is happening that the person did not ask for.
 */
export function CreateProjectButton({
  form,
  size = "md",
  label,
  className,
  buttonRef,
  rolling = false,
}: {
  readonly form: NewProjectForm;
  readonly size?: "md" | "lg";
  /** Its words where they never change as the names are typed; by default what it makes. */
  readonly label?: string;
  readonly className?: string;
  readonly buttonRef?: RefObject<HTMLButtonElement | null>;
  /** A shuffle still rolling: nothing is made of a face and a name about to change. */
  readonly rolling?: boolean;
}) {
  const { creating, ended, retry } = form.input;
  const startAgain = ended?.startAgain !== undefined;
  const words = startAgain
    ? "Start again"
    : retry !== undefined
      ? "Try again"
      : form.checking
        ? CHECKING_NAMES_PRESS
        : (label ?? newProjectButton({ projectName: form.name, botName: form.botName }));
  const busy = creating || form.kept;
  return (
    <Button
      aria-busy={busy || undefined}
      className={className}
      data-zerops-new-project="create"
      ref={buttonRef}
      disabled={form.held || (rolling && !startAgain)}
      size={size}
      type="submit"
    >
      {busy ? <Spinner size="md" /> : null}
      {words}
    </Button>
  );
}

/** The page's one field: the project's name, its placeholder the label it needs, and why it will not do. */
export function NewProjectNameInput({
  form,
  inputRef,
}: {
  readonly form: NewProjectForm;
  readonly inputRef: RefObject<HTMLInputElement | null>;
}) {
  const refused = form.nameRefused !== undefined;
  return (
    <div className="flex flex-col gap-2">
      <Input
        aria-describedby={refused || form.unnamed ? LINE : undefined}
        aria-invalid={refused || form.unnamed || undefined}
        aria-label="Project name"
        autoComplete="off"
        id={PROJECT_FIELD}
        onChange={(event) => {
          form.setName(event.target.value);
        }}
        placeholder="Project name…"
        readOnly={form.input.creating}
        ref={inputRef}
        size="hero"
        spellCheck={false}
        value={form.name}
      />
    </div>
  );
}

/** The new Mate's name as the screen's headline, editable where it stands. */
export function NewMateHeading({
  form,
  inputRef,
}: {
  readonly form: NewProjectForm;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <NewProjectHeading>
      <MateNameText
        describedBy={LINE}
        inputRef={inputRef}
        onValueChange={form.nameMate}
        readOnly={form.input.creating}
        value={form.botName}
      />
    </NewProjectHeading>
  );
}

/** The Mate's own headlines' size and weight (`MATE_EMPTY_HEADLINE_CLASS`). */
const HEADING_CLASS =
  "m-0 text-center text-title font-normal tracking-tight text-balance text-foreground sm:text-display";

/** The one headline over the form. */
export function NewProjectHeading({ children }: { readonly children: ReactNode }) {
  return <h1 className={HEADING_CLASS}>{children}</h1>;
}

/** *Shuffle*'s roll of the form's new Mate: its colour, shape and name. */
export function useNewMateShuffle(form: NewProjectForm): MateShuffle {
  return useMateShuffle({
    name: form.botName,
    pickTint: form.pickTint,
    pickShape: form.pickShape,
    setName: form.propose,
    // Until every name is read no proposal is offered, so the roll keeps the name.
    proposeAnotherName: form.another === undefined ? undefined : form.input.proposeAnotherName,
  });
}

/**
 * Where the project will run and how many will reach it, in two lines, and *Manage location &
 * access*, the one press that opens both in their place to change them.
 */
export function NewProjectSetupLines({ form }: { readonly form: NewProjectForm }) {
  const [open, setOpen] = useState(false);
  const { access, locations, locationId } = form.input;
  const location = locations.find(({ id }) => id === locationId);
  if (access === undefined && location === undefined) return null;
  return (
    <div className="flex flex-col gap-6 pt-4" data-zerops-new-project="setup">
      <div className={open ? "self-center" : "order-last self-center"}>
        <Button
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          size="lg"
          type="button"
          variant="ghost-muted"
        >
          {open ? null : <Settings2Icon aria-hidden />}
          {open ? "Hide settings" : "Manage location & access"}
          {open ? <ChevronUpIcon aria-hidden /> : null}
        </Button>
      </div>
      {/* One section, shut or open: the people chosen stay chosen as it shuts. */}
      <div
        className={
          open
            ? "flex flex-col gap-13 pt-4"
            : "flex flex-col items-center gap-0.5 text-center text-body text-muted-foreground"
        }
      >
        {open ? (
          <NewProjectLocation form={form} />
        ) : location === undefined ? null : (
          <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5">
            Your project will run on
            <ServerIcon aria-hidden className="size-4" />
            {regionPlace(location.name).name} server.
          </span>
        )}
        {access === undefined ? null : (
          <div className={open ? undefined : "sm:whitespace-nowrap"}>
            {access(form.accessHeld, undefined, !open)}
          </div>
        )}
      </div>
    </div>
  );
}

/** New project's room while the organization's choice is read back. */
export function NewProjectPageFrame({ children }: { readonly children: ReactNode }) {
  return (
    <section
      className="flex h-full min-h-0 items-center justify-center overflow-y-auto"
      data-zerops-surface="new-project"
    >
      {children}
    </section>
  );
}
