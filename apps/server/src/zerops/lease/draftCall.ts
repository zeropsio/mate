/**
 * What a successful call of a conversation's agent says of the Draft its run works on: it took the
 * working copy of a branch, a copy it held already included, or it handed a Draft over. A copy only
 * held, or a path in a command, says nothing.
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ZeropsLease, type RunDraft, type SpiToolCall } from "@t3tools/contracts";
import { isDraftHandoverCall } from "@t3tools/shared/changeHandover";
import { changeOfZcpAnswer, repoOfUrl } from "@t3tools/shared/hqChanges";
import type { HqMateState } from "@t3tools/shared/mateLink";

/** The branch of a repository whose copy a call took, as zcp names the lease. */
const TakenCopy = Schema.Struct({
  repo: ZeropsLease.fields.repo,
  branch: ZeropsLease.fields.branch,
});
type TakenCopy = typeof TakenCopy.Type;

/** An acquire's answer: the copies it took, or the Draft of the Mate's it placed the work into. */
const decodeAcquired = Schema.decodeUnknownOption(
  Schema.Struct({
    leases: Schema.optionalKey(Schema.Array(TakenCopy)),
    placed: Schema.optionalKey(Schema.Struct({ into: Schema.optionalKey(Schema.Int) })),
  }),
);

export type DraftCall =
  | { readonly handed: RunDraft }
  | { readonly copies: ReadonlyArray<TakenCopy>; readonly into: number | undefined };

const argumentsOf = (call: SpiToolCall): Readonly<Record<string, unknown>> | undefined =>
  typeof call.arguments === "object" && call.arguments !== null && !Array.isArray(call.arguments)
    ? (call.arguments as Readonly<Record<string, unknown>>)
    : undefined;

const answerOf = (text: string): Readonly<Record<string, unknown>> | undefined => {
  try {
    const answer: unknown = JSON.parse(text);
    return typeof answer === "object" && answer !== null && !Array.isArray(answer)
      ? (answer as Readonly<Record<string, unknown>>)
      : undefined;
  } catch {
    return undefined;
  }
};

/** What the call says; `undefined` while it runs, where it failed, and of every other call. */
export const draftCallOf = (call: SpiToolCall): DraftCall | undefined => {
  const text = call.result?.failed === true ? undefined : call.result?.text;
  const answer = text === undefined ? undefined : answerOf(text);
  if (answer === undefined) return undefined;
  const input = argumentsOf(call);
  if (isDraftHandoverCall(call.name, input)) {
    const handed = changeOfZcpAnswer(answer);
    return handed === null ? undefined : { handed };
  }
  if (call.name !== "zerops_lease" || input?.action !== "acquire") return undefined;
  const acquired = Option.getOrUndefined(decodeAcquired(answer));
  const copies = acquired?.leases ?? [];
  const into = acquired?.placed?.into;
  return copies.length === 0 && into === undefined ? undefined : { copies, into };
};

/**
 * The Mate's open Drafts the call names, each once, as HQ's state lists them: by the repository and
 * branch of a copy it took, or by the number it was placed into. None while HQ is silent, and none
 * for a branch no open Draft is on yet.
 */
export const draftsOfCall = (
  call: Exclude<DraftCall, { readonly handed: RunDraft }>,
  state: Pick<HqMateState, "appId" | "changes"> | null,
): ReadonlyArray<RunDraft> => {
  const appId = state?.appId;
  if (state === null || appId == null) return [];
  const taken = call.copies.flatMap(({ repo, branch }) => {
    const named = repo === undefined ? null : repoOfUrl(repo);
    return named?.appId === appId && branch ? [{ repo: named.repo, branch }] : [];
  });
  return state.changes.flatMap((change) =>
    change.state === "open" &&
    (change.number === call.into ||
      taken.some(
        ({ repo, branch }) =>
          change.branch === branch && change.repos.some((entry) => entry.repo === repo),
      ))
      ? [{ appId, number: change.number }]
      : [],
  );
};
