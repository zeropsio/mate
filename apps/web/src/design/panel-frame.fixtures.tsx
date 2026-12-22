/**
 * A side-panel page in the real tab strip and under its real head, for the design harnesses:
 * fixture content where the conversation would hand the page its own. Fixtures only.
 */
import type { ReactNode } from "react";

import { RightPanelPage } from "~/components/RightPanelPage";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { RightPanelMaximizeControl } from "~/components/chat/PanelLayoutControls";
import type { RightPanelSurface } from "~/rightPanelStore";

const nothing = () => undefined;

/** Every page a Mate's conversation offers. */
const AVAILABILITY = {
  overview: "hidden",
  browser: "available",
  mac: "available",
  git: "available",
  files: "available",
  file: "available",
  data: "available",
  vault: "available",
  services: "available",
  terminal: "available",
  mcp: "available",
  persona: "available",
  agents: "available",
  crew: "available",
  express: "available",
} as const;

/** The pages a harness draws: a tab of its own kind, with nothing of its own to name. */
export type HarnessPageKind = Exclude<RightPanelSurface["kind"], "file" | "terminal" | "browser">;

/** A page as the panel's one open tab, or the last of several (`beside`). */
export function HarnessPage({
  page,
  surface,
  beside = [],
  mate,
  width,
  children,
}: {
  readonly page?: HarnessPageKind;
  /** The tab itself, where its kind alone does not make one (a shell, a site). */
  readonly surface?: RightPanelSurface;
  readonly beside?: ReadonlyArray<HarnessPageKind>;
  readonly mate: string;
  readonly width?: number;
  readonly children: ReactNode;
}) {
  const shown = surface ?? { id: page ?? "files", kind: page ?? "files" };
  return (
    <RightPanelTabs
      activeSurfaceId={shown.id}
      availability={AVAILABILITY}
      {...(width === undefined ? {} : { defaultWidth: width })}
      layoutControls={<RightPanelMaximizeControl maximized={false} onToggle={nothing} />}
      liveAgentCount={0}
      mode="inline"
      onActivate={nothing}
      onAdd={nothing}
      onAddTerminal={nothing}
      onCloseAllSurfaces={nothing}
      onCloseOtherSurfaces={nothing}
      onClosePanel={nothing}
      onCloseSurface={nothing}
      onCloseSurfacesToRight={nothing}
      onCopyFilePath={nothing}
      pendingSurfaceIds={new Set()}
      surfaces={[
        ...beside
          .filter((kind) => kind !== shown.kind)
          .map((kind): RightPanelSurface => ({ id: kind, kind }) as RightPanelSurface),
        shown as RightPanelSurface,
      ]}
      terminalLabelsById={new Map()}
      widthStorageKey={`mate:design:panel-width:${String(width ?? "default")}`}
    >
      {shown.kind === "browser" ? (
        children
      ) : (
        <RightPanelPage kind={shown.kind} mate={mate}>
          {children}
        </RightPanelPage>
      )}
    </RightPanelTabs>
  );
}
