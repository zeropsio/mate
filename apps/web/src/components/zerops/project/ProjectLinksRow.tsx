/**
 * The project page's Public links row: how many of its pages have a link anyone may open, and the
 * way to its Links page, where each link is listed.
 */
import { Link } from "@tanstack/react-router";

import { useLinksCount } from "~/zerops/useAppLinks";

import { Button } from "../../ui/button";
import { Skeleton } from "../../ui/skeleton";
import { SetupRow } from "./SetupCard";

export function ProjectLinksRow({ groupId }: { readonly groupId: string }) {
  const { words, open } = useLinksCount(groupId);
  return (
    <SetupRow
      action={
        open ? (
          <Button
            render={
              <Link params={{ groupId }} search={{ tab: "links" }} to="/group/$groupId/settings" />
            }
            size="sm"
            variant="secondary"
          >
            View links
          </Button>
        ) : undefined
      }
      busy={words === null}
      label="Public links"
      surface="project-links-row"
    >
      <div className="flex min-h-7 min-w-0 flex-col justify-center">
        {words === null ? (
          <Skeleton className="h-5 w-48" />
        ) : (
          <span className="text-body text-foreground">{words}</span>
        )}
      </div>
    </SetupRow>
  );
}
