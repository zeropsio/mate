/**
 * New project, as a page in the main column beside the menu (`/zerops/new`, `ZeropsNewProjectRoute`),
 * in two steps (the owner, 2026-11-23: "make the UI minimal"):
 *
 * 1. The project: what the person wants to build, its name, and *Start a project*. Folded under
 *    *Advanced options*, who can open it and the region it runs in, as tiles with this browser's
 *    latency to each, only where the account has more than one.
 * 2. Its first Mate: its face large, its name under it, *Shuffle* for another name, and *Change
 *    style*, which opens the face's colours and shapes as a ring around it (`MateFaceRing`).
 *    *Add <name> to your project* creates both; *Back to project options* returns to the first step,
 *    which keeps what was typed and chosen.
 *
 * Every choice has its default, so a name and two presses start a project. A name that will not do,
 * or what Create waits on, is said under the button; Zerops' project limit under that. Create hands
 * over at once; the person lands on the first Mate's own view.
 */
import type { LocationChoice, ProjectNameCheck } from "@t3tools/client-runtime/data";
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { ProjectGrant } from "@t3tools/client-runtime/zerops/projectAccess";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  CheckIcon,
  ChevronDownIcon,
  InfoIcon,
  MapPinIcon,
  PencilIcon,
  DicesIcon,
  ServerIcon,
  Settings2Icon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { cn } from "~/lib/utils";
import type { CreateRefusalField, NewProjectAsk } from "~/zerops/newProjectBirth";
import type { ProjectNames } from "~/zerops/useProjectNames";

import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Input } from "../ui/input";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { SectionHeader } from "../ui/section";
import { Spinner } from "../ui/spinner";
import { MateFaceRing } from "./MateFacePicker";
import { MateNameText } from "./MateNameText";
import { PressLine } from "./PressLine";
import { ProjectNameProblem } from "./ProjectNameProblem";
import { useMateShuffle, type MateShuffle } from "./useMateShuffle";
import type { ProjectAccessSlot } from "./projects/ProjectAccessChips";
import {
  faceName,
  newMateFace,
  newMateWords,
  offeredBotName,
} from "./ZeropsEnvironmentCreationDialog.logic";
import { newProjectButton, regionPlace } from "./ZeropsNewProjectForm.logic";
import { Text } from "~/components/ui/text";

/** What the form hands over: the project's name, its first Mate's, and the Mate's face. */
export interface NewProjectChoice {
  readonly name: string;
  readonly botName: string;
  readonly face: ZeropsMateFace;
  /** Who reaches its first Mate's project beyond their organization role, as chosen here. */
  readonly userRoles?: ReadonlyArray<ProjectGrant>;
}

/** What a New project form is given: its host's reads, and what Create hands over to. */
export interface NewProjectFormInput {
  /** The platform's locations; only more than one is a choice to offer. */
  readonly locations: ReadonlyArray<LocationChoice>;
  readonly locationId: string | null;
  readonly onLocation: (id: string) => void;
  /** The locations, or whether the organization has its HQ, are still being read: the button waits, with a spinner. */
  readonly loading: boolean;
  /** Why the locations could not be read; `null` when they were. */
  readonly locationError: string | null;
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
        readonly asked: Pick<NewProjectAsk, "name" | "botName" | "face" | "userRoles">;
      }
    | undefined;
  /** A Create that ended, with a way back to the form when HQ refused it for certain. */
  readonly ended?:
    | { readonly reason: string; readonly startAgain?: (() => void) | undefined }
    | undefined;
  /** Why nothing can be created here, in the form's place; Close is all there is. */
  readonly closed?: string | undefined;
  readonly onCreate: (choice: NewProjectChoice) => void;
  /** Who will reach its first Mate's project, as people chips; absent, nothing of access. */
  readonly access?: ProjectAccessSlot | undefined;
  /** The line on Zerops' project limit before Create (`ZeropsCreditForecast`); absent, none. */
  readonly forecast?: ReactNode;
}

/** What a Create pressed with no project name says, at the name. */
const NAME_YOUR_PROJECT = "Name your project.";

