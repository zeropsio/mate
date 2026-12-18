/**
 * The Mate's link stage and opening view (`MateLinkStage.tsx`), their code loaded where a page draws
 * them, not with every page: a stand-in holds their place for the moment it takes.
 */
import { Suspense, type ComponentProps, type ReactNode } from "react";

import { appLazy } from "~/lib/appChunks";
import type {
  MateLinkStage as EagerMateLinkStage,
  MateOpeningView as EagerMateOpeningView,
} from "./MateLinkStage";

const stage = () => import("./MateLinkStage");
const LazyMateLinkStage = appLazy(() =>
  stage().then((module) => ({ default: module.MateLinkStage })),
);
const LazyMateOpeningView = appLazy(() =>
  stage().then((module) => ({ default: module.MateOpeningView })),
);

export function LazyLinkStage(props: ComponentProps<typeof EagerMateLinkStage>) {
  return (
    <Suspense fallback={null}>
      <LazyMateLinkStage {...props} />
    </Suspense>
  );
}

export function LazyOpeningView({
  standIn,
  ...props
}: ComponentProps<typeof EagerMateOpeningView> & {
  /** What holds the view's place while its code loads. */
  readonly standIn: ReactNode;
}) {
  return (
    <Suspense fallback={standIn}>
      <LazyMateOpeningView {...props} />
    </Suspense>
  );
}
