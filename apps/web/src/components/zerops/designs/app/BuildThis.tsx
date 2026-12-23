/**
 * Build this: what is selected on the canvas, one screen or part of it, asked of the Mate as a page
 * of the app. The composer gets the finished ask and the chip; the person sends it.
 */
import { HammerIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

export function BuildThis(props: {
  /** The one screen the selection stands in; null while none, or several, is selected. */
  readonly screen: string | null;
  readonly onBuild: () => void;
}) {
  if (props.screen === null) return null;
  return (
    <Button
      onClick={props.onBuild}
      size="xs"
      title="Ask for what is selected as a page of the app, then compared with its screen"
      variant="secondary"
    >
      <HammerIcon aria-hidden="true" />
      Build this
    </Button>
  );
}