const PROJECT_FIELD = "zerops-new-project";
const REGION_LABEL = "zerops-new-project-region";
const LINE = "zerops-new-project-line";
const NAME_LINE = "zerops-new-project-name-line";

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
  /** Create cannot be pressed now: it is on its way, or what it needs is still being read. */
  readonly held: boolean;
  readonly press: () => void;
  readonly setUserRoles: (roles: ReadonlyArray<ProjectGrant>) => void;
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
  const [userRoles, setUserRoles] = useState<ReadonlyArray<ProjectGrant>>([]);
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
  // Create was pressed: from then on what is wrong with the Mate's name is said, as it is typed.
  const [pressed, setPressed] = useState(false);

  const calledName = faceName(botName, heldName);
  const face = newMateFace({
    name: calledName,
    picked,
    defaultTint: input.defaultTintFor,
  });
  const refused = pressed && submit.kind === "refuse" ? submit.error : undefined;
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
          people: refusal.field === "people" && sameValue(userRoles, refusal.asked.userRoles ?? []),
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
  const failed =
    retry?.reason ??
    ended?.reason ??
    (unnamed ? NAME_YOUR_PROJECT : undefined) ??
    peopleRefused ??
    mateRefused ??
    refused ??
    input.locationError ??
    undefined;
  const line =
    failed ??
    newMateWords({
      groupName: name,
      botName,
      recipe: "none",
      waitingOn: submit.kind === "wait" ? submit.on : null,
    }).line;
  const held =
    creating ||
    (ended === undefined
      ? nameRefused !== undefined ||
        peopleRefused !== undefined ||
        mateRefused !== undefined ||
        (retry === undefined &&
          (input.loading ||
            input.locationError !== null ||
            (input.locations.length > 0 && !input.locationId) ||
            submit.kind === "wait"))
      : ended.startAgain === undefined);

  const nameMate = (value: string) => {
    setTyped(value);
    const called = value.replace(/\s+/g, " ").trim();
    if (called.length > 0) setHeldName(called);
  };
  const propose = (offer: string) => {
    setProposal(offer);
    setTyped(null);
  };
  const another = taken.complete
    ? () => {
        propose(input.proposeAnotherName(botName.replace(/\s+/g, " ").trim()));
      }
    : undefined;
  const press = () => {
    if (creating || closed !== undefined) return;
    if (ended !== undefined) {
      ended.startAgain?.();
      return;
    }
    if (retry !== undefined) {
      retry.send();
      return;
    }
    setPressed(true);
    if (name.trim().length === 0) {
      nameField.current?.focus();
      return;
    }
    if (submit.kind !== "create" || held) return;
    input.onCreate({
      name: name.trim(),
      botName: called,
      face,
      ...(userRoles.length === 0 ? {} : { userRoles }),
    });
  };
  return {
    input,
    name,
    setName,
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
    held,
    press,
    setUserRoles,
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
 * Where it lives, as tiles, each with this browser's latency to it — only where the account has
 * more than one place.
 */
export function NewProjectLocation({
  form,
  className,
}: {
  readonly form: NewProjectForm;
  /** Its room in the form around it. */
  readonly className?: string;
}) {
  const { locations, locationId, onLocation, creating, retry, ended, closed } = form.input;
  if (closed !== undefined || locations.length <= 1) return null;
  const held = creating || retry !== undefined || ended !== undefined;
  return (
    <div className={cn("flex flex-col gap-4", className)} data-zerops-surface="region">
      <SectionHeader id={REGION_LABEL} level={3} title="Where the services should run" />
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
          // Holds its line while unmeasured, so a sample coming in moves nothing.
          const latency = location.latencyMs === undefined ? null : `${location.latencyMs} ms`;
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
                  <MapPinIcon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{place.city}</span>
                </span>
              )}
              <span className="mt-2 block min-h-4.5 max-w-full truncate tabular-nums">
                {latency === null ? null : `Latency: ${latency}`}
              </span>
            </RadioCard>
          );
        })}
      </RadioGroup>
      {/* Why to choose one over another. */}
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-body leading-4.5 text-muted-foreground">
        <li className="flex items-start gap-2">
          <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          Pick the region closest to your users. That gives them the lowest latency.
        </li>
        <li className="flex items-start gap-2">
          <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          GDPR requirements often point to EU hosting.
        </li>
      </ul>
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
      refusal={form.failed}
      waiting={form.failed === undefined ? form.line : undefined}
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
    : retry === undefined
      ? (label ?? newProjectButton({ projectName: form.name, botName: form.botName }))
      : "Try again";
  return (
    <Button
      aria-busy={creating || undefined}
      className={className}
      data-zerops-new-project="create"
      ref={buttonRef}
      disabled={form.held || (rolling && !startAgain)}
      size={size}
      type="submit"
    >
      {creating ? <Spinner size="md" /> : null}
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
        aria-describedby={refused ? NAME_LINE : form.unnamed ? LINE : undefined}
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
      {/* Saying nothing, it gives the column's gap back. */}
      <PressLine className="text-center empty:-mt-2" id={NAME_LINE} refusal={form.nameRefused} />
    </div>
  );
}

