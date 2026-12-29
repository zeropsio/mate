import type { LocalApi } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { type MouseEvent, useCallback } from "react";

import { readLocalApi } from "../localApi";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

class PullRequestLinkOpenError extends Schema.TaggedError<PullRequestLinkOpenError>()(
  "PullRequestLinkOpenError",
  {
    targetOrigin: Schema.NullOr(Schema.String),
    cause: Schema.Defect(),
  },
) {
  static fromCause(targetUrl: string, cause: unknown): PullRequestLinkOpenError {
    let targetOrigin: string | null = null;
    try {
      targetOrigin = new URL(targetUrl).origin;
    } catch {
      // Keep malformed URLs out of diagnostics while preserving the open failure below.
    }
    return new PullRequestLinkOpenError({ targetOrigin, cause });
  }

  override get message(): string {
    return this.targetOrigin === null
      ? "Unable to open pull request link."
      : `Unable to open pull request link at ${this.targetOrigin}.`;
  }
}

export async function openPullRequestLink(
  shell: Pick<LocalApi["shell"], "openExternal">,
  targetUrl: string,
): Promise<void> {
  try {
    await shell.openExternal(targetUrl);
  } catch (cause) {
    throw PullRequestLinkOpenError.fromCause(targetUrl, cause);
  }
}

/** Returns a click handler that opens a pull request URL outside the app. */
export function useOpenChangeRequestLink(): (
  event: Pick<MouseEvent<HTMLElement>, "preventDefault" | "stopPropagation" | "currentTarget">,
  targetUrl: string,
) => void {
  return useCallback((event, targetUrl) => {
    const isAnchor =
      event.currentTarget instanceof HTMLAnchorElement && event.currentTarget.href.length > 0;
    if (isAnchor) return;

    event.preventDefault();
    event.stopPropagation();
    const api = readLocalApi();
    if (!api) {
      noticeDoor.add({ type: "error", title: "Link opening is unavailable." });
      return;
    }
    void openPullRequestLink(api.shell, targetUrl).catch((error) => {
      console.error(error);
      noticeDoor.add(
        noticeDoor.stacked({
          type: "error",
          title: "Unable to open the change's link",
          description: failureWords(error, "An error occurred."),
        }),
      );
    });
  }, []);
}
