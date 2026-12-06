/**
 * Who sits where in a crew's picture (`CrewSeats`), and the standing crew as its set-up's process
 * (`processSteps`) reads it: the standing crew first, then anyone its crew home lists that it
 * lacks — before the crew stands, that is everyone. One reading for the Crew tab and the proposal
 * card.
 */
import type {
  CrewSetupProcess,
  ProcessMate,
  ProcessPerson,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { crewBrokenCopyWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewLaneState, Crewmate, ServerProvider, TimestampFormat } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { crewTints, type CrewMemberSpec } from "@t3tools/shared/crewHome";

import { formatDayAwareTimestamp } from "../../../timestampFormat";

import type { CrewSeat, CrewSeatsReader } from "./CrewSeats";

/** The login a crewmate the home names none for runs on. */
export const CREW_DEFAULT_LOGIN = "claudeAgent";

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

/** Every builder's copy of the code stands. */
export const crewCopiesStand = (crewmates: ReadonlyArray<Crewmate>): boolean =>
  crewmates.every((row) => row.kind !== "writer" || builderCopy(row) === "done");

export function crewSeatsOf(input: {
  /** The standing crew; empty before it stands. */
  readonly crewmates: ReadonlyArray<Crewmate>;
  /** The crew home's members. */
  readonly members: ReadonlyArray<CrewMemberSpec>;
  readonly mateTint: MateTintId | undefined;
  readonly providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "driver">> | undefined;
  /** A run is on: a builder with a task works. */
  readonly atWork: boolean;
}): ReadonlyArray<CrewSeat> {
  const standing = new Set(input.crewmates.map((row) => row.handle));
  const tints = crewTints(input.members, input.mateTint);
  const driverOf = (login: string) =>
    input.providers?.find((provider) => provider.instanceId === login)?.driver;
  // A builder pinned to its place is that part's builder: the place stands under its name.
  const partOf = (handle: string) => {
    const member = input.members.find((candidate) => candidate.handle === handle);
    return member?.pinned === true && member.kind === "writer"
      ? (member.pool ?? member.host)
      : undefined;
  };
  return [
    ...input.crewmates.map((row): CrewSeat => ({
      key: row.handle,
      kind: row.kind,
      name: row.displayName,
      tint: row.tint,
      driver: driverOf(row.login.id),
      busy:
        making(row.lane?.state) ||
        (input.atWork && row.kind === "writer" && row.openTaskId !== null),
      tip: row.jobFirstLine,
      part: partOf(row.handle),
    })),
    ...input.members
      .filter((member) => !standing.has(member.handle))
      .map((member): CrewSeat => ({
        key: member.handle,
        kind: member.kind,
        name: member.displayName,
        tint: member.tint ?? tints.get(member.handle) ?? "slate",
        driver: driverOf(member.login ?? CREW_DEFAULT_LOGIN),
        busy: false,
        tip: member.job.split("\n")[0] ?? "",
        part: partOf(member.handle),
      })),
  ];
}

/**
 * What a seat opens: in a crew nobody leads, a standing builder's seat opens its own conversation,
 * where the person works with it directly; any other seat opens its crewmate's page.
 */
export function crewSeatOpens(
  seat: Pick<CrewSeat, "key" | "kind">,
  seats: ReadonlyArray<Pick<CrewSeat, "kind">>,
  crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "currentThreadId">>,
):
  | { readonly kind: "conversation"; readonly threadId: NonNullable<Crewmate["currentThreadId"]> }
  | { readonly kind: "crewmate" } {
  const threadId = crewmates.find((row) => row.handle === seat.key)?.currentThreadId ?? null;
  return seat.kind === "writer" && threadId !== null && !seats.some((row) => row.kind === "lead")
    ? { kind: "conversation", threadId }
    : { kind: "crewmate" };
}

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
  reader: CrewSeatsReader | null,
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
