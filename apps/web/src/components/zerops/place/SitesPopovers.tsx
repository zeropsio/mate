/**
 * A Mate's main preview as a pop draws it (`MateMainPreview`), read when opened: the Mate's menu
 * holds it as its second level.
 */
import { Suspense } from "react";
import { appLazy } from "~/lib/appChunks";

import { Loading } from "../../ui/loading";

/** The open popover's code (`SitesOpen.tsx`) loads the first time one opens. */
const MateSitesOpen = appLazy(() =>
  import("./SitesOpen").then((module) => ({ default: module.MateSitesOpen })),
);

/** One Mate's main preview as its pop draws it, its code loaded the first time one shows. */
export function MateMainPreviewPop({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return (
    <Suspense
      fallback={<Loading className="flex h-6 items-center" label="Reading" quiet shape="line" />}
    >
      <MateSitesOpen groupId={groupId} mateProjectId={mateProjectId} />
    </Suspense>
  );
}
