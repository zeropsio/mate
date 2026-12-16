/**
 * An account's first run: the page beside the menu while the account holds nothing yet.
 *
 * One who may start a project meets its first Mate by name, then names the project
 * (`NewProjectStage`). The New project form is the page itself (`useNewProjectAnswer`), and Create lands on the first Mate's own page.
 *
 * One who may not start a project is told why the page is empty, under a face that waits.
 */
import { recordedMateFace, type ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { PlusIcon } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Text } from "~/components/ui/text";
import { useNewProjectDoor } from "~/zerops/addMateDoor";

import { MateFacePreview } from "../MateFacePicker";
import { NoMateProjects, useNoMateProjects } from "../NoMateProjects";
import { useNewProjectAnswer } from "../ZeropsNewProjectHost";
import { NewProjectStage, type NewProjectStageStep } from "../NewProjectStage";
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
      input={undefined}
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
    <FirstRunView input={answer.form} noMate={noMate} reachesEveryProject={reachesEveryProject} />
  );
}

/** The screen, from the form's input: what the app and the design harness draw. */
export function FirstRunView({
  input,
  opensAt = "meet",
  newProjectWhy,
  noMate,
  reachesEveryProject,
}: {
  /** What the New project form asks of, where the viewer's role starts projects. */
  readonly input: ComponentProps<typeof NewProjectStage>["input"] | undefined;
  /** Where it opens; the design harness opens it further in. */
  readonly opensAt?: NewProjectStageStep | "edit" | undefined;
  readonly newProjectWhy?: string | undefined;
  /** The projects HQ holds with no Mate, in one line (`NoMateProjects`). */
  readonly noMate?: ReactNode;
  readonly reachesEveryProject: boolean;
}) {
  const newProjectWhyId = useId();
  const words = firstRunWords({ create: input !== undefined, reachesEveryProject });
  return (
    <section
      className="@container/first-run relative isolate flex min-h-0 min-w-0 flex-auto flex-col scrollbar-gutter-both overflow-y-auto bg-background"
      data-first-run={words.kind}
      data-zerops-surface="first-run"
    >
      {words.kind === "start" && input !== undefined ? (
        <NewProjectStage input={input} noMate={noMate} note={words.note} opensAt={opensAt} />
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
