/**
 * A picture HQ keeps — a change description's, a task brief's — read from its account projection
 * as the person; a surface owns only its detail demand.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  hqPicture,
  pictureOwner,
  type AccountStore,
  type HqPictureKey,
} from "@t3tools/client-runtime/data";
import { parseAttachmentUrl } from "@t3tools/shared/hqChanges";
import type { HqPictureLink } from "@t3tools/shared/taskPictures";
import { Atom } from "effect/reactivity";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";

import { configuredHq } from "./accountHq";
import { useAccountDataOptional } from "./ZeropsAccountData";

export type ChangePictureState =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly src: string }
  | { readonly kind: "failed"; readonly reason: string };

/** The projection and demand port a surface uses; fixtures supply the same store contract. */
export interface HqPictureSource {
  /** The official HQ that keeps the pictures: a description's hostless links are its. */
  readonly address: string;
  readonly data: AccountStore["data"];
  /** A description's picture by its link to the official HQ; `null` for any other link. */
  readonly key: (url: string) => HqPictureKey | null;
  /** A picture a brief names (`briefPictures`). */
  readonly keyOf: (link: HqPictureLink) => HqPictureKey;
  readonly demand: (ownerId: string) => () => void;
}

const READING = Atom.make({ kind: "reading" } as const);
const INVALID = Atom.make({
  kind: "failed",
  reason: "That picture is not a change's picture at this HQ.",
} as const);

export function useHqPictureSource(): HqPictureSource | undefined {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const { address } = configuredHq();
  return useMemo(
    () =>
      account === null || orgId === null
        ? undefined
        : {
            address,
            data: account.data,
            key: (url: string) => {
              const link = parseAttachmentUrl(url, address);
              return link === null ? null : { orgId, link };
            },
            keyOf: (link: HqPictureLink) => ({ orgId, link }),
            demand: (ownerId: string) => account.demandDetail({ family: "hqPicture", ownerId }),
          },
    [account, address, orgId],
  );
}

/** A description's picture by its link (`HqPictureSource.key`). */
export function useProjectedHqPicture(
  source: HqPictureSource | undefined,
  url: string,
  visible = true,
): ChangePictureState {
  return useProjectedPicture(source, source?.key(url) ?? null, visible);
}

/** A picture a task's brief names. */
export function useProjectedTaskPicture(
  source: HqPictureSource | undefined,
  link: HqPictureLink,
  visible = true,
): ChangePictureState {
  return useProjectedPicture(source, source?.keyOf(link) ?? null, visible);
}

function useProjectedPicture(
  source: HqPictureSource | undefined,
  key: HqPictureKey | null,
  visible: boolean,
): ChangePictureState {
  const ownerId = key === null ? null : pictureOwner(key.link);
  const read = useAtomValue(
    source === undefined ? READING : key === null ? INVALID : source.data.project(hqPicture, key),
  );
  useEffect(() => {
    if (!visible || source === undefined || ownerId === null) return;
    return source.demand(ownerId);
  }, [ownerId, source, visible]);
  const blob = read.kind === "read" ? read.blob : null;
  const [objectUrl, setObjectUrl] = useState<{ readonly blob: Blob; readonly src: string } | null>(
    null,
  );
  // Allocate only for a committed view; abandoned React renders own no browser resource.
  useLayoutEffect(() => {
    if (blob === null) {
      setObjectUrl(null);
      return;
    }
    const src = URL.createObjectURL(blob);
    setObjectUrl({ blob, src });
    return () => URL.revokeObjectURL(src);
  }, [blob]);
  const src = objectUrl !== null && objectUrl.blob === blob ? objectUrl.src : null;
  return read.kind === "read" && src !== null
    ? { kind: "read", src }
    : read.kind === "failed"
      ? read
      : { kind: "reading" };
}

/**
 * Where one of a description's pictures is read from. A change's picture at the organization's
 * official HQ (`parseAttachmentUrl`) is read as the person and shown from its bytes: HQ answers
 * nobody without a session, and a page's own `<img>` carries none. A picture anywhere else — HQ's
 * other addresses among them — stays a plain link, never read with the person's session; one
 * inline or scripted is nothing.
 */
type DescriptionPicture =
  | { readonly kind: "hq"; readonly url: string }
  | { readonly kind: "elsewhere"; readonly url: string }
  | { readonly kind: "none" };

export function descriptionPicture(src: string, hqAddress: string | undefined): DescriptionPicture {
  let url: URL;
  try {
    // Written without its host, it is read against the HQ — and with no HQ known it is no
    // address at all.
    url = new URL(src, addressOrigin(hqAddress) ?? undefined);
  } catch {
    return { kind: "none" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { kind: "none" };
  return hqAddress !== undefined && parseAttachmentUrl(url.href, hqAddress) !== null
    ? { kind: "hq", url: url.href }
    : { kind: "elsewhere", url: url.href };
}

/** An address's origin; `null` for none, or for what is no address. */
export function addressOrigin(address: string | undefined): string | null {
  if (address === undefined) return null;
  try {
    return new URL(address).origin;
  } catch {
    return null;
  }
}
