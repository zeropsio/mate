/**
 * New project's one screen, beside the menu: the first Mate's face, the project's name under it and
 * its location and access folded to two lines. `/zerops/new` opens on it (`ZeropsNewProjectPage`);
 * an account's first run meets the Mate before it (`FirstRunView`).
 */
import { ArrowRightIcon, DicesIcon, PencilIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

import { CreateProjectRefused } from "./CreateProjectRefused";
import { MateFaceRing } from "./MateFacePicker";
import {
  CreateProjectButton,
  NewMateHeading,
  NewProjectFormFrame,
  NewProjectHeading,
  NewProjectLine,
  NewProjectNameInput,
  NewProjectSetupLines,
  useNewMateShuffle,
  useNewProjectForm,
  type NewProjectFormInput,
} from "./ZeropsNewProjectForm";

interface NewProjectStageProps {
  readonly input: NewProjectFormInput;
  readonly noMate?: ReactNode;
  readonly opensAt: NewProjectStageStep | "edit";
  /** Leaves the project's step; without it, back to meeting the Mate. */
  readonly onClose?: () => void;
}

/** The page a press of *New project* opens. */
export function ZeropsNewProjectPage({
  input,
  onClose,
}: Required<Pick<NewProjectStageProps, "input" | "onClose">>) {
  return (
    <section
      className="relative flex h-full min-h-0 min-w-0 flex-col scrollbar-gutter-both overflow-y-auto bg-background"
      data-zerops-surface="new-project"
    >
      <NewProjectStage input={input} onClose={onClose} opensAt="project" />
    </section>
  );
}

/** Where it stands: meeting the Mate (a first run), or naming the project it starts with. */
export type NewProjectStageStep = "meet" | "project";

/**
 * The first Mate, then the project, one centred column to the design's measures (the owner,
 * 2026-12-16): the face 173 px, a quarter of the window down, staying where it is through every
 * step; under it what the step asks. The pencil on the face opens its edit in either step: the
 * colours and shapes as a ring around the face, the die at the ring's foot, the name, and *Save
 * changes* or *Cancel*, which puts the Mate back as it was.
 */
export function NewProjectStage({ input, noMate, opensAt, onClose }: NewProjectStageProps) {
  const nameField = useRef<HTMLInputElement>(null);
  const form = useNewProjectForm(input, nameField);
  const [step, setStep] = useState<NewProjectStageStep>(opensAt === "project" ? "project" : "meet");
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
        {/* The ring's room reaches 65 px past the face both ways: over what stands around it while it
            is edited, its die a press; under it otherwise. */}
        <div
          className={cn(
            "relative -my-16.25 pt-1",
            editing && "z-1",
            // Nothing to make here: the Mate stands greyed, with no pencil.
            closed !== undefined && "opacity-60 grayscale",
          )}
        >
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
          ) : closed === undefined ? (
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
          ) : null}
        </div>
        {closed !== undefined ? (
          // Why nothing can be made here, and the way on: never a dead end.
          // The refusal drawn as the first run draws it (`CreateProjectRefused`), the way on a quiet link.
          <div className="relative flex w-full flex-col items-center gap-6 pt-10 text-center">
            <CreateProjectRefused reason={closed.reason} />
            <div className="flex flex-col items-center gap-1">
              <Text className="m-0" render={<p />} variant="description">
                You can still open any project you've been added to.
              </Text>
              <Button onClick={closed.browse} size="sm" type="button" variant="link">
                Browse projects
                <ArrowRightIcon aria-hidden />
              </Button>
            </div>
          </div>
        ) : editing ? (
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
              <span className="mt-1 block text-muted-foreground/70">
                Tell me what you want, and I'll build and run it.
              </span>
            </NewProjectHeading>
            <div className="flex w-full flex-col items-center gap-4 text-center">
              <Button
                className="w-full max-w-76"
                data-zerops-new-project="start"
                size="lg"
                type="submit"
              >
                Start a project
              </Button>
              <Text render={<p />} variant="description">
                Mate is free. You pay Zerops for what your project uses, and {called} needs your own
                AI account: Claude, ChatGPT, Google or Cursor.
              </Text>
              <div className="empty:hidden">{noMate}</div>
            </div>
          </div>
        ) : (
          <div className="relative flex w-full flex-col gap-4 pt-10">
            <NewProjectNameInput form={form} inputRef={nameField} />
            <CreateProjectButton className="w-full" form={form} label="Create project" size="lg" />
            {/* What is wrong or what it waits on, the name's own too, in one place under Start;
                saying nothing, it gives the gap back. */}
            <NewProjectLine className="text-center empty:-mt-4" form={form} />
            {forecast == null ? null : <div className="text-start">{forecast}</div>}
            <NewProjectSetupLines form={form} />
          </div>
        )}
      </NewProjectFormFrame>
      {step === "project" && !editing ? (
        <span className="absolute end-4 top-4">
          <Button
            aria-label="Close"
            disabled={creating}
            onClick={onClose ?? (() => setStep("meet"))}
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
