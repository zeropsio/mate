import { cn } from "~/lib/utils";

/**
 * A version (a release's tag), the one way one is drawn: the words' own face and size around it,
 * medium, its figures even, in the foreground. Never mono: a mono face beside the label face reads
 * the larger and wider even at a matched x-height (Karel 12-20 19:31). The same in a row, a page's
 * head, a release list, and inside a `Chip`.
 */
function Version({
  children,
  className,
}: {
  readonly children: string;
  readonly className?: string;
}) {
  return (
    <span className={cn("font-medium text-foreground tabular-nums", className)} data-slot="version">
      {children}
    </span>
  );
}

export { Version };
