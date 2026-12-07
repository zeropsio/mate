/**
 * A standing crew's set-up as its process (`processSteps`) reads it: when it was created, and each
 * builder's copy of the code being made, made or failed. The proposal's card and the crew's work
 * card draw it.
 *
 * Pure: no I/O.
 */
import type {
  CrewSetupProcess,
  ProcessMate,
  ProcessPerson,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { crewBrokenCopyWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewLaneState, Crewmate, TimestampFormat } from "@t3tools/contracts";

import { formatDayAwareTimestamp } from "../../../timestampFormat";

import type { CrewReader } from "./useCrewReader";

const making = (state: CrewLaneState | undefined): boolean =>
  state === "creating" || state === "setting-up";

/** A builder's copy of the code: being made, made, or failed. */
const builderCopy = (row: Crewmate): "running" | "done" | "failed" => {
  const state = row.lane?.state;
  return state === "failed" || state === "missing"
    ? "failed"
    : state === undefined || making(state)
      ? "running"
      : "done";
};

const processMate = (row: Crewmate): ProcessMate => ({
  id: row.handle,
  name: row.displayName,
  tint: row.tint,
});

/** How long a copy took to make: from when making it started to when it stood, where both are known. */
const copyTookMs = (lane: Crewmate["lane"]): number | undefined =>
  lane?.startedAt === undefined || lane.stoodAt === undefined
    ? undefined
    : Math.max(0, Date.parse(lane.stoodAt) - Date.parse(lane.startedAt));

/** Why a builder's copy failed: the engine's words, or that a copy made before is gone. */
const copyReason = (row: Crewmate, mateName: string): string | undefined => {
  if (row.lane?.state === "failed") return row.lane.detail ?? undefined;
  if (row.lane?.state === "missing") return crewBrokenCopyWord(row.lane, mateName) ?? undefined;
  return undefined;
};

/**
 * The standing crew's set-up: when it was created, each builder's copy being made, made (and how
 * long that took), or failed with its reason. The engine does not record who created the crew:
 * `by` is the person whose sign-ins the crewmates run on, where the reader is that person.
 */
export function crewSetupProcess(input: {
  readonly name: string;
  /** When the crew was created, where its server recorded it. */
  readonly createdAt: string | undefined;
  readonly crewmates: ReadonlyArray<Crewmate>;
  /** The Mate that sets it up. */
  readonly mate: ProcessMate;
  readonly by: ProcessPerson | undefined;
  /** `plan`: made for a task, whose plan its lead writes next; `task`: it waits for one. */
  readonly next: CrewSetupProcess["next"];
}): CrewSetupProcess {
  const lead = input.crewmates.find((row) => row.kind === "lead");
  const writers = input.crewmates.filter((row) => row.kind === "writer");
  return {
    process: "crew-setup",
    crew: {
      name: input.name,
      lead: lead === undefined ? undefined : processMate(lead),
      builders: writers.map(processMate),
    },
    mate: input.mate,
    created: { by: input.by, at: input.createdAt },
    builders: writers.map((row) => ({
      mate: processMate(row),
      state: builderCopy(row),
      reason: copyReason(row, input.mate.name),
      ...(row.lane?.state === "missing" ? { gone: true as const } : {}),
      tookMs: copyTookMs(row.lane),
    })),
    next: input.next,
  };
}

/**
 * The set-up's reader: the signed-in person, read at `now`, a time written as the conversation's
 * clock in their time format. Where the crew is theirs to change (`acts`), they are also the one who
 * created it (`crewSetupProcess`).
 */
export function crewProcessReader(
  reader: CrewReader | null,
  now: number,
  timestampFormat: TimestampFormat,
): ProcessReader {
  return {
    person:
      reader === null
        ? { id: "", name: "" }
        : { id: reader.id, name: reader.name, picture: reader.picture },
    now,
    clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat, now),
  };
}
