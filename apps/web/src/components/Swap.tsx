import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";

/**
 * What it holds, changed in place: the new fades in over the old as the old fades out where it
 * stood. A first paint is simply there; under reduced motion a change is a cut.
 */
function Swap({
  value,
  children,
  className,
}: {
  /** What it says: a change of it is a change. */
  readonly value: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const [held, setHeld] = useState<{
    readonly value: string;
    readonly node: ReactNode;
    readonly left: { readonly value: string; readonly node: ReactNode } | null;
  }>({ value, node: children, left: null });
  if (held.value !== value) {
    setHeld({ value, node: children, left: { value: held.value, node: held.node } });
  }
  return (
    <span className={cn("relative", className)}>
      {held.left === null ? null : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute start-0 top-0 max-w-full min-w-0 whitespace-nowrap opacity-0 animate-swap-out motion-reduce:hidden"
          key={`left:${held.left.value}`}
          // Gone once faded: nothing of it stays in the row.
          onAnimationEnd={() =>
            setHeld((now) => (now.left === null ? now : { ...now, left: null }))
          }
        >
          {held.left.node}
        </span>
      )}
      <span
        className={cn("min-w-0", held.left !== null && "animate-arrive motion-reduce:animate-none")}
        key={value}
      >
        {children}
      </span>
    </span>
  );
}

export { Swap };
