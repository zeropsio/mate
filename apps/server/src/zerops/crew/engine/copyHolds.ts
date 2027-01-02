/**
 * What a removal would delete with a builder's copy, and what its person was asked about. zcp reads
 * the copy's folder (`zcp lease holds`, DP-35): git names nothing it ignores, so an upload or a
 * local database would go without a word.
 *
 * @module crew/engine/copyHolds
 */
import type { CrewCommand, CrewCopyHolds, CrewCopyShown } from "@t3tools/contracts";
import { CrewCommandError } from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { ZeropsCli, type ZcpInventory } from "../../ZeropsCli.ts";
import type { ZeropsRepositories } from "../../ZeropsRepositorySource.ts";
import { laneDirectory, type CrewSeat } from "../crewLanes.ts";
import { CrewWorkspace } from "../CrewWorkspace.ts";
import { isCopyShown } from "./decide.presses.ts";
import {
  runOn,
  isCopyUnread,
  isWorking,
  membersInOrder,
  type CrewState,
  type MemberRecord,
} from "./state.ts";

/** The files only a copy's folder holds; `null`: they couldn't be read, so nobody knows. */
export type HeldFiles = ReadonlyArray<string> | null;

/** What a person let go: `null`, a copy they were told nobody can read; absent, nothing. */
export type AgreedFiles = HeldFiles | undefined;

/**
 * Whether everything the copy holds was let go. A folder let go covers what is in it; a yes to a
 * copy nobody could read covers no file a later read names.
 */
export const isLetGo = (held: HeldFiles, agreed: AgreedFiles): boolean => {
  if (held === null) return agreed === null;
  return held.every((file) =>
    agreed?.some((named) => named === file || (named.endsWith("/") && file.startsWith(named))),
  );
};

/**
 * Reads what a copy's folder holds: nothing where there is none. `stop`: as its last read, with
 * `stoodAs` the mark its removal finds it by (`CrewWorkspace.standsOn`).
 */
export const makeCopyHolds = Effect.gen(function* () {
  const workspace = yield* CrewWorkspace;
  const cli = yield* ZeropsCli;
  return (seat: CrewSeat, options: { readonly leased: boolean; readonly stop?: boolean }) =>
    Effect.gen(function* (): Effect.fn.Return<
      { readonly files: HeldFiles; readonly stoodAs?: string },
      Effect.Error<ReturnType<typeof workspace.standsOn>>
    > {
      const stands = yield* workspace.standsOn(seat, { stop: options.stop === true });
      if (Option.isNone(stands)) return { files: [] };
      const { host, stoodAs, unread } = stands.value;
      if (unread === true || (options.stop === true && stoodAs === undefined))
        return { files: null };
      const read = yield* cli.leaseHolds({
        host,
        leased: options.leased,
        path: `/var/www/${laneDirectory(seat)}`,
      });
      return {
        files: read.outcome === "holds" ? read.files : null,
        ...(stoodAs === undefined ? {} : { stoodAs }),
      };
    });
});

/**
 * The handles whose lease has ended, so their last count of work says nothing. A parked lease is
 * unmounted too, and its copy waits in it whole: zcp names its host in the inventory, silent. An
 * ended one it names no more, or as a host that answers and holds nothing. `undefined`, zcp told
 * nothing: no lease has ended.
 */
export const endedCopiesOf = (input: {
  readonly leaving: ReadonlyArray<MemberRecord>;
  readonly mounts: Extract<ZeropsRepositories, { readonly _tag: "available" }>;
  readonly inventory: ZcpInventory | undefined;
}): ReadonlyArray<string> => {
  const { leaving, mounts, inventory } = input;
  if (mounts.limitations?.length || inventory === undefined) return [];
  return leaving
    .filter(({ host }) => {
      if (mounts.repositories.some((repo) => repo.host === host)) return false;
      const named = inventory.hosts.find((each) => each.host === host);
      return (
        named === undefined ||
        (named.answered && !inventory.lines.some((line) => line.host === host))
      );
    })
    .map(({ handle }) => handle);
};

type Removal = Extract<CrewCommand, { readonly _tag: "removeCrewmate" | "removeCrew" }>;

export const isRemoval = (press: CrewCommand): press is Removal =>
  press._tag === "removeCrewmate" || press._tag === "removeCrew";

const holdsWords = ({ files, unlanded }: CrewCopyHolds, member: MemberRecord): string =>
  (files === null
    ? `${member.displayName}'s copy couldn't be read, so what only it holds isn't known`
    : `${member.displayName}'s copy holds ${listWords(files)}, saved nowhere else`) +
  (unlanded === true ? ", and it has work not landed yet" : "");

/**
 * The refusal of a removal whose question left out what a copy holds, naming it: before anything
 * goes, the person is asked again with those names. A leased copy nobody lets go of, and nobody can
 * read, is no reason: zcp reads it whole as it releases the lease, and keeps it.
 */
export const removalAsk = <E, R>(input: {
  readonly state: CrewState;
  readonly press: Removal;
  /** The copies whose lease already ended: nothing of theirs is left. */
  readonly ended: ReadonlyArray<string>;
  readonly read: (member: MemberRecord) => Effect.Effect<HeldFiles, E, R>;
}): Effect.Effect<CrewCommandError | undefined, E, R> =>
  Effect.gen(function* () {
    const { state, press } = input;
    const leaving = membersInOrder(state).filter(
      (member) => press._tag === "removeCrew" || press.handle === member.handle,
    );
    // Refused by the crew itself, in its own words.
    if (
      press._tag === "removeCrew" &&
      (runOn(state) !== undefined || state.upNext?.press.from?.task !== undefined)
    )
      return undefined;
    if (leaving.some((member) => isWorking(state, member.handle))) return undefined;
    const shown: ReadonlyArray<CrewCopyShown> =
      press._tag === "removeCrew"
        ? (press.drops ?? [])
        : press.copy === undefined
          ? []
          : [press.copy];
    const asked = yield* Effect.forEach(
      leaving.filter(
        (member) =>
          member.kind === "writer" &&
          member.host !== null &&
          member.lane !== null &&
          !input.ended.includes(member.handle),
      ),
      (member) =>
        Effect.gen(function* () {
          const copy = shown.find((each) => isCopyShown(member, each));
          const read = yield* input.read(member);
          // Its need says nobody can read it: a read that names nothing doesn't answer that.
          const files = isCopyUnread(state, member.handle) && read?.length === 0 ? null : read;
          if (isLetGo(files, copy?.files)) return [];
          const letGo = press.discardUnlanded === true && copy !== undefined;
          if (
            files === null &&
            member.pool !== null &&
            !letGo &&
            !isCopyUnread(state, member.handle)
          )
            return [];
          const holds: CrewCopyHolds = {
            handle: member.handle,
            files,
            ...((member.lane?.stats?.ahead ?? 0) > 0 ? { unlanded: true as const } : {}),
          };
          return [{ holds, words: holdsWords(holds, member) }];
        }),
      { concurrency: "unbounded" },
    );
    const copies = asked.flat();
    if (copies.length === 0) return undefined;
    const words = copies.map((copy) => copy.words).join(". ");
    return new CrewCommandError({
      reason: "unlanded-commits",
      // A page from before the files were named, or the Mate's tool, shows them and who asks.
      detail: `${words}. The Crew tab asks before dropping it; reload the page if it doesn't`,
      copies: copies.map((copy) => copy.holds),
    });
  });
