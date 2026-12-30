import type {
  ConversationStands,
  EnvironmentId,
  OrchestrationProjectShell,
  OrchestrationThread,
  OrchestrationThreadShell,
} from "@t3tools/contracts";

export interface EnvironmentProject extends OrchestrationProjectShell {
  readonly environmentId: EnvironmentId;
}

/** What the engine's records add to a conversation's shell (`overlayEngineRow`). */
export interface EngineShellWords {
  /** Its owner's finished answer of where it stands. Absent from an older server. */
  readonly stands?: ConversationStands | undefined;
  /** When the usage limit pausing it resets, from the same record; null where none is known. */
  readonly pausedUntil?: string | null | undefined;
}

export interface EnvironmentThreadShell extends OrchestrationThreadShell, EngineShellWords {
  readonly environmentId: EnvironmentId;
}

export interface EnvironmentThread extends OrchestrationThread {
  readonly environmentId: EnvironmentId;
}

export function scopeProject(
  environmentId: EnvironmentId,
  project: OrchestrationProjectShell,
): EnvironmentProject {
  return { ...project, environmentId };
}

export function scopeThreadShell(
  environmentId: EnvironmentId,
  thread: OrchestrationThreadShell,
): EnvironmentThreadShell {
  return { ...thread, environmentId };
}

export function scopeThread(
  environmentId: EnvironmentId,
  thread: OrchestrationThread,
): EnvironmentThread {
  return { ...thread, environmentId };
}
