/**
 * A project's Automation as one row, in the menu and on the overview card: its faces, the Mate
 * whose task it says, when, and its one line. How it stands is `automationStanding`'s answer; this
 * only says it.
 *
 * Pure: no React, no store, no clock.
 */
import type { MenuGroup } from "@t3tools/client-runtime/data";
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import {
  MATE_SHAPE_OF_TINT,
  type MateMarkState,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";

import { rowFace, rowName } from "~/zerops/mateRowFallback";
import { comingMember } from "~/zerops/menuRows";

import {
  mateAutomatedLine,
  mateAutomatedTitle,
  mateAutomation,
  pendingBornLine,
  WAITING_FOR_A_KEY,
  type MateAutomationLine,
} from "../SidebarMateRow.logic";
import type { AutomationStanding } from "./automationStanding";

/** One automated Mate as the row reads it: HQ's facts of it. */
export interface AutomationRowMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** HQ still makes it: no task, its birth's words. */
  readonly coming?: { readonly failed: boolean } | undefined;
  /** What it is on (`mateAutomation`). */
  readonly automation: MateAutomationLine;
  /** When its task started, when it asked a person, when its last one ended (HQ's times). */
  readonly startedAt?: string | undefined;
  readonly askedAt?: string | undefined;
  readonly endedAt?: string | undefined;
  /** Needs you holds something of it for the reader. */
  readonly asksReader: boolean;
}

/** An automated Mate's HQ record as a listed Mate's row holds it (`HqNavigationMate`). */
type HqMate = NonNullable<Parameters<typeof mateAutomation>[0]> & {
  readonly task?:
    | (NonNullable<NonNullable<Parameters<typeof mateAutomation>[0]>["task"]> & {
        readonly startedAt?: string | undefined;
        readonly askedAt?: string | undefined;
      })
    | null
    | undefined;
};

/** A listed automated Mate, as the row reads it from HQ's record of it. */
export function listedAutomationMate(input: {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly mate: HqMate | null | undefined;
  readonly asksReader: boolean;
}): AutomationRowMate {
  const { mate, ...face } = input;
  const task = mate?.task;
  return {
    ...face,
    automation: mateAutomation(mate) ?? { task: null },
    startedAt: task?.startedAt,
    askedAt: task?.askedAt,
    endedAt: task?.endedAt,
  };
}

/** An automated Mate HQ still makes, as the row reads it: its face, and whether its making stopped. */
export function comingAutomationMate(input: {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly failed: boolean;
}): AutomationRowMate {
  const { failed, ...face } = input;
  return { ...face, coming: { failed }, automation: { task: null }, asksReader: false };
}

export const MONTHLY_BUDGET_REACHED = "Monthly budget reached";
export const NO_MATES_YET = "No Mates yet";
/** The row's name, wherever it stands. */
export const AUTOMATION = "Automation";

export interface AutomationRowReading {
  /** The Mate whose task the line says, before it ("Kit · "); none where the line is not one's. */
  readonly whose: string | undefined;
  readonly line: string;
  /** `on`: a task waits for a person's answer, in ink. */
  readonly tone: "quiet" | "on" | "warning" | "failed";
  /** When its lead's task started, asked or ended: the row's clock. */
  readonly at: string | undefined;
  /** Up to three faces, the lead first. */
  readonly faces: ReadonlyArray<{
    readonly projectId: string;
    readonly tint: MateTintId;
    readonly shape: MateShapeId;
    readonly state: MateMarkState;
  }>;
  /** One of them works: the ring around the seat. */
  readonly works: boolean;
  /** One of them asks the reader: the seat's needs-you dot. */
  readonly asks: boolean;
}

const SEAT = 3;

const timeOf = (at: string | undefined): number => {
  const parsed = at === undefined ? Number.NaN : Date.parse(at);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
};

/**
 * An automated Mate's face, which says whether HQ would hand it the next task: asking while its task
 * waits on a person, awake while it is on one, and idle only when it is free.
 */
export function automatedFace(task: MateAutomationLine["task"]): MateMarkState {
  if (task === null || task.done === true) return "idle";
  return task.waiting === true ? "needs" : "working";
}

const faceOf = (mate: AutomationRowMate): MateMarkState =>
  mate.coming !== undefined ? "sleep" : automatedFace(mate.automation.task);

/**
 * The Mate the row speaks for: one that asks the reader, the longest waiting first; else one whose
 * task waits for anyone's answer; else the newest task at work; else the newest that ended; else
 * the first listed, else the first being made.
 */
