import { ChevronRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

/** The name at the top of a chat popover opens the settings for the object it names. */
export function SettingsPopoverHead({
  name,
  label,
  surface,
  onOpen,
}: {
  readonly name: string;
  readonly label: string;
  readonly surface: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-none px-2.5 pt-2.5 pb-1">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={label}
              className="min-w-0"
              data-zerops-surface={surface}
              disabled={onOpen === undefined}
              onClick={onOpen}
              size="sm"
              variant="ghost"
            />
          }
        >
          <Text className="min-w-0" truncate variant="headline">
            {name}
          </Text>
          <ChevronRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </TooltipTrigger>
        <TooltipPopup>{label}</TooltipPopup>
      </Tooltip>
    </div>
  );
}
