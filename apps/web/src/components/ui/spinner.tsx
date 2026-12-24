import { Loader2Icon } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

// No default size: inside a Button the parent's svg rule sizes the glyph.
const spinnerVariants = cva("animate-spin", {
  variants: {
    size: {
      xs: "size-3",
      sm: "size-3.5",
      md: "size-4",
      lg: "size-5",
    },
    tone: {
      current: "",
      muted: "text-muted-foreground",
      busy: "text-foreground",
    },
  },
  defaultVariants: { tone: "current" },
});

function Spinner({
  className,
  size,
  tone,
  ...props
}: React.ComponentProps<typeof Loader2Icon> & VariantProps<typeof spinnerVariants>) {
  return (
    <Loader2Icon
      aria-label="Loading"
      className={cn(spinnerVariants({ size, tone }), className)}
      role="status"
      {...props}
    />
  );
}

/**
 * A press's words while it waits for a read: they keep their room, unseen, and the spinner turns
 * over them, their gap the press's own, so it never changes its size and no line beside it comes
 * and goes. What it
 * waits for is said to a screen reader alone (`waitsFor`, "Reading the vault"); `undefined`, and
 * the words stand as they are.
 */
function SpinnerOver({
  waitsFor,
  children,
}: {
  readonly waitsFor: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <span className="relative inline-flex min-w-0 items-center justify-center gap-[inherit]">
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-[inherit] transition-opacity duration-150 ease-out-strong motion-reduce:transition-none",
          waitsFor !== undefined && "opacity-0",
        )}
      >
        {children}
      </span>
      {waitsFor === undefined ? null : (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner aria-label={waitsFor} size="md" />
        </span>
      )}
    </span>
  );
}

export { Spinner, SpinnerOver };