function leadOf(mates: ReadonlyArray<AutomationRowMate>): AutomationRowMate | undefined {
  const oldest = (
    pick: (mate: AutomationRowMate) => boolean,
    at: (m: AutomationRowMate) => string | undefined,
  ) => mates.filter(pick).toSorted((left, right) => timeOf(at(left)) - timeOf(at(right)))[0];
  const newest = (
    pick: (mate: AutomationRowMate) => boolean,
    at: (m: AutomationRowMate) => string | undefined,
  ) => mates.filter(pick).toSorted((left, right) => timeOf(at(right)) - timeOf(at(left)))[0];
  return (
    oldest(
      (mate) => mate.asksReader,
      (mate) => mate.askedAt,
    ) ??
    oldest(
      (mate) => mate.automation.task?.waiting === true,
      (mate) => mate.askedAt,
    ) ??
    newest(
      (mate) => mate.automation.task !== null,
      (mate) => mate.startedAt,
    ) ??
    newest(
      (mate) => mate.automation.last !== undefined,
      (mate) => mate.endedAt,
    ) ??
    mates.find((mate) => mate.coming === undefined) ??
    mates[0]
  );
}

/** The row for a project whose Automation is set (`automationStanding`). */
export function automationRowReading(input: {
  readonly standing: Extract<AutomationStanding, { kind: "set" }>;
  readonly mates: ReadonlyArray<AutomationRowMate>;
}): AutomationRowReading {
  const { standing, mates } = input;
  const lead = leadOf(mates);
  const seated = lead === undefined ? mates : [lead, ...mates.filter((mate) => mate !== lead)];
  const faces = seated.slice(0, SEAT).map((mate) => ({
    projectId: mate.projectId,
    tint: mate.tint,
    shape: mate.shape,
    state: faceOf(mate),
  }));
  const at =
    lead === undefined
      ? undefined
      : lead.automation.task?.waiting === true
        ? lead.askedAt
        : lead.automation.task !== null
          ? lead.startedAt
          : lead.automation.last === undefined
            ? undefined
            : lead.endedAt;
  const common = {
    at,
    faces,
    works: mates.some((mate) => faceOf(mate) === "working"),
    asks: mates.some((mate) => mate.asksReader),
  };
  switch (standing.trouble?.kind) {
    case "key":
      return { ...common, whose: undefined, line: WAITING_FOR_A_KEY, tone: "warning" };
    case "budget":
      return { ...common, whose: undefined, line: MONTHLY_BUDGET_REACHED, tone: "failed" };
    case "no-mates":
      return { ...common, whose: undefined, line: NO_MATES_YET, tone: "warning" };
    default:
      break;
  }
  if (lead === undefined)
    return { ...common, whose: undefined, line: NO_MATES_YET, tone: "warning" };
  if (lead.coming !== undefined) {
    const born = pendingBornLine({ failed: mates.some((mate) => mate.coming?.failed === true) });
    return {
      ...common,
      whose: undefined,
      line: born.words,
      tone: born.tone === "attention" ? "warning" : "quiet",
    };
  }
  const { task, last } = lead.automation;
  if (task?.waiting === true)
    return {
      ...common,
      whose: lead.name,
      line: mateAutomatedLine(lead.automation, "idle", { asksReader: lead.asksReader }).text,
      tone: "on",
    };
  const title = mateAutomatedTitle(lead.automation).text;
  return {
    ...common,
    whose: task === null && last === undefined ? undefined : lead.name,
    line: title,
    tone: "quiet",
  };
}

/** What an overview card's Automation row is drawn from: HQ's navigation of it. */
export interface CardAutomation {
  /** Its automated Mates, those still being made included. */
  readonly mates: ReadonlyArray<AutomationRowMate>;
  /** Their members' keys and projects, so the card's Mates leave them out. */
  readonly ids: ReadonlyArray<string>;
  /** HQ's navigation names a source that feeds it. */
  readonly fed: boolean;
}

/**
 * A project's Automation for its card, from its group of the menu's tree (HQ's mark on each
 * member), each listed Mate's HQ record and row; `undefined` where nothing of it is set.
 */
export function cardAutomationOf(input: {
  readonly group: MenuGroup | undefined;
  readonly fed: boolean;
  /** A listed Mate's HQ record; `undefined` where the listing holds no row of it yet. */
  readonly hqMateOf: (projectId: string) => Parameters<typeof listedAutomationMate>[0]["mate"];
  readonly listed: (projectId: string) => boolean;
  readonly rows: Readonly<Record<string, MateRowFacts>>;
  readonly asksReader: (projectId: string) => boolean;
}): CardAutomation | undefined {
  const members = (input.group?.members ?? []).flatMap((member) =>
    member.kind === "mate" && member.automated ? [member] : [],
  );
  if (members.length === 0 && !input.fed) return undefined;
  return {
    fed: input.fed,
    ids: members.flatMap((member) =>
      member.projectId === null ? [member.key] : [member.key, member.projectId],
    ),
    mates: members.map((member) => {
      const { projectId } = member;
      if (projectId !== null && member.placement !== null && input.listed(projectId))
        return listedAutomationMate({
          projectId,
          name: rowName(input.rows, projectId),
          ...rowFace(input.rows, projectId),
          mate: input.hqMateOf(projectId),
          asksReader: input.asksReader(projectId),
        });
      const coming = comingMember(member);
      const tint = coming.face?.tint ?? "slate";
      return comingAutomationMate({
        projectId: coming.projectId,
        name: coming.name,
        tint,
        shape: coming.face?.shape ?? MATE_SHAPE_OF_TINT[tint],
        failed: coming.failed === true,
      });
    }),
  };
}
