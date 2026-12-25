/** A line of the *Put live* window that opens under itself, the same in each of its acts. */
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Row } from "../../ui/row";

/**
 * The rows of one act, their words on the window's own text edges and the ground each lights under
 * the pointer past them.
 */
export function WhatRows({ children }: { readonly children: ReactNode }) {
  return <div className="-mx-3 grid">{children}</div>;
}

/** Its name, its answer in a few words, and the whole of it under them. */
export function WhatRow({
  title,
  meta,
  held = false,
  open,
  defaultOpen,
  onOpen,
  children,
}: {
  readonly title: string;
  readonly meta?: string | undefined;
  /** Still read: its row stands, its answer empty. */
  readonly held?: boolean;
  /** Held open or shut by the window, which another of its presses opens too. */
  readonly open?: boolean;
  /** Stands open at first, the person's from there. */
  readonly defaultOpen?: boolean;
  readonly onOpen?: (open: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} disabled={held} onOpenChange={onOpen} open={open}>
      <CollapsibleTrigger
        nativeButton={false}
        render={
          <Row
            control={
              <ChevronDownIcon
                aria-hidden="true"
                className="size-4 text-muted-foreground transition-transform duration-200 ease-out-strong in-data-panel-open:rotate-180 motion-reduce:transition-none"
              />
            }
            controlStays
            meta={meta === undefined ? undefined : <span className="text-body">{meta}</span>}
            pressable
            size="sm"
            title={title}
          />
        }
      />
      <CollapsiblePanel>{children}</CollapsiblePanel>
    </Collapsible>
  );
}
