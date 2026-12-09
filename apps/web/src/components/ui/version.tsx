import { cn } from "~/lib/utils";

import { RealName } from "./real-name";

/**
 * A version (a release's tag): one weight in the foreground, before the change it brought, the
 * same in a row, a page's head and a release list.
 */
function Version({
  children,
  className,
}: {
  readonly children: string;
  readonly className?: string;
}) {
  return (
    <span className={cn("font-medium text-foreground", className)} data-slot="version">
      <RealName>{children}</RealName>
    </span>
  );
}

export { Version };
