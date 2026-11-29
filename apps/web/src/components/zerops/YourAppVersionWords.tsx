import type { YourAppHas } from "@t3tools/client-runtime/zerops/yourAppHas";
import { formatDayAwareTimestamp } from "~/timestampFormat";

/** The title gives way first, then the time. Keep the version legible. */
export function YourAppVersionWords({ has }: { readonly has: YourAppHas | undefined }) {
  if (has === undefined) return null;
  return (
    <span className="flex min-w-0">
      {has.title === undefined ? null : (
        <span className="min-w-0 flex-1 truncate">&nbsp;· {has.title}</span>
      )}
      {has.at === undefined ? null : (
        <span className="min-w-0 truncate whitespace-pre">
          {" · accepted "}
          {formatDayAwareTimestamp(has.at, "locale")}
        </span>
      )}
      <span className="flex-none whitespace-pre">{` · version ${has.version}`}</span>
    </span>
  );
}
