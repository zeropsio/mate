/**
 * The commit an app version's name spells, the one reading of it (HQ's
 * `versionNames.ts` names them now, as the old broker did before it).
 *
 * The name is the platform's evidence of what a service runs, and a service
 * keeps whatever name it was deployed under, so names written by HQ, the
 * broker before it, and zcp's commit deploy are read:
 *
 * - **now** — exactly two tokens, a label and the commit's short sha, exactly
 *   seven hex: a stage's `main 7e2d4c1`, production's `v0.1.0 7e2d4c1`.
 *   Branches and tags hold no space, so the label is always one token;
 * - **before 2026-09-30** — a stage's bare whole sha, and production's
 *   `{sha} {tag} {tagger}`, the whole sha first;
 * - **zcp commit deploy** — `zcp` followed by the commit's first 12 hex,
 *   without a branch or tag.
 *
 * A whole sha is 40 hex, or 64 in a SHA-256 repository.
 *
 * zcp names its own pushes the same way, `{branch} {short sha}`, and a push of a
 * working tree with uncommitted changes `{branch} {short sha}-dirty`: that one
 * was built from no commit, and reads as named by hand. Anything else was named
 * by hand (`zcli` with a name somebody typed, `release 20260930`) and names no
 * commit.
 *
 * A short sha never equals a full one, so a commit is compared with
 * {@link sameCommit}, and where a full sha is needed as a key it is found among
 * the commits already known ({@link resolveCommit}).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module versionName
 */
import { displayVersionName } from "./activity/pipelineReadout.ts";
import { mateProjectOfBranch } from "./mateIdentity.ts";

/** The fewest hex characters a sha is spelled with: what git and every row here show. */
export const SHORT_SHA_LENGTH = 7;

/** The seven characters a person reads a commit by. */
export function shortCommit(sha: string): string {
  return sha.slice(0, SHORT_SHA_LENGTH);
}

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const SHA = /^[0-9a-f]{7,64}$/u;
const SHORT_SHA = /^[0-9a-f]{7}$/u;
const COMMIT_DEPLOY_SHA = /^(?:[0-9a-f]{12}|[0-9a-f]{40})$/u;

/** Whether `sha` is a whole commit sha — 40 hex, or 64 in a SHA-256 repository — in any case. */
export function isWholeSha(sha: string): boolean {
  return FULL_SHA.test(sha.toLowerCase());
}

/** What an app version's name says, where one of ours named it. */
interface ParsedVersionName {
  /** The commit, lower case, as much of it as the version name spells. */
  readonly sha: string;
  /** The tag or branch the name carries; absent when the name carries neither. */
  readonly label?: string;
  /** Who tagged the release, which only an old production name says. */
  readonly taggedBy?: string;
}

export function parseVersionName(name: string | undefined): ParsedVersionName | undefined {
  const tokens = (name ?? "")
    .trim()
    .split(/\s+/u)
    .filter((token) => token.length > 0);
  const [first, second, ...rest] = tokens;
  if (first === undefined) return undefined;
  const firstSha = first.toLowerCase();
  if (second === undefined) return FULL_SHA.test(firstSha) ? { sha: firstSha } : undefined;
  const secondSha = second.toLowerCase();
  if (rest.length === 0 && SHORT_SHA.test(secondSha)) return { sha: secondSha, label: first };
  if (rest.length === 0 && first === "zcp" && COMMIT_DEPLOY_SHA.test(secondSha))
    return { sha: secondSha };
  if (!FULL_SHA.test(firstSha)) return undefined;
  return rest.length === 0
    ? { sha: firstSha, label: second }
    : { sha: firstSha, label: second, taggedBy: rest.join(" ") };
}

const DIRTY_SHORT_SHA = /^([0-9a-f]{7})-dirty$/u;

/**
 * zcp's push of a working tree with uncommitted changes, `{branch} {short
 * sha}-dirty`: its branch and the commit its tree started from. Built from no
 * commit, it is never one to compare ({@link parseVersionName} reads it as
 * named by hand); this reads it only to say it.
 */
export function parseDirtyVersionName(
  name: string | undefined,
): { readonly label: string; readonly sha: string } | undefined {
  const tokens = (name ?? "")
    .trim()
    .split(/\s+/u)
    .filter((token) => token.length > 0);
  const [label, dirty, ...rest] = tokens;
  if (label === undefined || dirty === undefined || rest.length > 0) return undefined;
  const sha = DIRTY_SHORT_SHA.exec(dirty.toLowerCase())?.[1];
  return sha === undefined ? undefined : { label, sha };
}

/**
 * Whether the commit a version's name spells (`named`, whole or short) is
 * `commit`, a whole sha (40 or 64 hex): equal, or a hex prefix of it at least
 * {@link SHORT_SHA_LENGTH} long. Only the named side may be short — a short
 * `commit` is a spelling nothing can check, and a dirty tree's `-dirty` token
 * is not hex, so neither is ever the commit. Nothing is never a commit.
 */
export function sameCommit(named: string | undefined, commit: string | undefined): boolean {
  if (named === undefined || commit === undefined) return false;
  const token = named.toLowerCase();
  const sha = commit.toLowerCase();
  if (token.length === 0 || sha.length === 0) return false;
  if (token === sha) return true;
  return SHA.test(token) && FULL_SHA.test(sha) && sha.startsWith(token);
}

/**
 * The full sha a name's commit is, among commits already known: itself when it
 * is whole, else the one known full sha it begins. Two known commits it begins
 * — or none — are no answer: a commit that cannot be told reads as unknown,
 * never as a wrong one.
 */
export function resolveCommit(
  token: string | undefined,
  known: Iterable<string | undefined>,
): string | undefined {
  if (token === undefined) return undefined;
  const sha = token.toLowerCase();
  if (FULL_SHA.test(sha)) return sha;
  let found: string | undefined;
  for (const candidate of known) {
    if (candidate === undefined) continue;
    const full = candidate.toLowerCase();
    if (!FULL_SHA.test(full) || !sameCommit(sha, full)) continue;
    if (found !== undefined && found !== full) return undefined;
    found = full;
  }
  return found;
}

/** A sha with its branch or tag — a Mate's own working branch never named. */
function labelled(label: string | undefined, sha: string): string {
  return label === undefined || mateProjectOfBranch(label) !== undefined ? sha : `${label} ${sha}`;
}

/**
 * A deploy's version as a person reads it, wherever a deploy names the version it shipped (its
 * card, its row in the chat, its result row): the name zcp, HQ's Core or main's broker wrote, read
 * through `parseVersionName`, as its branch or tag and short sha (`main 7e2d4c1`,
 * `v0.1.0 7e2d4c1`); a Mate's own working branch (`mate/mate-<project>`) as its sha alone; zcp's
 * push of uncommitted changes as its sha, said uncommitted. A name that spells no commit stays as
 * written; without a name, the platform's appVersion `id`.
 */
export function versionNameLabel(name: string | undefined, id?: string): string | undefined {
  if (name === undefined || name.trim().length === 0) return id;
  const dirty = parseDirtyVersionName(name);
  if (dirty !== undefined) return `${labelled(dirty.label, dirty.sha)} · uncommitted`;
  const parsed = parseVersionName(name);
  if (parsed === undefined) return displayVersionName(name);
  return labelled(parsed.label, parsed.sha.slice(0, SHORT_SHA_LENGTH));
}
