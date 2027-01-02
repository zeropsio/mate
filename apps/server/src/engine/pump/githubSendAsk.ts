/**
 * One change the agent asks the person to send to GitHub once, read off zcp's answer to
 * `zerops_mirror action=send`: the code repository, the change and the commit it stands at there,
 * the branch, the pull request's title and description, the GitHub repository zcp suggests and one
 * line of why. zcp writes nothing and answers at once; the engine opens the ask on that call, and
 * the person's client has HQ push it from the card. No token crosses this answer.
 *
 * @module engine/pump/githubSendAsk
 */
import type { ItemBody, RequestAsk } from "@t3tools/contracts";
import { GITHUB_SEND_BODY_MAX, GITHUB_SEND_TITLE_MAX } from "@t3tools/shared/hqGithub";

import { isRecord, zcpAnswerOfCall } from "./vaultAsk.ts";

/** zcp's tool that asks (`action=send`) and takes a send back (`action=withdraw` with `change`). */
const SEND_TOOL = "zerops_mirror";

/** A name HQ keeps a repository under (as a mirror ask's). */
const REPO_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
/** A full commit id, as HQ names a change's head. */
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
/** `owner/name` on GitHub. */
const GITHUB_REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/u;
/** The longest branch name carried; HQ judges the rest (`bad_branch`). */
const BRANCH_MAX = 255;
/** The longest why a person is shown (as a vault ask's). */
const REASON_MAX = 280;

const changeOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

/** The ask a closed call made of the person; `null` for every other call, or a malformed answer. */
export function githubSendAskOfCall(
  body: ItemBody,
): Extract<RequestAsk, { kind: "github-send" }> | null {
  const requested = zcpAnswerOfCall(body, SEND_TOOL)?.requested;
  const send = isRecord(requested) ? requested.send : undefined;
  if (!isRecord(send)) return null;
  const { repo, head, branch, title, body: description, repository, why } = send;
  const change = changeOf(send.change);
  if (
    typeof repo !== "string" ||
    !REPO_NAME.test(repo) ||
    change === null ||
    typeof head !== "string" ||
    !COMMIT.test(head) ||
    typeof branch !== "string" ||
    branch.trim() === "" ||
    branch.length > BRANCH_MAX ||
    typeof title !== "string" ||
    title.trim() === ""
  )
    return null;
  const reason = typeof why === "string" ? why.trim().slice(0, REASON_MAX) : "";
  return {
    kind: "github-send",
    repo,
    change,
    head,
    branch: branch.trim(),
    title: title.trim().slice(0, GITHUB_SEND_TITLE_MAX),
    body: typeof description === "string" ? description.slice(0, GITHUB_SEND_BODY_MAX) : "",
    repository:
      typeof repository === "string" && GITHUB_REPOSITORY.test(repository) ? repository : null,
    reason: reason === "" ? null : reason,
  };
}

/**
 * A send the agent took back (`action=withdraw` with `change`), read off zcp's answer: the code
 * repository and change whose ask needs the person no more. `null` for every other call.
 */
export function githubSendWithdrawnOfCall(
  body: ItemBody,
): { readonly repo: string; readonly change: number } | null {
  const withdrawn = zcpAnswerOfCall(body, SEND_TOOL)?.withdrawn;
  const send = isRecord(withdrawn) ? withdrawn.send : undefined;
  if (!isRecord(send)) return null;
  const change = changeOf(send.change);
  return typeof send.repo === "string" && REPO_NAME.test(send.repo) && change !== null
    ? { repo: send.repo, change }
    : null;
}
