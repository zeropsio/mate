import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";

export function PlaceSummaryRow({
  title,
  summary,
  line,
  render,
}: Pick<ComponentProps<typeof Row>, "line" | "render"> & {
  readonly title: string;
  readonly summary: string;
}) {
  return (
    <Row
      className="min-h-12"
      control={
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 text-muted-foreground group-data-panel-open/row:rotate-90"
        />
      }
      controlStays
      line={line}
      pressable
      render={render}
      size="sm"
      title={
        <>
          {title}
          <Text variant="meta">{` · ${summary}`}</Text>
        </>
      }
    />
  );
}

export function PlaceSummaryDisclosure({
  title,
  summary,
  children,
  keepMounted,
  open,
  onOpenChange,
}: {
  readonly title: string;
  readonly summary: string;
  readonly children: ReactNode;
  readonly keepMounted?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Collapsible onOpenChange={onOpenChange} open={open}>
      <PlaceSummaryRow render={<CollapsibleTrigger />} summary={summary} title={title} />
      <CollapsiblePanel keepMounted={keepMounted}>
        <div className="grid min-w-0 gap-3 px-3 pt-1 pb-3">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
