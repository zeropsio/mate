import { ChevronRightIcon } from "lucide-react";
import type { ComponentPropsWithoutRef, ReactElement, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { cn } from "~/lib/utils";

export function SettingsFrame({
  actions,
  children,
  className,
  title,
  trail,
  ...props
}: ComponentPropsWithoutRef<"div"> & {
  readonly actions?: ReactNode;
  readonly trail?: ReactNode;
}) {
  return (
    <div {...props} className={cn("grid min-w-0 gap-6", className)}>
      {title === undefined ? trail : <PageHeader actions={actions} title={title} trail={trail} />}
      {children}
    </div>
  );
}

/** A section's link on the Settings entry screen. */
export function SettingsSectionRow({
  title,
  render,
  summary,
  attention,
  lead,
}: {
  readonly title: string;
  readonly render: ReactElement;
  readonly summary?: string | undefined;
  readonly attention?: boolean | undefined;
  readonly lead?: ReactNode;
}) {
  return (
    <li>
      <Row
        control={
          <>
            {attention && <Badge aria-label="Needs attention" dot role="img" tone="warning" />}
            <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          </>
        }
        lead={lead}
        line={summary}
        pressable
        render={render}
        size="sm"
        title={title}
      />
    </li>
  );
}
