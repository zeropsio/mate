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

type StageProps =
  | { readonly view: "link"; readonly of: ComponentProps<typeof EagerMateLinkStage> }
  | { readonly view: "opening"; readonly of: ComponentProps<typeof EagerMateOpeningView> };

/**
 * Both views behind one load. A load of its own each, the opening view that follows the link stage
 * waited on code already here, and React holds what stands in for a wait 300 ms: the page a Mate
 * was arriving on went blank, its app bar with it, before its conversation came.
 */
const loadStage = () =>
  import("./MateLinkStage").then(({ MateLinkStage, MateOpeningView }) => ({
    default: function MateStage(props: StageProps) {
      return props.view === "link" ? (
        <MateLinkStage {...props.of} />
      ) : (
        <MateOpeningView {...props.of} />
      );
    },
  }));
const LazyStage = appLazy(loadStage);

/** Starts fetching the stage's code at boot: a page opened on a conversation draws it first. */
export function preloadMateStage(): void {
  import("./MateLinkStage").catch(() => undefined);
}

export function LazyLinkStage(props: ComponentProps<typeof EagerMateLinkStage>) {
  return (
    <Suspense fallback={null}>
      <LazyStage of={props} view="link" />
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
      <LazyStage of={props} view="opening" />
    </Suspense>
  );
}
