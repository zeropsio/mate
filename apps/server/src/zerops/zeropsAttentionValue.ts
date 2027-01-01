/**
 * A Mate's attention (`@t3tools/contracts` `MateAttention`) from its chats: pure, the caller holds
 * the chats and the value it last published.
 *
 * @module zeropsAttentionValue
 */
import {
  MATE_ATTENTION_IDS_MAX,
  type MateAttention,
  type MateAttentionProposal,
  type MateAttentionQuestion,
  type MateAttentionQuestionKind,
  type MateAttentionRefusedKey,
  type MateAttentionRelease,
  type MateAttentionRepo,
  type MateAttentionResult,
  type MateAttentionSchedule,
  type MateAttentionSend,
  type MateAttentionSource,
  type OrchestrationThreadShell,
} from "@t3tools/contracts";
import { rowKind } from "@t3tools/shared/conversationKind";
import { linkFrameBytes, MATE_LINK_FRAME_MAX } from "@t3tools/shared/mateLink";
import { resolvePrimaryConversation } from "@t3tools/shared/primaryConversation";
import type { EngineChat } from "./engineOverview.ts";

/** The person's chats: neither archived nor a crewmate's, which speaks through the crew. */
const isPersonsChat = (thread: OrchestrationThreadShell) =>
  thread.archivedAt === null && thread.crew === undefined;

const QUESTION_KINDS: ReadonlySet<string> = new Set<MateAttentionQuestionKind>([
  "approval",
  "input",
  "planReady",
  "failed",
]);

const isQuestionKind = (kind: string): kind is MateAttentionQuestionKind =>
  QUESTION_KINDS.has(kind);

type AttentionBody = Omit<MateAttention, "source">;

/**
 * `body` within one frame of the link (`MATE_LINK_FRAME_MAX`), whatever its revision: the oldest
 * entry of the longest list goes first, and the value is marked cut. Both paths — the link and a
 * client's stream — carry this same value.
 */
function fitted(source: Omit<MateAttentionSource, "revision">, body: AttentionBody): AttentionBody {
  const bytes = (candidate: AttentionBody) =>
    linkFrameBytes(
      JSON.stringify({
        type: "attention",
        attention: { source: { ...source, revision: Number.MAX_SAFE_INTEGER }, ...candidate },
      }),
    );
  let candidate = body;
  while (bytes(candidate) > MATE_LINK_FRAME_MAX) {
    const longest = LISTS.toSorted(
      (left, right) => (candidate[right]?.length ?? 0) - (candidate[left]?.length ?? 0),
    )[0]!;
    const list = candidate[longest] ?? [];
    if (list.length === 0) break;
    candidate = { ...candidate, [longest]: list.slice(0, -1), truncated: true };
  }
  return candidate;
}

/** The lists the value may be cut in; of equally long ones, the first gives way. */
const LISTS = [
  "results",
  "questions",
  "sends",
  "repos",
  "schedules",
  "releases",
  "proposals",
  "refusedKeys",
] as const;

const newest = <A extends { readonly since: string }>(asked: ReadonlyArray<A>) =>
  asked
    .toSorted((left, right) => Date.parse(right.since) - Date.parse(left.since))
    .slice(0, MATE_ATTENTION_IDS_MAX);

/**
 * The attention of `threads` from the source `source` names; `previous`, the value last published,
 * gives its revision: kept where nothing else changed, raised where anything did. `threads` come in
 * the order the Mate learned of them, so the last of the person's is its newest chat whatever time
 * its creation is stamped with, and a new chat always raises the revision.
 */
