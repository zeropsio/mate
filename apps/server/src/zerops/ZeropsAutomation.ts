/**
 * Whether this Mate is automated, and the organization's keys its agents run on.
 *
 * An automated Mate (`LinkedMate.automated`, decisions 1 and 8) takes tasks from outside and runs
 * only on the organization's API keys, never on a person's subscription. HQ says which it is in
 * the Mate's state (`GET /api/mate/state`, which the link asks at an opening while the Mate holds
 * no word of HQ's on it) and hands an automated Mate the keys in a `provider-keys` frame; the link
 * passes both here (`heard`, `keysHeard`). The keys go to the default OpenCode instance as
 * sensitive variables — the settings keep them in the secret store, and a client only ever reads
 * that one is set — and OpenCode is turned on. An ordinary Mate sets none of them.
 *
 * The keys' frame names the model the organization picked for its automated Mates, one of the
 * offered list (`automatedModels`); anything else, or none, is the default (`automatedModelOf`).
 * Each new task's run and the stand-up start on it (`modelSelection`); a run under way keeps the
 * model it started on.
 *
 * The flag is HQ's and never changes once the Mate is made in its organization, so HQ's last word on it, and on the
 * model, is kept in the server's state directory (`automated-mate.json`) and a restart starts from
 * it, so HQ is asked once per Mate: an automated Mate never lets a person's subscription in while
 * its link waits for HQ, nor runs a task on another model. A Mate HQ never said is automated
 * starts as ordinary.
 *
 * @module ZeropsAutomation
 */
import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ModelSelection,
  type ServerSettings,
} from "@t3tools/contracts";
import {
  automatedModelOf,
  automatedModelOffer,
  automatedOpenCodeModel,
  defaultOpenCodeInstance,
  OPENCODE_KEY_PROVIDERS,
  openCodeInstanceEdit,
  openCodeKeyChange,
  openCodeKeyIsSet,
  openCodeKeyValue,
} from "@t3tools/shared/openCodeKeyProviders";
import type { KeyLinkDown, LinkedMate } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import {
  automatedMateFileOf,
  encodeAutomatedMateFile,
  readAutomatedMateFile,
} from "../automatedMateFile.ts";
import * as ServerConfig from "../config.ts";
import { ServerSettingsService } from "../serverSettings.ts";

/** What an automated Mate answers a sign-in, or a run on one: nobody's subscription runs it. */
export const AUTOMATED_MATE_SIGNS_NOBODY_IN =
  "An automated Mate runs on your organization's API key; nobody signs in to it.";

const OPENCODE = ProviderDriverKind.make("opencode");

/** The provider an automated Mate's agents run on with the organization's key: Nebius first. */
const AUTOMATED_PROVIDER = OPENCODE_KEY_PROVIDERS[0]!;

/**
 * What an automated Mate's agents run on until the organization picks a model — its stand-up and
 * every task: the default OpenCode instance, where the organization's key is set, on the
 * provider's default model for automated work.
 */
export const AUTOMATED_MODEL_SELECTION: ModelSelection = {
  instanceId: defaultInstanceIdForDriver(OPENCODE),
  model: automatedOpenCodeModel(AUTOMATED_PROVIDER),
};

/** The keys HQ hands an automated Mate, by the variable each provider reads. */
export type ProviderKeys = Extract<KeyLinkDown, { readonly type: "provider-keys" }>["keys"];

