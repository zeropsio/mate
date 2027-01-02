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
 * person — never logs a room out.
 *
 * A pass owes a sign-out until the login is gone (`goneFor`). It writes what it owes
 * (`SignInStore.owed`) before it remembers the new owner, and every later pass repeats it: at the
 * next change, or {@link owedAgain} later. A login is owed with its signer, so one that Mate
 * records somebody else signed in meanwhile stays (`stillOwed`). Once its credential is gone, only
 * the sessions it left are owed: a credential found there later is another person's.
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
 * A connected computer is its person's too (`ComputerRecord.person`): with the permission it gave, it
 * leaves with them, never on to whoever owns the Mate next. Any pass ends the connection of one whose
 * person HQ no longer names the owner, or said `left` or `no_access` for. Only the record says whose
 * one is: one that names nobody stays until it is connected again.
 *
 * A project moved to another organization leaves everyone's sign-ins there, whoever they are: HQ
 * names the organization in its welcome (`organizationHeard`), and when it is not the last one it
 * named, every login a person made goes, API keys and computers included. A sign-in made after that
 * welcome stays. A Mate that remembers none only remembers this one.
 *
 * The AI tokens it runs on stay with the organization that paid for them: that pass first holds
 * them (`heldTokens.ts`), so the agent reads signed out until somebody signs in or the project gets
 * a new token. A hand-over holds none: the organization, and so who pays, is the same.
 *
 * @module ZeropsOffboarding
 */
