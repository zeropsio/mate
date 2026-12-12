/**
 * `home`: a repository's home at the commit `rev` names now (`@t3tools/shared/hqGitBrowse/home`).
 * It moves with its ref: read again on an explicit ask or a new visit, never on a timer.
 *
 * @module zerops/gitBrowse/home
 */
import type { HqRepoStorage } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { GitHome, GitHomeQuery } from "@t3tools/shared/hqGitBrowse/home";

export const homeRead = { query: GitHomeQuery, value: GitHome, moving: true } as const;

/**
 * Storage and compressed archives use binary units, as HQ's whole-GiB cap does: a whole value
 * reads "6 GiB", others up to two decimals; exact source bytes stay in the hint.
 */
export function formatStorageBytes(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  const scaled = (unit: number) => Number((bytes / 1024 ** unit).toFixed(2));
  let unit = bytes < 1024 ? 0 : Math.min(Math.floor(Math.log2(bytes) / 10), units.length - 1);
  if (unit < units.length - 1 && scaled(unit) >= 1024) unit++;
  return unit === 0 ? `${bytes} B` : `${scaled(unit)} ${units[unit]}`;
}

/** What Zerops bills for a repository's bucket, as HQ's storage read answers it. */
type Billed = Pick<HqRepoStorage, "billedGiB" | "priceUsdPer30Days">;

/**
 * A repository's storage as it stands: its home's figure, with what Zerops bills for it once HQ's
 * storage read answered (`null` before: the home does not carry it).
 */
export type RepositoryStorageFacts =
  | (NonNullable<GitHome["about"]["storage"]> & {
      readonly billedGiB: number | null;
      readonly priceUsdPer30Days: number | null;
    })
  | undefined;

/**
 * The figure as it stands: the repository's storage read (or a set's answer) once it is known,
 * else what its home said; whether it is large stays the home's.
 */
export function currentStorage(
  home: GitHome["about"]["storage"],
  read: (Pick<HqRepoStorage, "usedBytes" | "limitBytes"> & Billed) | null,
): RepositoryStorageFacts {
  if (read === null)
    return home === undefined ? undefined : { ...home, billedGiB: null, priceUsdPer30Days: null };
  return {
    usedBytes: read.usedBytes,
    limitBytes: read.limitBytes,
    large: home?.large ?? null,
    routeBodyLimitBytes: home?.routeBodyLimitBytes ?? null,
    billedGiB: read.billedGiB,
    priceUsdPer30Days: read.priceUsdPer30Days,
  };
}

/**
 * A repository's storage as its list row carries it: HQ sends the usage, the cap and the bill
 * together, and the cap's bytes are `capGiB × 2³⁰` (mate-hq `spec/protocol.md`, the storage
 * answer's `limitBytes`). A row without them has no figure; the list never says whether it is large.
 */
export function listedStorage(
  entry: Pick<RepoListEntry, "usedBytes" | "capGiB" | "billedGiB" | "priceUsdPer30Days">,
): RepositoryStorageFacts {
  if (entry.usedBytes === undefined || entry.capGiB === undefined) return undefined;
  return {
    usedBytes: entry.usedBytes,
    limitBytes: entry.capGiB * 2 ** 30,
    large: null,
    routeBodyLimitBytes: null,
    billedGiB: entry.billedGiB ?? null,
    priceUsdPer30Days: entry.priceUsdPer30Days ?? null,
  };
}

/** What HQ does at a repository's limit: a push that would pass it is refused whole, reads go on. */
export const STORAGE_LIMIT_RULE = "At the limit a push is refused; reading still works.";

/** Near the limit from this share of it on: the person still has room to act before a push fails. */
const NEAR_LIMIT = 0.9;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** The quota starts at 1 GiB, so an empty repository pays that. */
const SMALLEST_GIB = 1;

/** The billed quota and its price. */
function billedSaid(gib: number, priceUsd: number) {
  const price = `${usd.format(priceUsd)} per 30 days`;
  return {
    gib,
    price,
    line: `Zerops bills ${gib} GiB of object storage for it${gib === SMALLEST_GIB ? ", the smallest size" : ""}: ${price}, on the organization’s account.`,
  };
}

/**
 * A repository's storage verdict: used of its limit, how full it is (`null` while HQ has not
 * counted it), what Zerops bills for it and that price per 30 days, and what the limit does once
 * it is near. HQ alone decides whether a repository is large and what its quota costs; rounded
 * labels never make either decision. Zerops bills the bucket on the organization's account,
 * outside any project, so no project's Spend counts it.
 */
export function repositoryStorage(storage: RepositoryStorageFacts) {
  const used = storage?.usedBytes ?? null;
  const fill =
    storage === undefined || used === null
      ? null
      : used >= storage.limitBytes
        ? ("full" as const)
        : used >= storage.limitBytes * NEAR_LIMIT
          ? ("near" as const)
          : ("room" as const);
  const of =
    storage === undefined || used === null
      ? null
      : `${formatStorageBytes(used)} of ${formatStorageBytes(storage.limitBytes)}`;
  return {
    line: of === null ? "Git storage is not available yet." : `Git storage: ${of}`,
    fill,
    /** Its size where a list names it; `null` while HQ has not counted it. */
    size: used === null ? null : formatStorageBytes(used),
    /** What a list row says once it is near its limit or at it, before a push fails. */
    attention:
      fill === "near"
        ? `Storage almost full: ${of}`
        : fill === "full"
          ? `Storage full: ${of}`
          : null,
    large: storage?.large === true,
    hint:
      "Git storage includes history. This repository’s limit, set for your organization." +
      (storage === undefined || used === null
        ? ""
        : ` ${used.toLocaleString("en-US")} bytes of ${storage.limitBytes.toLocaleString("en-US")} bytes.`),
    billed:
      storage?.billedGiB == null || storage.priceUsdPer30Days == null
        ? null
        : billedSaid(storage.billedGiB, storage.priceUsdPer30Days),
    consequence: fill === "near" || fill === "full" ? STORAGE_LIMIT_RULE : null,
  };
}