export class ZeropsAutomation extends Context.Service<
  ZeropsAutomation,
  {
    /** Whether HQ last said this Mate is automated; not until it says. */
    readonly automated: Effect.Effect<boolean>;
    /** Whether the organization's key is set on OpenCode for the provider an automated Mate uses. */
    readonly keySet: Effect.Effect<boolean>;
    /** Whether the Mate holds HQ's word on the flag, from this run or one before. */
    readonly known: Effect.Effect<boolean>;
    /** HQ's word on the Mate (its state). */
    readonly heard: (mate: Pick<LinkedMate, "automated">) => Effect.Effect<void>;
    /**
     * HQ's keys and the organization's model (its `provider-keys` frame): the keys set on an
     * automated Mate, ignored on another; the model kept for the runs that start next.
     */
    readonly keysHeard: (keys: ProviderKeys, model?: string) => Effect.Effect<void>;
    /**
     * Another organization has the Mate now: OpenCode's keys go, whoever set them, and so does what
     * the last one's HQ said, so HQ is asked again.
     */
    readonly forget: Effect.Effect<void>;
    /**
     * What a new task's run and the stand-up start on: the organization's model where it picked
     * one of the offered list, else the default (`AUTOMATED_MODEL_SELECTION`).
     */
    readonly modelSelection: Effect.Effect<ModelSelection>;
  }
>()("t3/zerops/ZeropsAutomation") {}

