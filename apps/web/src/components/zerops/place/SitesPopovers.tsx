/**
 * A Mate's main preview as a pop draws it (`MateMainPreview`), read when opened: the Mate's menu
 * holds it as its second level.
 */
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { Suspense } from "react";
import { appLazy } from "~/lib/appChunks";

import { Loading } from "../../ui/loading";

/** The open popover's code (`SitesOpen.tsx`) loads the first time one opens. */
const MateSitesOpen = appLazy(() =>
  import("./SitesOpen").then((module) => ({ default: module.MateSitesOpen })),
);

/**
 * One Mate's main preview as its pop draws it, its code loaded the first time one shows: `menu`
 * where the Mate's menu names the Mate around it.
 */
export function MateMainPreviewPop({
  groupId,
  mateProjectId,
  form = "pop",
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly form?: "pop" | "menu";
}) {
  return (
    <Suspense
      fallback={
        <Loading
          className="flex h-6 items-center"
          label={MAIN_PREVIEW_WORDS.section}
          quiet
          shape="line"
        />
      }
    >
      <MateSitesOpen form={form} groupId={groupId} mateProjectId={mateProjectId} />
    </Suspense>
  );
}
