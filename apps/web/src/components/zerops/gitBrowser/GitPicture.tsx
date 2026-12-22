import type { ReactNode } from "react";

import { useGitRaw } from "~/zerops/useGitRaw";

/** What the bytes came to where they are no picture to draw: none yet, or no image. */
export type GitPictureAway = "reading" | "not-an-image" | "failed";

/**
 * A picture a repository holds at a commit, drawn from its bytes (`useGitRaw`) once they are read;
 * until then, or where they are no image, what its holder draws in its place (`away`).
 */
export function GitPicture({
  appId,
  repo,
  sha,
  path,
  alt,
  wanted = true,
  className,
  away,
}: {
  readonly appId: string;
  readonly repo: string;
  readonly sha: string;
  readonly path: string;
  readonly alt: string;
  /** Read its bytes; not while its holder has no picture to show. */
  readonly wanted?: boolean;
  readonly className?: string | undefined;
  readonly away: (why: GitPictureAway) => ReactNode;
}) {
  const raw = useGitRaw({ appId, repo, sha, path }, wanted);
  if (raw.url !== null && raw.type?.startsWith("image/") === true)
    return <img alt={alt} className={className} src={raw.url} />;
  const { state } = raw.view;
  if (state === "unread") return away("reading");
  if (state !== "known") return away("failed");
  return away(raw.type === null || raw.type.startsWith("image/") ? "reading" : "not-an-image");
}