export const make = Effect.gen(function* () {
  const settings = yield* ServerSettingsService;
  const fileServices = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const flagPath = automatedMateFileOf(stateDir);
  const kept = yield* readAutomatedMateFile(stateDir);
  const automated = yield* Ref.make(kept?.automated === true);
  const known = yield* Ref.make(kept !== undefined);
  // The organization's model, as an offered slug; none: the default.
  const picked = yield* Ref.make<string | undefined>(
    automatedModelOffer(kept?.model) === undefined ? undefined : kept?.model,
  );
  const keeping = yield* Semaphore.make(1);
  /** Keeps HQ's word for the next start; a write that fails is told, and HQ says it again. */
  const keep = Effect.gen(function* () {
    const model = yield* Ref.get(picked);
    yield* writeFileStringAtomically({
      filePath: flagPath,
      contents: encodeAutomatedMateFile({
        automated: yield* Ref.get(automated),
        ...(model === undefined ? {} : { model }),
      }),
      replaceSymlink: true,
    }).pipe(Effect.provideContext(fileServices));
  }).pipe(
    keeping.withPermit,
    Effect.catch((error) =>
      Effect.logWarning("zerops automation: the Mate's flag could not be kept", {
        reason: error.reason._tag,
      }),
    ),
  );
  // The last keys HQ handed over: set once the Mate is known to be automated.
  const heldKeys = yield* Ref.make<ProviderKeys | undefined>(undefined);

  /** What the default OpenCode instance lacks to hold exactly `keys`. */
  const changesTo = (current: ServerSettings, keys: ProviderKeys) => {
    const instance = defaultOpenCodeInstance(current);
    return OPENCODE_KEY_PROVIDERS.flatMap((provider) => {
      const value = keys.findLast((key) => key.env === provider.variable)?.value.trim() ?? "";
      if (value === "")
        return openCodeKeyIsSet(instance, provider) ? [openCodeKeyChange(provider, null)] : [];
      return openCodeKeyValue(instance, provider) !== value || instance.enabled !== true
        ? [openCodeKeyChange(provider, value)]
        : [];
    });
  };

  /**
   * Settings kept from a file that does not parse hold no key HQ took back or replaced: the file
   * refuses the write, so they go instead.
   */
  const letGoOfOtherKeys = (keys: ProviderKeys) =>
    settings.getSettings.pipe(
      Effect.result,
      // Settings that can't be read may hold such a key too.
      Effect.flatMap((read) =>
        read._tag === "Success" && changesTo(read.success, keys).length === 0
          ? Effect.void
          : settings.forgetUnparsed,
      ),
      Effect.catchTags({
        ServerSettingsError: ({ operation }) =>
          Effect.logWarning("zerops automation: the key kept could not be let go", { operation }),
      }),
    );

  /** The default OpenCode instance holding exactly `keys`; nothing written when it already does. */
  const apply = (keys: ProviderKeys) =>
    settings
      .updateSettingsFrom((held) =>
        Effect.gen(function* () {
          const changes = changesTo(yield* held, keys);
          if (changes.length === 0) return [null, undefined] as const;
          const change = {
            ...Object.assign({}, ...changes),
            environment: changes.flatMap(({ environment }) => environment ?? []),
          };
          return [{ providerInstance: openCodeInstanceEdit(change) }, undefined] as const;
        }),
      )
      .pipe(
        // Only the step that failed: the error's cause holds the settings it wrote, the key in them.
        Effect.catchTags({
          ServerSettingsError: (error) =>
            Effect.logWarning("zerops automation: the organization's key could not be set", {
              operation: error.operation,
            }).pipe(Effect.andThen(letGoOfOtherKeys(keys))),
          ServerSettingsEditRefused: (error) =>
            Effect.logWarning("zerops automation: the organization's key could not be set", {
              reason: error.detail,
            }),
        }),
        Effect.asVoid,
      );

  /** The organization's model kept for the runs that start next: offered, else none (the default). */
  const modelHeard = (model: string | undefined) =>
    Effect.gen(function* () {
      const offered = automatedModelOffer(model) === undefined ? undefined : model?.trim();
      if (model !== undefined && offered === undefined)
        yield* Effect.logWarning(
          "zerops automation: the organization's model is not offered; the default runs",
          { model, runs: AUTOMATED_MODEL_SELECTION.model },
        );
      const was = yield* Ref.getAndSet(picked, offered);
      if (was !== offered) yield* keep;
    });

  const keysHeard: ZeropsAutomation["Service"]["keysHeard"] = (keys, model) =>
    modelHeard(model).pipe(
      Effect.andThen(Ref.set(heldKeys, keys)),
      Effect.andThen(Ref.get(automated)),
      Effect.flatMap((is) => (is ? apply(keys) : Effect.void)),
    );

  const heard: ZeropsAutomation["Service"]["heard"] = (mate) =>
    Effect.gen(function* () {
      const is = mate.automated === true;
      const was = yield* Ref.getAndSet(automated, is);
      const first = !(yield* Ref.getAndSet(known, true));
      if (is !== was || first) yield* keep;
      if (!is || was) return;
      const keys = yield* Ref.get(heldKeys);
      if (keys !== undefined) yield* apply(keys);
    });

  const forget = Effect.gen(function* () {
    yield* Ref.set(automated, false);
    yield* Ref.set(known, false);
    yield* Ref.set(picked, undefined);
    yield* Ref.set(heldKeys, undefined);
    yield* FileSystem.FileSystem.pipe(
      Effect.flatMap((fs) => fs.remove(flagPath, { force: true })),
      Effect.provideContext(fileServices),
      keeping.withPermit,
      Effect.catch((error) =>
        Effect.logWarning("zerops automation: the Mate's flag could not be forgotten", {
          reason: error.reason._tag,
        }),
      ),
    );
    // Before the key is taken: a file that does not parse refuses that write.
    yield* settings.forgetUnparsed.pipe(
      Effect.catchTags({
        ServerSettingsError: ({ operation }) =>
          Effect.logWarning("zerops automation: the settings kept could not be let go", {
            operation,
          }),
      }),
    );
    yield* apply([]);
  });

  const keySet = settings.getSettings.pipe(
    Effect.map((current) => openCodeKeyIsSet(defaultOpenCodeInstance(current), AUTOMATED_PROVIDER)),
    Effect.orElseSucceed(() => false),
  );

  const modelSelection = Effect.map(Ref.get(picked), (model): ModelSelection => ({
    instanceId: AUTOMATED_MODEL_SELECTION.instanceId,
    model: automatedModelOf(model),
  }));

  return ZeropsAutomation.of({
    automated: Ref.get(automated),
    known: Ref.get(known),
    keySet,
    heard,
    keysHeard,
    forget,
    modelSelection,
  });
});

export const layer = Layer.effect(ZeropsAutomation, make);