/** The page: the project's step, then its first Mate's. */
export function ZeropsNewProjectPage(input: NewProjectFormInput) {
  const nameField = useRef<HTMLInputElement>(null);
  const addMate = useRef<HTMLButtonElement>(null);
  const form = useNewProjectForm(input, nameField);
  const [step, setStep] = useState<"project" | "mate">("project");
  const [styling, setStyling] = useState(false);
  const { closed, forecast, creating } = input;
  // What will not do is said where it is changed.
  if (step === "mate" && (form.nameRefused !== undefined || form.peopleRefused !== undefined))
    setStep("project");
  const shuffle = useNewMateShuffle(form);
  // Each step opens on what it asks, where a keyboard is at hand: the name, then the Mate's press.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    (step === "project" ? nameField : addMate).current?.focus();
  }, [step]);
  if (closed !== undefined)
    return (
      <NewProjectPageFrame>
        <NewProjectHeading>What do you want to build?</NewProjectHeading>
        <Text className="m-0 text-center" render={<p />} variant="description">
          {closed}
        </Text>
      </NewProjectPageFrame>
    );
  if (step === "mate")
    return (
      <NewProjectPageFrame centered>
        <NewProjectFormFrame
          className="flex w-full max-w-md flex-col items-center gap-2.5"
          form={form}
        >
          <MateFaceRing
            className="my-4"
            face={form.face}
            onPickShape={form.pickShape}
            onPickTint={form.pickTint}
            open={styling}
            size="page"
          />
          <NewMateHeading form={form} />
          {/* Its two pill presses, 16 px under the name and 32 px over the press. */}
          <NewMateTools
            className="mt-1.5 mb-5.5"
            form={form}
            onStyling={setStyling}
            shuffle={shuffle}
            styling={styling}
          />
          <CreateProjectButton
            buttonRef={addMate}
            rolling={shuffle.rolling}
            className="w-80"
            form={form}
            // By the name as typed; with none yet, the Mate it will be.
            label={`Add ${form.botName.replace(/\s+/g, " ").trim() || "mate"} to your project`}
            size="lg"
          />
          {/* Saying nothing, it gives the column's gap back. */}
          <NewProjectLine className="text-center empty:-mt-2.5" form={form} />
          {forecast}
          <Button
            className="w-80"
            data-zerops-new-project="back"
            disabled={creating}
            onClick={() => {
              setStyling(false);
              setStep("project");
            }}
            size="lg"
            type="button"
            variant="ghost-muted"
          >
            Back to project options
          </Button>
        </NewProjectFormFrame>
      </NewProjectPageFrame>
    );
  return (
    <NewProjectPageFrame>
      <NewProjectHeading>What do you want to build?</NewProjectHeading>
      <form
        className="flex w-full flex-col items-center pt-6"
        data-zerops-surface="new-project-form"
        onSubmit={(event) => {
          event.preventDefault();
          // A nameless press asks for the name, at the name; a named one goes on to the Mate.
          if (form.name.trim().length === 0) form.press();
          else if (form.nameRefused === undefined && form.peopleRefused === undefined)
            setStep("mate");
        }}
      >
        {/* The name and its press, 48 px each. */}
        <div className="flex w-full flex-col gap-4">
          <NewProjectNameInput form={form} inputRef={nameField} />
          <Button
            className="w-full"
            data-zerops-new-project="start"
            disabled={form.nameRefused !== undefined || form.peopleRefused !== undefined}
            size="lg"
            type="submit"
          >
            Start a project
          </Button>
          {/* What is missing, under the press; saying nothing, it gives the column's gap back. */}
          <PressLine
            className="text-center empty:-mt-4"
            id={LINE}
            refusal={form.unnamed ? NAME_YOUR_PROJECT : form.peopleRefused}
          />
        </div>
        {/* *Project access & region setup*: 20 px under the press, as wide as the column. */}
        <NewProjectSetup className="pt-5" form={form} />
      </form>
    </NewProjectPageFrame>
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
 * The new Mate's two pill presses under its name: *Shuffle* rolls its name and look, *Change
 * style* opens its ring of colours and shapes (`MateFaceRing`) and confirms it. Pills, so they read
 * as tools on the Mate rather than the page's next step.
 */
export function NewMateTools({
  form,
  shuffle,
  styling,
  onStyling,
  className,
}: {
  readonly form: NewProjectForm;
  readonly shuffle: MateShuffle;
  /** The ring is open. */
  readonly styling: boolean;
  readonly onStyling: (styling: boolean) => void;
  /** Its room in the column around it. */
  readonly className?: string;
}) {
  const { creating } = form.input;
  return (
    <div className={cn("flex justify-center gap-1", className)}>
      <Button
        aria-busy={shuffle.rolling || undefined}
        disabled={creating}
        onClick={shuffle.roll}
        shape="round"
        size="sm"
        variant="secondary"
      >
        <DicesIcon aria-hidden />
        Shuffle
      </Button>
      <Button
        aria-expanded={styling}
        data-zerops-new-project="style"
        disabled={creating}
        shape="round"
        size="sm"
        variant="secondary"
        onClick={() => {
          onStyling(!styling);
        }}
      >
        {styling ? <CheckIcon aria-hidden /> : <PencilIcon aria-hidden />}
        {styling ? "Confirm style" : "Change style"}
      </Button>
    </div>
  );
}

/**
 * *Project access & region setup*, folded under the press, as wide as the column: the region and
 * the people, 40 px apart, opening under it.
 */
export function NewProjectSetup({
  form,
  className,
}: {
  readonly form: NewProjectForm;
  /** Its room in the column around it. */
  readonly className?: string;
}) {
  const { access, locations, closed } = form.input;
  // With one region to run in and no access to grant, there is nothing to set up: no disclosure.
  if (access === undefined && (closed !== undefined || locations.length <= 1)) return null;
  return (
    <div className={cn("self-stretch", className)} data-zerops-new-project="setup">
      <Collapsible className="flex flex-col">
        <CollapsibleTrigger className="inline-flex cursor-pointer items-center gap-1.5 self-center rounded-full px-4 py-2 font-medium text-body text-muted-foreground leading-4.5 outline-ring outline-offset-2 hover:text-foreground focus-visible:outline-2 ">
          Project access & region setup
          <ChevronDownIcon
            aria-hidden
            className="size-4 transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="flex flex-col gap-10 px-px pt-2.5 pb-0.5 text-start">
            <NewProjectLocation className="pt-6" form={form} />
            {access === undefined ? null : access(form.setUserRoles)}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

/**
 * The first run's setup: where the project will run and how many will reach it, in two lines, and *Manage location &
 * access*, which opens both in their place to change them.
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
          <Settings2Icon aria-hidden />
          {open ? "Hide settings" : "Manage location & access"}
        </Button>
      </div>
      {/* One section, shut or open: the people chosen stay chosen as it shuts. */}
      <div
        className={
          open
            ? "flex flex-col gap-10"
            : "flex flex-col items-center gap-0.5 text-center text-body text-muted-foreground"
        }
      >
        {open ? (
          <NewProjectLocation form={form} />
        ) : location === undefined ? null : (
          <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5">
            Your project will run on
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <ServerIcon aria-hidden className="size-4" />
              {regionPlace(location.name).name} server.
            </span>
          </span>
        )}
        {access === undefined ? null : (
          <div className={open ? undefined : "max-w-88 text-balance"}>
            {access(form.setUserRoles, undefined, !open)}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * New project, as a page beside the menu (the owner, 2026-11-23, to the design's measures): the
 * project's step a 480 px column whose question stands in the window's middle while folded,
 * opening its options downward, the question staying where it was; the Mate's step centred both
 * ways, scrolling once taller than the window. A scrollbar coming as the options open takes no
 * width from the column: nothing moves.
 */
export function NewProjectPageFrame({
  centered = false,
  children,
}: {
  /** Centred in the column, both ways: the Mate's step, which does not grow. */
  readonly centered?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "scrollbar-gutter-both flex h-full min-h-0 justify-center overflow-y-auto ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)",
        centered ? "pb-0" : "pb-10",
      )}
      data-zerops-surface="new-project"
    >
      {/* As tall as what it holds, so the page scrolls to its end and the room under it shows. */}
      <div
        className={cn(
          "flex w-full flex-col items-center",
          centered
            ? "my-auto max-w-176 gap-7 py-12"
            : "mt-[max(3rem,calc(50dvh-125px))] max-w-120 gap-2.5 self-start px-2",
        )}
      >
        {children}
      </div>
    </section>
  );
}
