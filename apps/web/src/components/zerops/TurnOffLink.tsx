/**
 * Turn off for a public link, wherever one is offered: it asks once. Pressed, it becomes the real
 * press, Turn off for everyone, before Keep it, which stands where Turn off stood: a second press
 * in the same place (or on the next row's, moved up under the hand) keeps the link.
 */
import { Link2OffIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

export function TurnOffLink({
  disabled,
  busy,
  onTurnOff,
}: {
  readonly disabled: boolean;
  /** Turning off is under way. */
  readonly busy: boolean;
  readonly onTurnOff: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const icon = busy ? <Spinner aria-label="Working" /> : <Link2OffIcon />;
  if (asking)
    return (
      <>
        <Button
          disabled={disabled}
          onClick={() => {
            setAsking(false);
            onTurnOff();
          }}
          size="sm"
          variant="destructive"
        >
          {icon}
          Turn off for everyone
        </Button>
        <Button autoFocus onClick={() => setAsking(false)} size="sm" variant="secondary">
          Keep it
        </Button>
      </>
    );
  return (
    <Button
      disabled={disabled}
      onClick={() => setAsking(true)}
      size="sm"
      variant="destructive-ghost"
    >
      {icon}
      Turn off
    </Button>
  );
}
