/**
 * An application's public links, as the account holds them: the list read while a screen demands
 * it (supervised by the common retry and refusal policy), and the writes through their own
 * coordinator. HQ's answer to a write is the link as it stands, which the held list takes in its
 * place; a write HQ refused or whose answer was lost has the list read again, and the list says what
 * stands. Nothing here sends a write again: a publish sent twice makes two links.
 */
import type { HqArtifact, HqArtifactUpload } from "@t3tools/shared/hqArtifacts";
import * as Effect from "effect/Effect";
import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import { artifactRefusalWords } from "../../zerops/hq/refusals.ts";
import {
  appLinkRequestsScope,
  appLinksId,
  appLinksLink,
  appLinksScope,
  type AppLinksKey,
} from "../families/hqArtifacts.ts";
import { makeOperations, type OperationExecutor } from "../operations/coordinator.ts";
import { ARTIFACT_UNRESOLVED, type ArtifactWrite } from "../operations/hqArtifacts.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { commitOwn, makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

type ArtifactApi = Pick<
  HqApi,
  "artifacts" | "publishArtifact" | "updateArtifact" | "withdrawArtifact"
>;

/** HQ's no, or its not answering, as the write's fault: a link's own words where it has them. */
function artifactFault(cause: unknown) {
  if (!(cause instanceof HqError) || cause.kind === "uncertain")
    return { outcome: "uncertain-acceptance" as const, message: ARTIFACT_UNRESOLVED };
  // A 503 makes nothing anyone was told of (`mate-hq spec/artifacts.md`): pressing again is safe.
  if (cause.kind === "unavailable")
    return { outcome: "definitive-refusal" as const, message: cause.message };
  return {
    outcome: "definitive-refusal" as const,
    message: artifactRefusalWords(cause) ?? cause.message,
    code: cause.reason ?? cause.code,
  };
}

/** The held list with HQ's answer to a write in place: a new link first, a changed one where it stood. */
export function linksAnswered(
  held: ReadonlyArray<HqArtifact>,
  write: ArtifactWrite,
  answer: HqArtifact | null,
): ReadonlyArray<HqArtifact> {
  if (write.kind === "withdraw") return held.filter((link) => link.id !== write.artifactId);
  if (answer === null) return held;
  if (write.kind === "publish") return [answer, ...held.filter((link) => link.id !== answer.id)];
  return held.map((link) => (link.id === answer.id ? answer : link));
}

export function makeArtifacts(options: {
  readonly store: AccountStore;
  readonly api: ArtifactApi;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: AppLinksKey): SettingRead<"hqAppArtifacts"> => ({
    family: "hqAppArtifacts",
    id: appLinksId(key),
    scope: appLinksScope(key),
    link: appLinksLink(key),
    read: (signal) => api.artifacts(key.appId, signal),
  });

  const send = (appId: string, write: ArtifactWrite): Promise<HqArtifact | null> => {
    switch (write.kind) {
      case "publish":
        return api.publishArtifact(appId, write.upload);
      case "update":
        return api.updateArtifact(appId, write.artifactId, write.upload);
      case "extend":
        return api.updateArtifact(appId, write.artifactId, { files: [] });
      case "withdraw":
        return api.withdrawArtifact(appId, write.artifactId).then(() => null);
    }
  };

  const executor: OperationExecutor = {
    isCurrent: () => !closed,
    submit: (requestId, intent) => {
      if (intent.kind !== "artifact-write")
        return Effect.fail({
          outcome: "definitive-refusal" as const,
          message: "This action is unavailable.",
        });
      const { orgId, appId, write } = intent;
      return Effect.gen(function* () {
        const answer = yield* Effect.tryPromise({
          try: () => send(appId, write),
          catch: artifactFault,
        });
        if (closed)
          return yield* Effect.fail({
            outcome: "uncertain-acceptance" as const,
            message: "The account changed before the answer came.",
          });
        const listed = spec({ orgId, appId });
        const held = readsOfState(store.state()).fact("hqAppArtifacts", listed.id);
        if (held.kind === "known") reads.answered(listed, linksAnswered(held.value, write, answer));
        return {
          requestId,
          operationId: requestId,
          executor: "hq" as const,
          handles: [orgId],
          affected: [],
          acceptance: { kind: "accepted" as const, result: { link: answer } },
          outcome: { kind: "succeeded" as const, evidence: "This change was answered." },
        };
      });
    },
  };
  const operations = makeOperations({ store, makeId: options.makeId, executors: { hq: executor } });

  /** Sends one write and records it under what the link is of; the list is read again unless HQ answered. */
  const write = async (key: AppLinksKey, subject: string, change: ArtifactWrite) => {
    if (closed) return;
    const requestId = options.makeId();
    // This account's own records, which no read can fail: the others' stand beside this one.
    const records = store.state().facts.get(`hqArtifactRequests:${appLinksId(key)}`)?.content;
    commitOwn(store, "hqArtifactRequests", appLinkRequestsScope(key), appLinksId(key), {
      ...(records?.kind === "value" ? (records.value as Readonly<Record<string, string>>) : null),
      [subject]: requestId,
    });
    await Effect.runPromise(
      operations.submit(
        { kind: "artifact-write", orgId: key.orgId, appId: key.appId, subject, write: change },
        requestId,
      ),
    );
    const record = readsOfState(store.state()).operation(requestId);
    // Refused (a link gone, or turned off elsewhere) or lost: what HQ holds is read again.
    if (!closed && record?.receipt?.acceptance.kind !== "accepted") reads.readAfterWrite(spec(key));
  };

  return {
    /** Reads the application's links while a screen shows them. */
    demand: (key: AppLinksKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: AppLinksKey) => {
      if (!closed) reads.again(spec(key));
    },
    /** Publishes `upload` at a new link, recorded under `subject` (what the link is of). */
    publish: (key: AppLinksKey, subject: string, upload: HqArtifactUpload) =>
      write(key, subject, { kind: "publish", upload }),
    /** Puts `upload`'s files at the link in place of what it holds. */
    update: (key: AppLinksKey, subject: string, artifactId: string, upload: HqArtifactUpload) =>
      write(key, subject, { kind: "update", artifactId, upload }),
    /** Makes the link last 90 days from now. */
    extend: (key: AppLinksKey, subject: string, artifactId: string) =>
      write(key, subject, { kind: "extend", artifactId }),
    /** Turns the link off: it no longer opens. */
    withdraw: (key: AppLinksKey, subject: string, artifactId: string) =>
      write(key, subject, { kind: "withdraw", artifactId }),
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
