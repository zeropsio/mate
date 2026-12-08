/**
 * ZeropsGitCredential — the Mate's Git credential, held in the server's memory only.
 *
 * HQ sends the credential down the Mate's link (`git-credential`, `ZeropsHqLink`); this holds it
 * in the server process and nowhere else: no file, so the agent's shell, which runs as the
 * server's user, has nothing to read. HQ's `null` (revoked) drops it. Nothing else writes it, and
 * the credential is never logged. The link's `hello` names the version HQ sent it at while it is
 * held (`ZeropsLinkValues`, in memory too), so after a restart it holds none and names none, and HQ
 * sends a new one on that link (`spec/protocol.md`, _Deliveries and link values_).
 *
 * @module ZeropsGitCredential
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

export class ZeropsGitCredential extends Context.Service<
  ZeropsGitCredential,
  {
    /** Holds HQ's credential in place of the last one, or drops it on HQ's `null`. */
    readonly write: (credential: string | null) => Effect.Effect<void>;
    /** Whether a credential is held now. */
    readonly held: Effect.Effect<boolean>;
  }
>()("t3/zerops/ZeropsGitCredential") {}

/** A keeper that starts empty. */
export const makeGitCredential = Effect.gen(function* () {
  const held = yield* Ref.make(Option.none<string>());
  return ZeropsGitCredential.of({
    write: (credential) => Ref.set(held, Option.fromNullOr(credential)),
    held: Ref.get(held).pipe(Effect.map(Option.isSome)),
  });
});

export const layer = Layer.effect(ZeropsGitCredential, makeGitCredential);
