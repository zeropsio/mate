import type { BirthIntent } from "../../../zerops/birthIntent.ts";
import { nameUnderApp } from "../../../zerops/groups.ts";
import { MATE_WORD } from "../../../zerops/mateWord.ts";
import type { PlacementValue } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";

/** A placed project's name as a Mate goes by it, with the application it is named under. */
export interface PlacedMateName {
  /**
   * `mate.name`: HQ's name for it under its application (`nameUnderApp`), else its Zerops project's
   * whole name under it; empty where neither names it.
   */
  readonly name: string;
  /** Its application's name as HQ holds it; none where it is in no application or HQ names none. */
  readonly app: string | undefined;
  /** HQ's record of its application is read, or it is in no application: its name is final. */
  readonly settled: boolean;
}

/**
 * `mate.name` of a project HQ places (`placement`), read under its application's name as HQ holds
 * it; `zeropsName` is its Zerops project's name, what it goes by where HQ names it nothing. `undefined`
 * while HQ's placement of it is unread.
 */
export function placedMateName(
  read: ProjectionReads,
  projectId: string,
  zeropsName: string,
): PlacedMateName | undefined {
  const placement = read.fact("placement", projectId);
  if (placement.kind !== "known") return undefined;
  const whole = placement.value.name?.trim() || zeropsName.trim();
  const appId = placement.value.appId;
  if (appId == null) return { name: whole, app: undefined, settled: true };
  const app = read.fact("hqApp", appId);
  // While HQ's record of its application is unread it goes by its whole name, not yet settled.
  if (app.kind !== "known") return { name: whole, app: undefined, settled: false };
  const appName = app.value.name?.trim() || undefined;
  return { name: nameUnderApp(whole, appName), app: appName, settled: true };
}

/**
 * `mate.name` of a Mate as HQ's tree lists it, one still being made included: the name its birth
 * was asked for, else HQ's name for its project, under its application's name `appName`; the one
 * word "Mate" where neither names it.
 */
export function listedMateName(
  intent: BirthIntent | undefined,
  placement: PlacementValue | null,
  appName: string | undefined,
): string {
  return nameUnderApp(intent?.placement.name ?? placement?.name ?? MATE_WORD, appName);
}
