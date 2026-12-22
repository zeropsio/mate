/** The release's mark for each way it stands, on the Mate's work button and its panel's row. */
import type { MateBarRelease } from "@t3tools/client-runtime/zerops/mateBar";
import { CheckIcon, RocketIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Spinner } from "~/components/ui/spinner";

/** A release, or a roll back, that just landed: a check in Production's ink. */
function ReleasedMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-4 items-center justify-center rounded-full bg-success-foreground text-primary-foreground"
    >
      <CheckIcon className="size-3 text-primary-foreground" />
    </span>
  );
}

const WAITS = <RocketIcon aria-hidden="true" className="size-4 text-muted-foreground" />;

export const RELEASE_MARK: Readonly<Record<MateBarRelease["look"], ReactNode>> = {
  rest: WAITS,
  current: WAITS,
  offered: <RocketIcon aria-hidden="true" className="size-4 text-status-ok-text" />,
  releasing: <Spinner aria-hidden="true" size="sm" tone="busy" />,
  rollingBack: <Spinner aria-hidden="true" size="sm" tone="busy" />,
  released: <ReleasedMark />,
  rolledBack: <ReleasedMark />,
  failed: <TriangleAlertIcon aria-hidden="true" className="size-4 text-status-failed-text" />,
};
