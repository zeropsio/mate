/**
 * The settings for automated Mates, as the account holds them: the organization's API keys, read
 * while a screen demands them (supervised by the common retry and refusal policy) and again after
 * each write of ours; the writes themselves, through their own coordinator; and an application's
 * intake answer, held while the screen that set it is open — a secret to paste is shown once, so
 * closing that screen forgets it, and nothing else ever holds it.
 */
import * as Effect from "effect/Effect";
import type { HqIntakeView } from "@t3tools/shared/hqIntake";
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  aiKeyRequestScope,
  aiKeysId,
  aiKeysLink,
  aiKeysScope,
  intakeId,
  intakeRevealScope,
  type AiKeysKey,
  type IntakeKey,
} from "../families/hqAutomation.ts";
import { navigationIntake } from "../operations/hqAutomation.ts";
import { sameValue } from "../projections/equal.ts";
import { makeOperations } from "../operations/coordinator.ts";
import {
  makeAutomationExecutor,
  type AutomationWrites,
} from "../operations/executors/hqAutomation.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { commitOwn, makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

type AutomationApi = AutomationWrites & Pick<HqApi, "aiKeys">;

export function makeAutomationSettings(options: {
  readonly store: AccountStore;
  readonly api: AutomationApi;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  // ── the organization's keys, read on demand ────────────────────────────────────────────────
  const reads = makeSettingsReads(store);
  const keysRead = (key: AiKeysKey): SettingRead<"hqAiKeys"> => ({
    family: "hqAiKeys",
    id: aiKeysId(key),
    scope: aiKeysScope(key),
    link: aiKeysLink(key),
    read: () => api.aiKeys(),
  });
  const demandKeys = (key: AiKeysKey): (() => void) =>
    closed ? () => {} : reads.demand(keysRead(key));
  const againKeys = (key: AiKeysKey) => {
    if (!closed) reads.again(keysRead(key));
  };

  /** The keys' read a write is made after: its revision's sequence, `null` before any. */
  const keysSequence = (key: AiKeysKey): number | null => {
    const revision = store.state().facts.get(`hqAiKeys:${aiKeysId(key)}`)?.revision;
    return revision?.kind === "mate-link" ? revision.sequence : null;
  };

  // ── an intake's answer, held while its screen is open ─────────────────────────────────────
  const views = new Map<string, number>();
  const reveals = new Map<
    string,
    { readonly key: IntakeKey; readonly requestId: string; readonly stop: () => void }
  >();
  const commit = <F extends "hqIntakeReveal" | "hqAiKeyRequest">(
    family: F,
    scope: ReturnType<typeof intakeRevealScope>,
    id: string,
    value: import("../model.ts").FamilyValues[F],
  ) => {
    if (!closed) commitOwn(store, family, scope, id, value);
  };
  const publish = (key: IntakeKey, requestId: string, view: HqIntakeView | null) => {
    const id = intakeId(key);
    if (view === null) {
      reveals.get(id)?.stop();
      reveals.delete(id);
    }
    commit("hqIntakeReveal", intakeRevealScope(key), id, { requestId, view });
  };
  // ── the writes ────────────────────────────────────────────────────────────────────────────
  const values = new Map<string, string>();
  const operations = makeOperations({
    store,
    makeId: options.makeId,
    executors: {
      hq: makeAutomationExecutor({
        api,
        current: () => !closed,
        takeValue: (requestId) => {
          const value = values.get(requestId);
          values.delete(requestId);
          return value;
        },
        revealed: (requestId, view) => {
          const key = store.state().operations.get(requestId)?.intent;
          if (key?.kind === "set-intake" && reveals.get(intakeId(key))?.requestId === requestId)
            publish(key, requestId, view);
        },
      }),
    },
  });
  const run = (intent: Parameters<typeof operations.submit>[0], requestId: string) =>
    Effect.runPromise(operations.submit(intent, requestId)).then(() => requestId);

  return {
    demandKeys,
    againKeys,
    /** Keeps the organization's key for a provider; its value goes to the executor alone. */
    setKey: async (
      key: AiKeysKey,
      provider: string,
      value: string,
      seen: string | null,
    ): Promise<string> => {
      const requestId = options.makeId();
      values.set(requestId, value);
      commit("hqAiKeyRequest", aiKeyRequestScope(key), aiKeysId(key), {
        requestId,
        after: keysSequence(key),
      });
      try {
        return await run({ kind: "set-ai-key", orgId: key.orgId, provider, seen }, requestId);
      } finally {
        values.delete(requestId);
        if (!closed) reads.readAfterWrite(keysRead(key));
      }
    },
    removeKey: async (key: AiKeysKey, provider: string, seen: string): Promise<string> => {
      const requestId = options.makeId();
      commit("hqAiKeyRequest", aiKeyRequestScope(key), aiKeysId(key), {
        requestId,
        after: keysSequence(key),
      });
      try {
        return await run({ kind: "remove-ai-key", orgId: key.orgId, provider, seen }, requestId);
      } finally {
        if (!closed) reads.readAfterWrite(keysRead(key));
      }
    },
    /** While a screen shows an application's intake: what HQ answered from it stays shown. */
    holdIntake: (key: IntakeKey): (() => void) => {
      const id = intakeId(key);
      views.set(id, (views.get(id) ?? 0) + 1);
      return () => {
        const count = (views.get(id) ?? 1) - 1;
        if (count > 0) {
          views.set(id, count);
          return;
        }
        views.delete(id);
        const held = reveals.get(id);
        if (held) publish(key, held.requestId, null);
      };
    },
    /** `takesPublic`: it takes a public repository's issues, which anyone can open. */
    setIntake: async (
      key: IntakeKey,
      repo: string,
      label: string,
      seen: string | null,
      takesPublic = false,
    ): Promise<string> => {
      const requestId = options.makeId();
      const id = intakeId(key);
      publish(key, requestId, null);
      if ((views.get(id) ?? 0) > 0) {
        const before = store.state().facts.get(`hqAppBoard:${key.appId}`)?.revision;
        // Until navigation has shown this intake, a board that moves says nothing of it: HQ may still be
        // asking GitHub before it saves.
        let shown = false;
        const stop = store.subscribe(() => {
          if (reveals.get(id)?.requestId !== requestId) return;
          const read = readsOfState(store.state());
          const board = read.fact("hqAppBoard", key.appId);
          if (board.kind !== "known" || sameValue(board.revision, before)) return;
          const intake = navigationIntake(read, key.orgId, key.appId);
          if (intake === undefined) return;
          if (intake?.repo.toLowerCase() === repo.toLowerCase() && intake.label === label)
            shown = true;
          else if (shown) publish(key, requestId, null);
        });
        reveals.set(id, { key, requestId, stop });
      }
      return run(
        { kind: "set-intake", ...key, repo, label, seen, ...(takesPublic ? { public: true } : {}) },
        requestId,
      );
    },
    stopIntake: async (key: IntakeKey, seen: string): Promise<string> => {
      const requestId = options.makeId();
      publish(key, requestId, null);
      return run({ kind: "stop-intake", ...key, seen }, requestId);
    },
    close: () => {
      if (closed) return;
      for (const { key, requestId } of reveals.values()) publish(key, requestId, null);
      closed = true;
      values.clear();
      views.clear();
      reads.close();
    },
  };
}
