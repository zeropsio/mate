import { createContext, use, type ComponentProps, type JSXElementConstructor } from "react";

const PortalGateContext = createContext(false);

/**
 * While `closed`, every floating layer below renders nothing: dialogs,
 * popovers, sheets, menus, tooltips, comboboxes and toasts leave the document
 * instead of sitting beside whatever covers the page.
 */
export function PortalGate({
  closed,
  children,
}: {
  readonly closed: boolean;
  readonly children: React.ReactNode;
}) {
  return <PortalGateContext value={closed}>{children}</PortalGateContext>;
}

const PortalMarksContext = createContext<Readonly<Record<`data-${string}`, string>>>({});

/**
 * Attributes every floating layer opened below carries on its portal: a surface's own mark on
 * what it opens elsewhere in the document (the design panel's popovers are the panel's).
 */
export function PortalMarks({
  marks,
  children,
}: {
  readonly marks: Readonly<Record<`data-${string}`, string>>;
  readonly children: React.ReactNode;
}) {
  return <PortalMarksContext value={marks}>{children}</PortalMarksContext>;
}

/** `Portal` as a floating layer renders it, closed by the nearest `PortalGate`. */
export function gatedPortal<Portal extends JSXElementConstructor<any>>(Portal: Portal) {
  return function GatedPortal(props: ComponentProps<Portal>) {
    const marks = use(PortalMarksContext);
    return use(PortalGateContext) ? null : <Portal {...marks} {...props} />;
  };
}
