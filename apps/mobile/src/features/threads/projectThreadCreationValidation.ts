import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export class ProjectThreadTaskRequiredError extends Schema.TaggedError<ProjectThreadTaskRequiredError>()(
  "ProjectThreadTaskRequiredError",
  {
    environmentId: EnvironmentId,
    projectId: ProjectId,
  },
) {
  override get message(): string {
    return "Enter a task before starting the thread.";
  }
}

export type ProjectThreadCreationValidationError = ProjectThreadTaskRequiredError;

/**
 * Branch recorded on a thread created from the new-task composer. An explicit
 * picker choice always wins. An untouched current-checkout draft records the
 * ref that is actually checked out, so the thread's PR badge and branch label
 * match the live git status instead of staying blank. A detached HEAD, a
 * non-repository project, or a status that has not arrived stays null rather
 * than fabricating a branch. Only the online creation path resolves a
 * checkout; a queued task cannot know the checkout it will drain against.
 */
export function resolveProjectThreadCreationBranch(input: {
  readonly selectedBranch: string | null;
  readonly currentCheckoutBranch: string | null;
}): string | null {
  return input.selectedBranch ?? input.currentCheckoutBranch;
}

export function validateProjectThreadCreation(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly initialMessageText: string;
}): ProjectThreadCreationValidationError | null {
  if (input.initialMessageText.trim().length === 0) {
    return new ProjectThreadTaskRequiredError({
      environmentId: input.environmentId,
      projectId: input.projectId,
    });
  }
  return null;
}
