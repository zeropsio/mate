import { Text } from "~/components/ui/text";

import type { GitRepoAt } from "../gitBrowser/GitBrowserLink";
import { GitPicture } from "../gitBrowser/GitPicture";

/** A picture file a change holds, drawn from its bytes at the change's version where it opens. */
export function ChangeFilePicture({
  at,
  path,
}: {
  readonly at: GitRepoAt & { readonly sha: string };
  readonly path: string;
}) {
  return (
    <GitPicture
      alt={path}
      appId={at.appId}
      away={(why) => (
        <Text render={<p />} variant="meta">
          {why === "reading" ? "Reading the picture…" : "A picture this page can't show."}
        </Text>
      )}
      className="max-h-80 max-w-full"
      path={path}
      repo={at.repo}
      sha={at.sha}
    />
  );
}