export function mateAttentionOf(
  threads: Iterable<EngineChat>,
  previous: MateAttention | undefined,
  source: Omit<MateAttentionSource, "revision">,
): MateAttention {
  const chats = [...threads].filter(({ shell }) => isPersonsChat(shell));
  let working = 0;
  const questions: Array<MateAttentionQuestion & { readonly at: number }> = [];
  const results: Array<MateAttentionResult> = [];
  const sends: Array<MateAttentionSend> = [];
  const repos: Array<MateAttentionRepo> = [];
  const schedules: Array<MateAttentionSchedule> = [];
  const releases: Array<MateAttentionRelease> = [];
  const proposals: Array<MateAttentionProposal> = [];
  const refused = new Map<string, MateAttentionRefusedKey>();
  for (const chat of chats) {
    const { shell: thread, state, ask, sends: cards = [], repos: asked = [] } = chat;
    for (const card of cards) sends.push({ ...card, threadId: thread.id });
    for (const each of asked) repos.push({ ...each, threadId: thread.id });
    for (const { key, ...proposal } of chat.schedules ?? [])
      schedules.push({ id: key, threadId: thread.id, ...proposal });
    for (const card of chat.proposals ?? []) proposals.push({ ...card, threadId: thread.id });
    if (chat.release !== undefined) releases.push({ ...chat.release, threadId: thread.id });
    const { refusedKey } = chat;
    if (
      refusedKey !== undefined &&
      (refused.get(refusedKey.provider)?.since ?? "") < refusedKey.since
    )
      refused.set(refusedKey.provider, refusedKey);
    const stands = chat.stands;
    const word = stands?.says.word;
    const kind =
      stands === undefined
        ? rowKind(state)
        : word === "approval"
          ? "approval"
          : word === "question" || word === "ask"
            ? state.kind === "waiting" && state.on === "plan"
              ? "planReady"
              : "input"
            : stands.turn === "person" && word !== "new" && chat.personal !== true
              ? "failed"
              : stands.runsOn?.now
                ? "working"
                : "idle";
    if (kind === "working") working += 1;
    else if (stands?.runsOn?.now) working += 1;
    if (isQuestionKind(kind)) {
      questions.push({
        threadId: thread.id,
        kind,
        turnId: chat.askTurn ?? thread.latestTurn?.turnId ?? null,
        ...(ask === undefined ? {} : { id: ask }),
        at: Date.parse(thread.updatedAt),
      });
    }
    const finished = chat.finished === undefined ? thread.latestTurn : chat.finished;
    if ((state.kind === "idle" || state.kind === "failed") && finished?.completedAt != null) {
      results.push({
        threadId: thread.id,
        turnId: finished.turnId,
        completedAt: finished.completedAt,
      });
    }
  }
  const body = fitted(source, {
    mainThreadId: resolvePrimaryConversation(chats.map(({ shell }) => shell)).primary?.id ?? null,
    lastThreadId: chats.at(-1)?.shell.id ?? null,
    working,
    waiting: questions.length,
    results: results
      .toSorted((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt))
      .slice(0, MATE_ATTENTION_IDS_MAX),
    questions: questions
      .toSorted((left, right) => right.at - left.at)
      .slice(0, MATE_ATTENTION_IDS_MAX)
      .map(({ at: _at, ...question }) => question),
    ...(sends.length === 0 ? {} : { sends: newest(sends) }),
    ...(repos.length === 0 ? {} : { repos: newest(repos) }),
    ...(schedules.length === 0 ? {} : { schedules: newest(schedules) }),
    ...(releases.length === 0 ? {} : { releases: newest(releases) }),
    // A chat whose cards were not read is no chat without any: HQ keeps none for this list then.
    ...(proposals.length === 0 && chats.some((chat) => chat.proposals === undefined)
      ? {}
      : { proposals: newest(proposals) }),
    ...(refused.size === 0 ? {} : { refusedKeys: [...refused.values()] }),
    truncated: [results, questions, sends, repos, schedules, releases, proposals].some(
      (list) => list.length > MATE_ATTENTION_IDS_MAX,
    ),
  });
  if (previous === undefined) return { source: { ...source, revision: 0 }, ...body };
  const { source: held, ...heldBody } = previous;
  if (JSON.stringify(heldBody) === JSON.stringify(body)) return previous;
  return { source: { ...source, revision: held.revision + 1 }, ...body };
}