import {
  type ZeropsAgentId,
  type ZeropsAgentLoginState,
  type ZeropsLogin,
  ProviderDriverKind,
  ProviderInstanceId,
  ZeropsUserId,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { CLAUDE_TOKEN_VARIABLES } from "../spi/agentProjectToken.ts";
import { ProviderInstances } from "../spi/providerInstances.ts";
import { computersOfPeople, leaveWithPerson } from "./computer/attach.ts";
import { computerPaths, type ComputerRecord } from "./computer/record.ts";
import { KNOWN_AGENT_IDS, ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { FINISHED_SIGN_IN, ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { withLogins, ZeropsLogins } from "./ZeropsLogins.ts";
import { holdTokens } from "./heldTokens.ts";
import type { Offboarder } from "./loginActs.ts";
import { type MateOwner, ZeropsMateOwner } from "./ZeropsMateOwner.ts";
import { type ProjectSigners, ZeropsProjectSigners } from "./ZeropsProjectSigners.ts";
import { type SignerStandings, ZeropsSignerStanding } from "./ZeropsSignerStanding.ts";
import { goneFor, type SignOutTarget, ZeropsSignOut } from "./ZeropsSignOut.ts";
import { subscribeChanges } from "./zeropsChanges.ts";
import { extraLoginAgent } from "./zeropsLoginIds.ts";
import { type OwedSignOut, ZeropsSignIns, type SignInStore } from "./zeropsSignIns.ts";

export class ZeropsOffboarding extends Context.Service<
  ZeropsOffboarding,
  {
    /**
     * Runs one pass now, on the standings HQ answered since the last pass and the owner it names,
     * and answers how many logins it signed out.
     */
    readonly checkNow: Effect.Effect<number>;
    /**
     * The organization HQ names in its welcome. Answers the pass that signs everyone out where it is
     * another than the last, else nothing.
     */
    readonly organizationHeard: (orgId: string) => Effect.Effect<Effect.Effect<void> | undefined>;
  }
>()("t3/zerops/ZeropsOffboarding") {}

/** A signer key as a sign-out names it: an agent's own login by the agent, any other by its id. */
const targetOf = (key: string): SignOutTarget =>
  (KNOWN_AGENT_IDS as ReadonlyArray<string>).includes(key)
    ? { agentId: key as ZeropsAgentId }
    : { loginId: key };

const CLAUDE = ProviderDriverKind.make("claudeAgent");

const loginKey = (login: ZeropsLogin): string => (login.default ? login.agent : login.id);

/** Signer key → whose sign-in goes; `null` where nobody is recorded. */
type Leaving = Map<string, ZeropsUserId | null>;

/**
 * Every personal login whose signer `ends` (`undefined`: no Mate signer), present or marked, and
 * every API-key login whose signer `keyEnds`.
 */
function personalSignOutTargets(
  ends: (signer: ZeropsUserId | undefined) => boolean,
  keyEnds: (signer: ZeropsUserId | undefined) => boolean,
  signers: ProjectSigners,
  logins: ReadonlyArray<ZeropsLogin>,
): Leaving {
  const leaving: Leaving = new Map();
  for (const [key, signer] of Object.entries(signers)) {
    if (signer.length === 0 || !ends(signer)) continue;
    leaving.set(key, signer);
  }
  for (const login of logins) {
    const key = loginKey(login);
    const signer = signers[key] ?? login.signedInBy;
    const keyStays = login.kind === "apiKey" && !keyEnds(signer);
    if (login.token || keyStays) {
      leaving.delete(key);
      continue;
    }
    if (login.state === "not-authorized" || !ends(signer)) continue;
    leaving.set(key, signer ?? null);
  }
  return leaving;
}

const moved = (because: OwedSignOut["because"]) =>
  because === "handed-over" || because === "owner-lost";

/** Which of two reasons for one login lasts: the organization's move, then the owner's, then the later. */
const lasting = (
  before: OwedSignOut["because"],
  now: OwedSignOut["because"],
): OwedSignOut["because"] => {
  if (before === "other-organization") return before;
  return moved(before) && !moved(now) && now !== "other-organization" ? before : now;
};

/** Whether only sessions are left of `item`: its credential is gone. */
const sessionsOnly = ({ left }: OwedSignOut): boolean =>
  left.includes("sessions") && !left.includes("credential") && !left.includes("sign-in-running");

/** What of `item` is still owed, by who signed its login in last and what HQ says. */
function stillOwed(
  item: OwedSignOut,
  now: {
    readonly owner: MateOwner;
    readonly heard: SignerStandings;
    readonly signer: ZeropsUserId | undefined;
    readonly signedAt: string | undefined;
  },
): OwedSignOut | undefined {
  const sessions = item.left.includes("sessions") ? { ...item, left: ["sessions"] } : undefined;
  if (now.signer !== undefined) {
    if (now.signer !== item.signer) {
      // The login is another person's now: the sessions opened before they signed in are not.
      const { signedAt = item.sessionsBefore } = now;
      const later = sessionsOnly(item) && item.sessionsBefore < signedAt;
      return sessions && { ...sessions, sessionsBefore: later ? item.sessionsBefore : signedAt };
    }
    // The same person let in again: a sign-in after it was owed is a new one.
    if (now.signedAt !== undefined && now.signedAt > item.since) return undefined;
  }
  // Whoever may be here now, that sign-in was made in the organization the project left.
  if (item.because === "other-organization") return item;
  // HQ may still name an owner it says left, so only what a move of the owner owes ends with them.
  if (!moved(item.because))
    return item.signer !== null && now.heard[item.signer] === "may" ? undefined : item;
  if (typeof now.owner !== "string") return item;
  if (item.signer === null) return item.because === "handed-over" ? item : sessions;
  return item.signer === now.owner ? undefined : item;
}

/** How long after a sign-out that left something, the `tries`th, the next one is. */
const owedAgain = (tries: number): Duration.Duration =>
  Duration.minutes(tries <= 1 ? 1 : tries === 2 ? 5 : 15);

export const make = (options: {
  readonly signers: Effect.Effect<ProjectSigners>;
  /** Whom HQ names the Mate's owner (`ZeropsMateOwner.owner`). */
  readonly owner: Effect.Effect<MateOwner>;
  readonly signIns: Pick<
    SignInStore,
    | "offboardedOwner"
    | "rememberOffboardedOwner"
    | "organization"
    | "rememberOrganization"
    | "owed"
    | "keepOwed"
    | "signedAt"
  >;
  /** Every default and additional login as it stands now. */
  readonly logins: Effect.Effect<ReadonlyArray<ZeropsLogin>>;
  readonly signOut: ZeropsSignOut["Service"]["signOut"];
  /** Ends the sign-ins still running that a departing person started. */
  readonly endSignInsOf: ZeropsAgentLogin["Service"]["endSignInsOf"];
  /**
   * The sign-in running on a login, by its signer key, and who started it. A repeated sign-out
   * waits for one of a person who stays, or started since: its logout would take the fresh
   * credential.
   */
  readonly signInOn?: (
    login: string,
  ) => Effect.Effect<Pick<ZeropsAgentLoginState, "startedAt" | "startedBy"> | undefined>;
  /** Take the standings HQ answered since the last pass, the later heard winning per person. */
  readonly takeHeard?: Effect.Effect<SignerStandings>;
  /**
   * Ends every use of the tokens the project and the settings hold, for an organization it left;
   * answers whether that lasts. While it does not, a later pass does it again.
   */
  readonly holdTokens?: Effect.Effect<boolean>;
  /** The computers connected or let in here, whose each is, and the end of one's connection. */
  readonly computers?: {
    readonly kept: Effect.Effect<ReadonlyArray<Pick<ComputerRecord, "id" | "person">>>;
    readonly leave: (one: Pick<ComputerRecord, "id" | "person">) => Effect.Effect<void>;
  };
}) =>
  Effect.gen(function* () {
    const pass = yield* Semaphore.make(1);
    const takeHeard = options.takeHeard ?? Effect.succeed<SignerStandings>({});
    /** The last owner a check here went by; remembered on disk once what is owed is there too. */
    const takenUp = yield* Ref.make<ZeropsUserId | undefined>(undefined);
    /** The same of the organization, and the one a welcome moved the Mate to, with when it came. */
    const organizationTakenUp = yield* Ref.make<string | undefined>(undefined);
    const movedTo = yield* Ref.make<{ readonly orgId: string; readonly at: string } | undefined>(
      undefined,
    );
    const leave = (one: Pick<ComputerRecord, "id" | "person">) =>
      (options.computers?.leave(one) ?? Effect.void).pipe(
        Effect.andThen(
          Effect.logInfo("zerops offboarding: a connected computer left with its person"),
        ),
        Effect.catchCause((why) =>
          Effect.logWarning(
            "zerops offboarding: a connected computer may still be kept",
            { computer: one.id },
            why,
          ),
        ),
        Effect.forkDetach,
      );
    /** `owedOnly`: a repeat of what is owed, which takes up nothing new. */
    const run = (owedOnly: boolean) =>
      Effect.gen(function* () {
        const heard = owedOnly ? {} : yield* takeHeard;
        const owner = yield* options.owner;
        const remembered = yield* options.signIns.offboardedOwner;
        const previous = (yield* Ref.get(takenUp)) ?? remembered;
        const handOver = typeof owner === "string" && previous !== undefined && previous !== owner;
        const lost = owner === null ? previous : undefined;
        const move = owedOnly ? undefined : yield* Ref.get(movedTo);
        const signers = yield* options.signers;
        const gone = (person: ZeropsUserId) =>
          heard[person] === "left" || heard[person] === "no_access";
        const ends = (signer: ZeropsUserId | undefined) =>
          handOver ? signer !== owner : signer === undefined || signer === lost;
        const offboarder: Offboarder = {
          ends: (person) => gone(person) || ((handOver || lost !== undefined) && ends(person)),
        };
        // First: one approved later would sign its person in on a Mate no longer theirs.
        if (!owedOnly)
          yield* options.endSignInsOf(move === undefined ? offboarder.ends : () => true);
        const signedAt = yield* options.signIns.signedAt;
        const kept = yield* options.signIns.owed;
        const owed = new Map<string, OwedSignOut>();
        for (const item of kept) {
          const { login, because, tries } = item;
          const still = stillOwed(item, {
            owner,
            heard,
            signer: signers[login],
            signedAt: signedAt[login],
          });
          if (still !== undefined) {
            owed.set(login, still);
          } else {
            yield* Effect.logInfo("zerops offboarding: a login is owed no longer", {
              login,
              because,
              tries,
            });
          }
        }
        const since = DateTime.formatIso(yield* DateTime.now);
        const owe = (
          login: string,
          signer: ZeropsUserId | null,
          because: OwedSignOut["because"],
        ) => {
          const before = owed.get(login);
          // A signer whose record went with the credential is still the one it is owed for.
          const same =
            before !== undefined && (signer === null || before.signer === signer)
              ? before
              : undefined;
          owed.set(login, {
            login,
            signer: same?.signer ?? signer,
            because: same === undefined ? because : lasting(same.because, because),
            since: same?.since ?? since,
            tries: same?.tries ?? 0,
            left: [],
            sessionsBefore: same?.sessionsBefore ?? since,
          });
        };
        // First: a login a token stood over is a person's again, and leaves with the others.
        const held =
          move === undefined || options.holdTokens === undefined || (yield* options.holdTokens);
        if (move !== undefined) {
          const everyone = () => true;
          const leaving = personalSignOutTargets(
            everyone,
            everyone,
            signers,
            yield* options.logins,
          );
          for (const [login, signer] of leaving) {
            const signedInThere = (signedAt[login] ?? "") > move.at;
            if (!signedInThere) owe(login, signer, "other-organization");
          }
          // Before the organization is remembered: no later pass ends them for it.
          for (const one of yield* options.computers?.kept ?? Effect.succeed([]))
            if (one.person !== undefined) yield* leave(one);
        }
        if (!owedOnly && (handOver || lost !== undefined)) {
          const keyEnds = (signer: ZeropsUserId | undefined) =>
            lost !== undefined && signer === lost;
          const leaving = personalSignOutTargets(ends, keyEnds, signers, yield* options.logins);
          for (const [login, signer] of leaving)
            owe(login, signer, handOver ? "handed-over" : "owner-lost");
        }
        for (const [login, signer] of Object.entries(signers)) {
          if (signer.length === 0 || !gone(signer)) continue;
          owe(login, signer, heard[signer] === "left" ? "left" : "no-access");
        }
        const keepOwed = Effect.suspend(() => options.signIns.keepOwed([...owed.values()]));
        // Before the owner is remembered: a server that dies between the two finds one of them.
        const written = owed.size === 0 && kept.length === 0 ? true : yield* keepOwed;
        if (!owedOnly && typeof owner === "string") yield* Ref.set(takenUp, owner);
        if (move !== undefined && held) {
          yield* Ref.set(organizationTakenUp, move.orgId);
          yield* Ref.update(movedTo, (next) => (next === move ? undefined : next));
        }
        const remember = Effect.gen(function* () {
          const taken = yield* Ref.get(takenUp);
          if (taken !== undefined && taken !== remembered)
            yield* options.signIns.rememberOffboardedOwner(taken);
          const organization = yield* Ref.get(organizationTakenUp);
          if (organization !== undefined && organization !== (yield* options.signIns.organization))
            yield* options.signIns.rememberOrganization(organization);
        });
        if (written) yield* remember;
        let signedOut = 0;
        for (const item of owed.values()) {
          const target = targetOf(item.login);
          const asker: Offboarder = {
            ends: (person) => offboarder.ends(person) || person === item.signer,
            ...(sessionsOnly(item) ? { sessionsBefore: item.sessionsBefore } : {}),
          };
          const running =
            item.tries === 0 || sessionsOnly(item) || options.signInOn === undefined
              ? undefined
              : yield* options.signInOn(item.login);
          if (
            running !== undefined &&
            (running.startedBy === undefined ||
              !asker.ends(running.startedBy) ||
              DateTime.formatIso(running.startedAt) > item.since)
          )
            continue;
          const end = yield* options.signOut(target, asker).pipe(
            Effect.tap(({ left }) =>
              left.length === 0
                ? Effect.void
                : Effect.logWarning("zerops offboarding: a login was not signed out", {
                    ...target,
                    left,
                  }),
            ),
            Effect.map((answer) => (goneFor(answer) ? ("signed-out" as const) : answer)),
            // A defect too: settings that cannot be written must not keep the other logins in.
            Effect.catchCause((cause) =>
              Effect.as(
                Effect.logWarning(
                  "zerops offboarding: a login was not signed out",
                  { ...target },
                  cause,
                ),
                Option.exists(
                  Cause.findErrorOption(cause),
                  ({ reason }) => reason === "unknown-login" || reason === "token-authorized",
                )
                  ? ("none" as const)
                  : { anew: false, left: item.left },
              ),
            ),
          );
          if (typeof end === "object") {
            owed.set(item.login, {
              ...item,
              tries: item.tries + 1,
              left: end.anew ? ["sessions"] : end.left,
              sessionsBefore: sessionsOnly(item)
                ? item.sessionsBefore
                : DateTime.formatIso(yield* DateTime.now),
            });
            continue;
          }
          owed.delete(item.login);
          if (end === "signed-out") signedOut += 1;
          if (item.tries > 0) {
            yield* Effect.logInfo("zerops offboarding: an owed login is gone", {
              login: item.login,
              because: item.because,
              tries: item.tries + 1,
            });
          }
        }
        if (owed.size > 0 || (yield* options.signIns.owed).length > 0) yield* keepOwed;
        // A list that could not be written holds nothing any more: no restart needs it.
        if (!written && owed.size === 0) yield* remember;
        if (!owedOnly && options.computers !== undefined) {
          // HQ may have named another while the logins were signed out.
          const now = yield* options.owner;
          // Started and not waited for: a computer slow to answer must not hide an owner from the logins.
          for (const { id, person } of yield* options.computers.kept) {
            // Whose one is, only its record says: one that names nobody is not judged.
            const stays =
              person === undefined ||
              ((now === undefined || person === now) &&
                !(person !== null && gone(ZeropsUserId.make(person))));
            if (!stays) yield* leave({ id, person });
          }
        }
        return signedOut;
      }).pipe(
        pass.withPermits(1),
        Effect.catchCause(() => Effect.succeed(0)),
      );
    const organizationHeard: ZeropsOffboarding["Service"]["organizationHeard"] = (orgId) =>
      Effect.gen(function* () {
        const last = (yield* Ref.get(organizationTakenUp)) ?? (yield* options.signIns.organization);
        if (last === undefined) yield* options.signIns.rememberOrganization(orgId);
        if (last === undefined || last === orgId) return undefined;
        const at = DateTime.formatIso(yield* DateTime.now);
        yield* Ref.update(movedTo, (before) => (before?.orgId === orgId ? before : { orgId, at }));
        yield* Effect.logInfo("zerops offboarding: another organization has this Mate", {
          before: last,
          now: orgId,
        });
        return Effect.asVoid(run(false));
      });
    return { checkNow: run(false), repeatOwed: run(true), organizationHeard };
  });

/**
 * A pass now, then one at each change; while a sign-out is owed, also `repeatOwed`,
 * {@link owedAgain} after the last.
 */
export const keepChecking = (options: {
  readonly checkNow: Effect.Effect<number>;
  readonly repeatOwed: Effect.Effect<number>;
  readonly owed: Effect.Effect<ReadonlyArray<OwedSignOut>>;
  /** The next change of what a pass goes by. */
  readonly changed: Effect.Effect<void>;
}): Effect.Effect<never> =>
  options.owed.pipe(
    Effect.flatMap((owed) => {
      const changed = Effect.as(options.changed, options.checkNow);
      if (owed.length === 0) return changed;
      const tries = Math.min(...owed.map((item) => item.tries));
      return Effect.raceFirst(
        changed,
        Effect.as(Effect.sleep(owedAgain(tries)), options.repeatOwed),
      );
    }),
    Effect.flatten,
    Effect.forever,
    (repeats) => Effect.andThen(options.checkNow, repeats),
  );

/**
 * While this is a Zerops project, one pass at start, whenever HQ answers the signers' standing
 * and whenever HQ names another owner or none; what is owed again by the clock.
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
    const agentLogin = yield* ZeropsAgentLogin;
    const signIns = yield* ZeropsSignIns;
    const computers = computerPaths(config.baseDir);
    const settings = yield* ServerSettingsService;
    const instances = yield* ProviderInstances;
    const { signOut, stopSessions } = yield* ZeropsSignOut;
    const files = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    /** Every instance but a login beyond the defaults, which is signed out as a person's. */
    const onProjectToken = (instanceId: string) => extraLoginAgent(instanceId) === undefined;
    const holdEveryToken = Effect.gen(function* () {
      if (!(yield* holdTokens(config.stateDir, process.env))) return false;
      yield* settings.forgetUnparsed;
      const { providerInstances } = yield* settings.getSettings;
      for (const [id, { driver, environment = [] }] of Object.entries(providerInstances)) {
        const typed = CLAUDE_TOKEN_VARIABLES.filter((name) =>
          environment.some((row) => row.name === name),
        );
        if (driver !== CLAUDE || !onProjectToken(id) || typed.length === 0) continue;
        yield* settings.updateSettingsFrom(() =>
          Effect.succeed([
            {
              providerInstance: {
                kind: "change" as const,
                instanceId: ProviderInstanceId.make(id),
                driver,
                change: { environment: typed.map((name) => ({ name, remove: true as const })) },
              },
            },
            undefined,
          ] as const),
        );
      }
      const running = (yield* instances.providers)
        .map(({ instanceId }) => instanceId)
        .filter(onProjectToken);
      for (const loginId of running)
        yield* stopSessions({ loginId }).pipe(
          Effect.catchCause((why) =>
            Effect.logWarning(
              "zerops offboarding: could not stop the sessions on a token",
              { loginId },
              why,
            ),
          ),
        );
      yield* instances.rebuild(onProjectToken);
      yield* agentAuth.recheckNow("claude-code");
      return true;
    }).pipe(
      Effect.provideContext(files),
      Effect.catchCause((why) =>
        Effect.as(Effect.logWarning("zerops offboarding: a token is still used", why), false),
      ),
    );
    // Answers heard between passes, kept until a pass can act on them.
    const pending = yield* Ref.make<SignerStandings>({});
    const { checkNow, repeatOwed, organizationHeard } = yield* make({
      signers: signers.signers,
      owner: mateOwner.owner,
      signIns,
      logins: Effect.gen(function* () {
        const snapshot = yield* agentAuth.latest;
        return withLogins(snapshot, yield* loginStore.latest).logins ?? [];
      }),
      signOut,
      endSignInsOf: agentLogin.endSignInsOf,
      signInOn: (login) =>
        Effect.map(agentLogin.latest, (logins) => {
          const signIn = logins[login];
          return signIn === undefined || FINISHED_SIGN_IN.has(signIn.phase) ? undefined : signIn;
        }),
      takeHeard: Ref.getAndSet(pending, {}),
      holdTokens: holdEveryToken,
      computers: {
        kept: Effect.sync(() => computersOfPeople(computers)),
        leave: (one) => Effect.promise(() => leaveWithPerson(computers, one)),
      },
    });
    if (config.zerops !== undefined) {
      const heard = signerStanding.heard.pipe(
        Stream.mapEffect((standings) => Ref.update(pending, (kept) => ({ ...kept, ...standings }))),
      );
      const changed = yield* subscribeChanges([heard, mateOwner.changes]);
      yield* Effect.forkScoped(keepChecking({ checkNow, repeatOwed, owed: signIns.owed, changed }));
    }
    return ZeropsOffboarding.of({ checkNow, organizationHeard });
  }),
);
