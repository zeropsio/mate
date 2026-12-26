/**
 * ZeropsOffboarding — a person this project no longer opens for is signed out
 * of every login they signed in here (X4), and so is everyone but the new
 * owner once the Mate changes hands.
 *
 * Whenever HQ answers the signers' standing (`ZeropsSignerStanding`, asked only
 * at a turn start), it reads
 * who signed each login in (`ZeropsProjectSigners`, an agent's own login and
 * any beyond the defaults) and signs out every login whose signer HQ said `left` or
 * `no_access` for, by the one sign-out a person can ask for (`ZeropsSignOut`):
 * its login session cancelled (never one a person who stays started, as a new owner signing in
 * while the hand-over reaches the Mate), its live provider sessions stopped, its CLI
 * logged out, its credential gone, an agent's flag cleared. A login they made with an API key is
 * forgotten with its key. Any other answer
 * signs nobody out: HQ silent — unreachable, refusing, or `unknown` for a
 * person — never logs a room out. A sign-out that stumbles is logged, the rest go on.
 *
 * The same pass watches whose the Mate is: the owner HQ names
 * (`ZeropsMateOwner`), moved by a hand-over or by another person's sign-in, and
 * a pass runs each time it moves. When HQ names a person other than the last
 * one it named, every personal login not signed in by the new owner is signed out the same way,
 * whatever access its signer keeps through their organization role. That includes an OAuth
 * credential made in a terminal and authorized in the dashboard: it has no Mate signer, so the
 * hand-over ends it and the new owner signs in through Mate. Project tokens and API-key logins
 * stay through a hand-over. The baseline is kept with the server's sign-in records so a
 * hand-over is seen across a restart.
 *
 * HQ naming nobody after an owner is that owner's loss: HQ clears a Mate's owner only when Zerops
 * confirmed they left the organization or cannot open the project, and sends no `owner` value on a
 * read it could not make. From then on anyone the project opens for may act here, so the pass that
 * hears it signs out the owner's logins, API keys included, and the personal ones with no Mate
 * signer, and leaves every other person's. The baseline stays at the owner who left: a Mate stopped or unlinked meanwhile
 * does it at its next start or link, and the next owner named is still a hand-over.
 *
 * Voice's OpenAI key is there only for the Mate's owner (`VoiceKeys`): any pass that finds one kept
 * for a person HQ does not name the owner removes it, so one that failed is made up for, and so does
 * `left` or `no_access` for its person. Until HQ first sent an owner none is removed.
 *
 * A connected computer is its person's too (`ComputerRecord.person`): with the permission it gave, it
 * leaves with them, never on to whoever owns the Mate next. Any pass ends the connection of one whose
 * person HQ no longer names the owner, or said `left` or `no_access` for. One kept from before the
 * record named a person is the owner's of that time.
 *
 * @module ZeropsOffboarding
 */
