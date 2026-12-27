import type { ZeropsAppVersion } from "./api/service.ts";
import type { ServiceValue } from "./projectServices.ts";

declare const read: unique symbol;
type Evidence<K extends string> = { readonly kind: K; readonly [read]: K };
export type ActiveServiceVersion = (
  | Evidence<"without-code">
  | Evidence<"unstated">
  | Evidence<"deployed">
) & {
  readonly version: ZeropsAppVersion;
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly source: string | undefined;
};
export type ServiceVersion = Evidence<"unread"> | Evidence<"empty"> | ActiveServiceVersion;

const said = (value: string | null | undefined) => value?.trim() || undefined;

/**
 * A push can name only the active version's ID. Even a runtime started without code has one.
 * The variables name the last build started, which can differ from the active version.
 */
export function serviceVersionOf(
  service: Pick<ServiceValue, "activeAppVersion" | "userData">,
): ServiceVersion {
  const version = service.activeAppVersion;
  if (version === undefined) return { kind: "unread" } as ServiceVersion;
  if (version === null) return { kind: "empty" } as ServiceVersion;
  const id = said(version.id);
  const source = said(version.source);
  const variable = (key: string) =>
    said(service.userData?.find((entry) => entry.key === key)?.content);
  const name =
    said(version.name) ??
    (id !== undefined && variable("appVersionId") === id ? variable("appVersionName") : undefined);
  const kind =
    source === "NONE"
      ? "without-code"
      : source === undefined && name === undefined
        ? "unstated"
        : "deployed";
  return { kind, version, id, name, source } as ActiveServiceVersion;
}

/**
 * What a service runs: its active version's id and source (`NONE` on a runtime nothing was
 * ever deployed to), each `null` when it has no active version — the source also where its row
 * leaves it unstated — and that version's name, `null` where nothing names it.
 */
export interface ZeropsServiceDeployedVersion {
  readonly activeId: string | null;
  readonly source: string | null;
  readonly name: string | null;
}

export type VersionSource =
  | { readonly kind: "known"; readonly source: string | null }
  /** Not read yet. */
  | { readonly kind: "awaited" }
  /** The read by id found none: the platform does not have it. */
  | { readonly kind: "not-listed" }
  /** The read by id stopped on an answer its family cannot read: it alone, said so. */
  | { readonly kind: "unreadable" }
  /** The account's link to Zerops was refused: nothing will state it. */
  | { readonly kind: "refused" };

/** What the read by id of an app version states of it. */
export interface VersionValue {
  /** `GIT`, `CLI`, or `NONE` on a runtime nothing was ever deployed to; `null` where unstated. */
  readonly source: string | null;
}
