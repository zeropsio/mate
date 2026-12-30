import { Link } from "@tanstack/react-router";
import { BellIcon, XIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import type { BellHere } from "./browserDisplay";

export function NotificationOffer({
  here,
  close,
  turnOn,
}: {
  readonly here: NonNullable<BellHere>;
  readonly close: () => void;
  readonly turnOn: () => void;
}) {
  return (
    <Row
      lead={
        <LogoTile>
          <BellIcon />
        </LogoTile>
      }
      title="Hear at once when a new browser signs in as you"
      titleWraps
      control={
        <Button
          variant="ghost"
          size="icon-md"
          aria-label="Dismiss notification offer"
          onClick={close}
        >
          <XIcon />
        </Button>
      }
      lineWraps
      line={
        <span className="grid justify-items-start gap-1 pt-1">
          {here.blocked ??
            (here.install ? (
              <Button size="md" variant="secondary" render={<Link to="/settings/notifications" />}>
                Turn on notifications
              </Button>
            ) : (
              <Button
                size="md"
                variant="secondary"
                disabled={here.turning !== null || here.disabled}
                onClick={turnOn}
              >
                {here.turning === "on" ? "Turning on" : "Turn on notifications"}
              </Button>
            ))}
          {here.failure ? (
            <Text variant="error" role="alert">
              {here.failure}
            </Text>
          ) : null}
        </span>
      }
    />
  );
}
