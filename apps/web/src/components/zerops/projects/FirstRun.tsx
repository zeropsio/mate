/**
 * An account's first run: the page beside the menu while the account holds nothing yet.
 *
 * One who may start a project meets its first Mate by name, then names the project
 * (`FirstRunStage`). The New project form is the page itself (`useNewProjectAnswer`,
 * `useNewProjectForm`), and Create lands on the first Mate's own page.
 *
 * One who may not start a project is told why the page is empty, under a face that waits.
 */
import { recordedMateFace, type ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { DicesIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";
import { useNewProjectDoor } from "~/zerops/addMateDoor";

import { MateFacePreview, MateFaceRing } from "../MateFacePicker";
import { NoMateProjects, useNoMateProjects } from "../NoMateProjects";
import { useNewProjectAnswer } from "../ZeropsNewProjectHost";
import {
  CreateProjectButton,
  NewMateHeading,
  NewProjectHeading,
  NewProjectFormFrame,
  NewProjectLine,
  NewProjectNameInput,
  NewProjectSetupLines,
  useNewMateShuffle,
  useNewProjectForm,
  type NewProjectForm,
  type NewProjectFormInput,
} from "../ZeropsNewProjectForm";
import { firstRunWords } from "./firstRun.logic";

/** Who waits with a person who may not start a project: nobody yet, in the unread face. */
const NOBODY: ZeropsMateFace = recordedMateFace(undefined);

/** The screen, wired. */
export function FirstRunScreen({ reachesEveryProject }: { readonly reachesEveryProject: boolean }) {
  const newProject = useNewProjectDoor();
  const noMate = <NoMateProjects count={useNoMateProjects()} />;
  return newProject.kind === "offered" ? (
    <FirstRunStart noMate={noMate} reachesEveryProject={reachesEveryProject} />
  ) : (
    <FirstRunView
      form={undefined}
      newProjectWhy={newProject.kind === "off" ? newProject.why : undefined}
      noMate={noMate}
      reachesEveryProject={reachesEveryProject}
    />
  );
}

function FirstRunStart({
  noMate,
  reachesEveryProject,
}: {
  readonly noMate: ReactNode;
  readonly reachesEveryProject: boolean;
}) {
  const answer = useNewProjectAnswer();
  // The organization is chosen before a first run is: its read back is never awaited here.
  if (answer.kind !== "form") return null;
  return (
    <FirstRunFormView
      input={answer.form}
      noMate={noMate}
      reachesEveryProject={reachesEveryProject}
    />
  );
}

/** The screen with its form, from the form's input: what the app and the design harness draw. */
export function FirstRunFormView({
  input,
  opensAt,
  noMate,
  reachesEveryProject,
}: {
  readonly input: NewProjectFormInput;
  readonly opensAt?: FirstRunStep | "edit";
  readonly noMate?: ReactNode;
  readonly reachesEveryProject: boolean;
}) {
  const nameField = useRef<HTMLInputElement>(null);
  const form = useNewProjectForm(input, nameField);
  return (
    <FirstRunView
      form={form}
      nameField={nameField}
      noMate={noMate}
      opensAt={opensAt}
      reachesEveryProject={reachesEveryProject}
    />
  );
}

export function FirstRunView({
  form,
  nameField,
  opensAt = "meet",
  newProjectWhy,
  noMate,
  reachesEveryProject,
}: {
  /** The New project form, where the viewer's role starts projects. */
  readonly form: NewProjectForm | undefined;
  /** Its project's name field. */
  readonly nameField?: RefObject<HTMLInputElement | null> | undefined;
  /** Where it opens; the design harness opens it further in. */
  readonly opensAt?: FirstRunStep | "edit" | undefined;
  readonly newProjectWhy?: string | undefined;
  /** The projects HQ holds with no Mate, in one line (`NoMateProjects`). */
  readonly noMate?: ReactNode;
  readonly reachesEveryProject: boolean;
}) {
  const newProjectWhyId = useId();
  const words = firstRunWords({ create: form !== undefined, reachesEveryProject });
  return (
    <section
      className="@container/first-run relative isolate flex min-h-0 min-w-0 flex-auto flex-col overflow-y-auto bg-background"
      data-first-run={words.kind}
      data-zerops-surface="first-run"
    >
      {words.kind === "start" && form !== undefined && nameField !== undefined ? (
        <FirstRunStage
          form={form}
          nameField={nameField}
          noMate={noMate}
          note={words.note}
          opensAt={opensAt}
        />
      ) : words.kind === "wait" ? (
        <EmptyState
          action={
            newProjectWhy === undefined ? undefined : (
              <>
                <Button
                  aria-describedby={newProjectWhyId}
                  disabled
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  <PlusIcon aria-hidden />
                  New project
                </Button>
                <Text id={newProjectWhyId} render={<p />} variant="description">
                  {newProjectWhy}
                </Text>
              </>
            )
          }
          mark={<MateFacePreview className="size-16" face={NOBODY} />}
          size="page"
          title={words.heading}
        >
          {words.body}
          <span className="mt-2 block empty:hidden">{noMate}</span>
        </EmptyState>
      ) : null}
    </section>
  );
}

/** Where the first run stands: meeting the Mate, or naming the project it starts with. */
export type FirstRunStep = "meet" | "project";

/**
 * The first Mate, then the project, one centred column to the design's measures (the owner,
 * 2026-12-16): the face 173 px, a quarter of the window down, staying where it is through every
 * step; under it what the step asks. The pencil on the face opens its edit in either step: the
 * colours and shapes as a ring around the face, the die at the ring's foot, the name, and *Save
 * changes* or *Cancel*, which puts the Mate back as it was.
 */
function FirstRunStage({
  form,
  nameField,
  noMate,
  note,
  opensAt,
}: {
  readonly form: NewProjectForm;
  readonly nameField: RefObject<HTMLInputElement | null>;
  readonly noMate: ReactNode;
  readonly note: string | undefined;
  readonly opensAt: FirstRunStep | "edit";
}) {
  const [step, setStep] = useState<FirstRunStep>(opensAt === "project" ? "project" : "meet");
  // While the Mate is edited: what puts it back as it was.
  const [putBack, setPutBack] = useState<(() => void) | null>(() =>
    opensAt === "edit" ? form.holdMate() : null,
  );
  const editing = putBack !== null;
  const mateName = useRef<HTMLInputElement>(null);
  const shuffle = useNewMateShuffle(form);
  const { closed, creating, forecast } = form.input;
  const called = form.botName.replace(/\s+/g, " ").trim();
  // Each step opens on what it asks, ready to type, where a keyboard is at hand: never raising a
  // phone's over the Mate.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (editing) mateName.current?.focus();
    else if (step === "project") nameField.current?.focus();
  }, [editing, nameField, step]);
  const save = () => {
    if (called !== "" && !shuffle.rolling) setPutBack(null);
  };
  return (
    <>
      {/* A quarter of the window over the face. */}
      <div aria-hidden className="min-h-20 shrink-0 basis-1/4" />
      <NewProjectFormFrame
        className="mx-auto flex w-full max-w-122 flex-col items-center shrink-0 px-6 pb-20"
        form={form}
        onPress={editing ? save : step === "meet" ? () => setStep("project") : form.press}
      >
        {/* The ring's room reaches 65 px past the face both ways, over what stands around it. */}
        <div className="relative -my-16.25 pt-1">
          <MateFaceRing
            face={form.face}
            onPickShape={form.pickShape}
            onPickTint={form.pickTint}
            open={editing}
            size="stage"
          />
          {editing ? (
            <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2">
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
            <span className="absolute top-48.5 left-49.5 grid rounded-full bg-background/60 p-1">
              <Button
                aria-label={`Edit ${called}`}
                data-zerops-new-project="style"
                disabled={creating || closed !== undefined}
                onClick={() => setPutBack(() => form.holdMate())}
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
        {editing ? (
          <div className="relative flex flex-col items-center gap-8 pt-24">
            <div className="max-w-full border-b border-border px-0.5 pb-1.5">
              <NewMateHeading form={form} inputRef={mateName} />
            </div>
            <div className="flex gap-2">
              <Button
                disabled={shuffle.rolling}
                onClick={() => {
                  putBack();
                  setPutBack(null);
                }}
                size="lg"
                type="button"
                variant="secondary"
              >
                Cancel
              </Button>
              <Button disabled={called === "" || shuffle.rolling} size="lg" type="submit">
                Save changes
              </Button>
            </div>
          </div>
        ) : step === "meet" ? (
          <div className="relative flex w-full flex-col items-center gap-10 pt-9">
            <NewProjectHeading>
              Hi, I'm {called}, your AI developer.
              <span className="mt-1 block text-muted-foreground/70">What do you want to do?</span>
            </NewProjectHeading>
            <div className="flex w-full flex-col items-center gap-4 text-center">
              {closed === undefined ? (
                <Button
                  className="w-full max-w-76"
                  data-zerops-new-project="start"
                  size="lg"
                  type="submit"
                >
                  Start a project
                </Button>
              ) : (
                <Text className="m-0" render={<p />} variant="description">
                  {closed}
                </Text>
              )}
              {note === undefined ? null : (
                <p className="m-0 text-caption leading-4.25 text-pretty text-muted-foreground">
                  {note}
                </p>
              )}
              <div className="empty:hidden">{noMate}</div>
            </div>
          </div>
        ) : (
          <div className="relative flex w-full flex-col gap-4 pt-10">
            {closed === undefined ? (
              <>
                <NewProjectNameInput form={form} inputRef={nameField} />
                <CreateProjectButton
                  className="w-full"
                  form={form}
                  label="Start a project"
                  size="lg"
                />
                {/* What is wrong or what it waits on; saying nothing, it gives the gap back. */}
                <NewProjectLine className="text-center empty:-mt-4" form={form} />
                {forecast}
                <NewProjectSetupLines form={form} />
              </>
            ) : (
              <Text className="m-0 text-center" render={<p />} variant="description">
                {closed}
              </Text>
            )}
          </div>
        )}
      </NewProjectFormFrame>
      {step === "project" && !editing ? (
        <span className="absolute end-4 top-4">
          <Button
            aria-label="Close"
            disabled={creating}
            onClick={() => setStep("meet")}
            size="icon-md"
            type="button"
            variant="ghost-muted"
          >
            <XIcon aria-hidden />
          </Button>
        </span>
      ) : null}
    </>
  );
}