import {
  type ZeropsAgentId,
  type ZeropsLogin,
  ZeropsUserId,
  SessionSubject,
  type VoiceError,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { readComputerRecords, writeComputerRecord } from "./computer/attach.ts";
import { forgetComputer } from "./computer/client.ts";
import { computerPaths, type ComputerRecord } from "./computer/record.ts";
import { KNOWN_AGENT_IDS, ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { withLogins, ZeropsLogins } from "./ZeropsLogins.ts";
import type { Offboarder } from "./loginActs.ts";
import { type MateOwner, ZeropsMateOwner } from "./ZeropsMateOwner.ts";
import { type ProjectSigners, ZeropsProjectSigners } from "./ZeropsProjectSigners.ts";
import { type SignerStandings, ZeropsSignerStanding } from "./ZeropsSignerStanding.ts";
import { type SignOutTarget, ZeropsSignOut } from "./ZeropsSignOut.ts";
import { subscribeChanges } from "./zeropsChanges.ts";
import { ownsMate, VoiceKeys } from "../voice/VoiceKeys.ts";
import { ZeropsSignIns, type SignInStore } from "./zeropsSignIns.ts";

export class ZeropsOffboarding extends Context.Service<
  ZeropsOffboarding,
  {
    /**
     * Runs one pass now, on the standings HQ answered since the last pass and the owner it names,
     * and answers how many logins it signed out.
     */
    readonly checkNow: Effect.Effect<number>;
  }
>()("t3/zerops/ZeropsOffboarding") {}

/** A signer key as a sign-out names it: an agent's own login by the agent, any other by its id. */
const targetOf = (key: string): SignOutTarget =>
  (KNOWN_AGENT_IDS as ReadonlyArray<string>).includes(key)
    ? { agentId: key as ZeropsAgentId }
    : { loginId: key };

const targetKey = (target: SignOutTarget): string =>
  "agentId" in target ? `agent:${target.agentId}` : `login:${target.loginId}`;

const loginKey = (login: ZeropsLogin): string => (login.default ? login.agent : login.id);

const loginTarget = (login: ZeropsLogin): SignOutTarget =>
  login.default ? { agentId: login.agent } : { loginId: login.id };

/**
 * Every personal login whose signer `ends` (`undefined`: no Mate signer), present or marked, and
 * every API-key login whose signer is `lost`.
 */
function personalSignOutTargets(
  ends: (signer: ZeropsUserId | undefined) => boolean,
  lost: ZeropsUserId | undefined,
  signers: ProjectSigners,
  logins: ReadonlyArray<ZeropsLogin>,
): ReadonlyArray<SignOutTarget> {
  const targets = new Map<string, SignOutTarget>();
  for (const [key, signer] of Object.entries(signers)) {
    if (signer.length === 0 || !ends(signer)) continue;
    const target = targetOf(key);
    targets.set(targetKey(target), target);
  }
  for (const login of logins) {
    const target = loginTarget(login);
    const signer = signers[loginKey(login)] ?? login.signedInBy;
    const keyStays = login.kind === "apiKey" && (lost === undefined || signer !== lost);
    if (login.token || keyStays) {
      targets.delete(targetKey(target));
      continue;
    }
    if (login.state === "not-authorized" || !ends(signer)) continue;
    targets.set(targetKey(target), target);
  }
  return [...targets.values()];
}

/**
 * Whose a kept computer is. One the record names nobody for was connected under the owner this Mate
 * had last; one connected while HQ named none (`null`) is no later owner's.
 */
const personOf = (
  { person }: ComputerRecord,
  owner: string | null,
  previous: string | undefined,
): string | null => (person === undefined ? (previous ?? owner) : person);

export const make = (options: {
  readonly signers: Effect.Effect<ProjectSigners>;
  /** Whom HQ names the Mate's owner (`ZeropsMateOwner.owner`). */
  readonly owner: Effect.Effect<MateOwner>;
  readonly signIns: Pick<SignInStore, "offboardedOwner" | "rememberOffboardedOwner">;
  /** Every default and additional login as it stands now. */
  readonly logins: Effect.Effect<ReadonlyArray<ZeropsLogin>>;
  readonly signOut: ZeropsSignOut["Service"]["signOut"];
  /** Take the standings HQ answered since the last pass, the later heard winning per person. */
  readonly takeHeard?: Effect.Effect<SignerStandings>;
  /** The computers connected here, whose each is, and the end of one's connection. */
  readonly computers?: {
    readonly kept: Effect.Effect<ReadonlyArray<ComputerRecord>>;
    readonly keepAs: (computer: ComputerRecord, person: string | null) => Effect.Effect<void>;
    readonly leave: (id: string) => Effect.Effect<void>;
  };
  /** Voice's key: the session subject of who added it, and its removal. */
  readonly voiceKey?: {
    readonly holder: Effect.Effect<string | undefined, VoiceError>;
    readonly remove: Effect.Effect<void, VoiceError>;
  };
}) =>
  Effect.gen(function* () {
    const pass = yield* Semaphore.make(1);
    const takeHeard = options.takeHeard ?? Effect.succeed<SignerStandings>({});
    return ZeropsOffboarding.of({
      checkNow: Effect.gen(function* () {
        const heard = yield* takeHeard;
        const owner = yield* options.owner;
        const previous = yield* options.signIns.offboardedOwner;
        const handOver = typeof owner === "string" && previous !== undefined && previous !== owner;
        const lost = owner === null ? previous : undefined;
        const signers = yield* options.signers;
        const targets = new Map<string, SignOutTarget>();
        const gone = (person: ZeropsUserId) =>
          heard[person] === "left" || heard[person] === "no_access";
        const ends = (signer: ZeropsUserId | undefined) =>
          handOver ? signer !== owner : signer === undefined || signer === lost;
        const offboarder: Offboarder = {
          ends: (person) => gone(person) || ((handOver || lost !== undefined) && ends(person)),
        };
        if (handOver || lost !== undefined) {
          for (const target of personalSignOutTargets(ends, lost, signers, yield* options.logins))
            targets.set(targetKey(target), target);
        }
        for (const [key, signer] of Object.entries(signers)) {
          if (signer.length === 0 || !gone(signer)) continue;
          const target = targetOf(key);
          targets.set(targetKey(target), target);
        }
        const voiceHolder =
          options.voiceKey === undefined
            ? undefined
            : yield* options.voiceKey.holder.pipe(
                Effect.catch((error) =>
                  Effect.as(
                    Effect.logWarning(
                      "zerops offboarding: whose the voice key is could not be read, so it may still be kept",
                      { error },
                    ),
                    undefined,
                  ),
                ),
              );
        const voicePerson =
          voiceHolder === undefined ? undefined : zeropsUserIdOf(SessionSubject.make(voiceHolder));
        const voiceStanding = voicePerson === undefined ? undefined : heard[voicePerson];
        if (
          options.voiceKey !== undefined &&
          voiceHolder !== undefined &&
          ((owner !== undefined && !ownsMate(owner, voiceHolder)) ||
            voiceStanding === "left" ||
            voiceStanding === "no_access")
        ) {
          yield* options.voiceKey.remove.pipe(
            Effect.tap(() =>
              Effect.logInfo("zerops offboarding: the voice key left with its person"),
            ),
            Effect.catch((error) =>
              Effect.logWarning("zerops offboarding: the voice key was not removed", { error }),
            ),
          );
        }
        let signedOut = 0;
        for (const target of targets.values()) {
          const done = yield* options.signOut(target, offboarder).pipe(
            Effect.as(true),
            // A defect too: settings that cannot be written must not keep the other logins in.
            Effect.catchCause((cause) =>
              Effect.as(
                Effect.logWarning(
                  "zerops offboarding: a login was not signed out",
                  { ...target },
                  cause,
                ),
                false,
              ),
            ),
          );
          if (done) signedOut += 1;
        }
        // Another owner named during this pass has a pass of their own: it starts from the same place.
        let finished = (yield* options.owner) === owner;
        if (options.computers !== undefined && finished) {
          const { kept, keepAs, leave } = options.computers;
          for (const computer of yield* kept) {
            const person =
              owner === undefined ? computer.person : personOf(computer, owner, previous);
            const stays =
              (owner === undefined || person === owner) &&
              !(typeof person === "string" && gone(ZeropsUserId.make(person)));
            // Named first: one that could not leave now is never taken for the next owner's.
            const named =
              person === undefined || computer.person === person
                ? Effect.void
                : keepAs(computer, person).pipe(
                    // Whose it was is asked again from the same place, not from the next owner's.
                    Effect.tapCause(() => Effect.sync(() => void (finished = false))),
                  );
            const left = Effect.andThen(
              leave(computer.id),
              Effect.logInfo("zerops offboarding: a connected computer left with its person"),
            );
            yield* Effect.andThen(named, stays ? Effect.void : left).pipe(
              Effect.catchCause((failed) =>
                Effect.logWarning(
                  "zerops offboarding: a connected computer may still be kept",
                  { computer: computer.id },
                  failed,
                ),
              ),
            );
          }
        }
        // Record a transition after the sign-out pass so an interrupted pass can finish on boot.
        if (finished && typeof owner === "string" && (previous === undefined || handOver))
          yield* options.signIns.rememberOffboardedOwner(owner);
        return signedOut;
      }).pipe(
        pass.withPermits(1),
        Effect.catchCause(() => Effect.succeed(0)),
      ),
    });
  });

/**
 * While this is a Zerops project, one pass at start, whenever HQ answers the signers' standing,
 * whenever HQ names another owner or none and whenever voice's key changes.
 */
export const layer = Layer.effect(
  ZeropsOffboarding,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const signers = yield* ZeropsProjectSigners;
    const signerStanding = yield* ZeropsSignerStanding;
    const mateOwner = yield* ZeropsMateOwner;
    const agentAuth = yield* ZeropsAgentAuth;
    const loginStore = yield* ZeropsLogins;
    const voiceKeys = yield* VoiceKeys;
    const computers = computerPaths(config.baseDir);
    // Answers heard between passes, kept until a pass can act on them.
    const pending = yield* Ref.make<SignerStandings>({});
    const service = yield* make({
      signers: signers.signers,
      owner: mateOwner.owner,
      signIns: yield* ZeropsSignIns,
      logins: Effect.gen(function* () {
        const snapshot = yield* agentAuth.latest;
        return withLogins(snapshot, yield* loginStore.latest).logins ?? [];
      }),
      signOut: (yield* ZeropsSignOut).signOut,
      takeHeard: Ref.getAndSet(pending, {}),
      computers: {
        kept: Effect.sync(() => readComputerRecords(computers).computers),
        keepAs: (computer, person) =>
          Effect.sync(() => writeComputerRecord(computers, { ...computer, person })),
        leave: (id) => Effect.asVoid(Effect.promise(() => forgetComputer(computers, id))),
      },
      voiceKey: {
        holder: voiceKeys.keptFor,
        remove: voiceKeys.remove,
      },
    });
    if (config.zerops !== undefined) {
      const heard = signerStanding.heard.pipe(
        Stream.mapEffect((standings) => Ref.update(pending, (kept) => ({ ...kept, ...standings }))),
      );
      const moved = yield* subscribeChanges([heard, mateOwner.changes, voiceKeys.changes]);
      yield* Effect.forkScoped(
        Effect.andThen(service.checkNow, Effect.forever(Effect.andThen(moved, service.checkNow))),
      );
    }
    return service;
  }),
);
