import type { ReactNode } from "react";

import { rightPanelKindLabel, type RightPanelKind } from "../rightPanelKinds";
import { PageHeader } from "./ui/page-header";

/**
 * Every side-panel page opens the same way: straight under its tab, which names it, with its first
 * line. That line is what the page shows (a search, a choice, its first group's heading) and the
 * page's one press at its end (`PanelPageParts`); the name is never said a second time.
 */
export function RightPanelPage(props: {
  readonly kind: RightPanelKind;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={rightPanelKindLabel(props.kind)}
      className="relative flex h-full min-h-0 min-w-0 flex-col"
      data-right-panel-page={props.kind}
    >
      {props.children}
    </section>
  );
}

/** A side-panel page drawn in Settings, where no tab names it: its title and one line stand over it. */
export function SettingsPanelPage(props: {
  readonly title: string;
  readonly line: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3">
      <PageHeader line={props.line} size="panel" title={props.title} />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{props.children}</div>
    </div>
  );
}
