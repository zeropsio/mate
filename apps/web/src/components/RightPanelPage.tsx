import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Where a visit's one action goes: the head's edge, beside the visit's title (`SidePanelFrame`);
 * `null` for a page with no edge to draw in (a place, a page kept open behind another);
 * `undefined` outside any side panel (a design harness), where the action stays in place.
 */
const PageEdgeContext = createContext<HTMLElement | null | undefined>(undefined);

/** The frame's edge for what it holds. */
export function PageEdgeHost(props: {
  readonly edge: HTMLElement | null;
  readonly children: ReactNode;
}) {
  return <PageEdgeContext value={props.edge}>{props.children}</PageEdgeContext>;
}

/** The page's one action, drawn at the visit's head beside its title. */
export function RightPanelPageEdge(props: { readonly children: ReactNode }) {
  const edge = useContext(PageEdgeContext);
  if (edge === undefined) return props.children;
  return edge === null ? null : createPortal(props.children, edge);
}

/** A page kept mounted behind the open one (`hidden`): its action stays off the head. */
export function RightPanelPageEdgeScope(props: {
  readonly hidden: boolean;
  readonly children: ReactNode;
}) {
  const edge = useContext(PageEdgeContext);
  return (
    <PageEdgeContext value={edge === undefined || !props.hidden ? edge : null}>
      {props.children}
    </PageEdgeContext>
  );
}
