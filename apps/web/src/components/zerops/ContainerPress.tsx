import { useId } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

/** A Mate's Start or Restart; one that cannot be pressed now says why beside it. */
export function ContainerPress({
  label,
  busy = false,
  held,
  onPress,
  size = "sm",
  variant = "secondary",
}: {
  readonly label: string;
  readonly busy?: boolean | undefined;
  /** Why it cannot be pressed now (`MatePresses.held`). */
  readonly held?: string | undefined;
  readonly onPress: () => void;
  readonly size?: "xs" | "sm" | "md";
  readonly variant?: "primary" | "secondary" | "ghost";
}) {
  const why = useId();
  return (
    <>
      <Button
        aria-describedby={held === undefined ? undefined : why}
        disabled={busy || held !== undefined}
        onClick={onPress}
        size={size}
        variant={variant}
      >
        {label}
      </Button>
      {held === undefined ? null : (
        <Text id={why} variant="remark">
          {held}
        </Text>
      )}
    </>
  );
}
