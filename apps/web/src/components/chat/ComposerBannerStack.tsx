import { useId, useState, type ReactNode } from "react";
import { XIcon } from "lucide-react";

import { FoldButton } from "~/components/ui/opens";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";

export interface ComposerBannerStackItem {
  readonly id: string;
  readonly variant: "default" | "error" | "info" | "success" | "warning";
  // Ordering hint for stack assemblers: front this banner even though its
  // variant is calm (e.g. live update progress). The stack itself ignores it.
  readonly urgent?: boolean;
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly dismissLabel?: string;
  readonly onDismiss?: () => void;
}

/**
 * What holds for the Mate now (it is stopped, a service never built, its health), as the first rows
 * of the composer's own card: what stops a message says so where the message is written, and the
 * words written there stay under it. Drawn inside `chat-composer-glass-host`, whose ground and edge
 * are the card's. The first notice stands; the others open under it.
 */
export function ComposerBannerStack({ items }: { items: ReadonlyArray<ComposerBannerStackItem> }) {
  const [open, setOpen] = useState(false);
  const restId = useId();
  const [front, ...rest] = items;
  if (front === undefined) return null;
  return (
    <div
      className="relative z-10 max-h-56 overflow-y-auto overscroll-contain"
      data-composer-notices=""
    >
      <NoticeRow
        item={front}
        toggle={
          rest.length === 0 ? null : (
            <FoldButton
              aria-controls={restId}
              onClick={() => setOpen((value) => !value)}
              open={open}
            >
              {`${rest.length} more`}
            </FoldButton>
          )
        }
      />
      {rest.length === 0 ? null : (
        <div hidden={!open} id={restId}>
          {rest.map((item) => (
            <NoticeRow item={item} key={item.id} />
          ))}
        </div>
      )}
    </div>
  );
}

function NoticeRow({
  item,
  toggle = null,
}: {
  readonly item: ComposerBannerStackItem;
  readonly toggle?: ReactNode;
}) {
  return (
    <div className="border-rule border-b py-2.5 ps-4 pe-2.5 text-line leading-4.5">
      <Alert icon={item.icon} layout="wrap" surface="bare" variant={item.variant}>
        <AlertTitle>{item.title}</AlertTitle>
        {item.description ? <AlertDescription>{item.description}</AlertDescription> : null}
        {item.actions || item.onDismiss || toggle ? (
          <AlertAction>
            {toggle}
            {item.actions}
            {item.onDismiss ? (
              <Button
                aria-label={item.dismissLabel ?? "Dismiss notice"}
                onClick={item.onDismiss}
                size="icon-sm"
                variant="ghost"
              >
                <XIcon />
              </Button>
            ) : null}
          </AlertAction>
        ) : null}
      </Alert>
    </div>
  );
}
