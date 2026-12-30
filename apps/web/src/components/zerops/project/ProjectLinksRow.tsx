/**
 * The project page's Public links row, under who has access: how many of its pages have a link
 * anyone may open, and the way to its Links page, where each is listed. Only where there are any,
 * or where they could not be read, which it says.
 */
import { Link } from "@tanstack/react-router";
import { LinkIcon } from "lucide-react";

import { DoorRow } from "~/components/settingsNext/pageRows";
import { useLinksCount } from "~/zerops/useAppLinks";

export function ProjectLinksRow({ groupId }: { readonly groupId: string }) {
  const links = useLinksCount(groupId);
  if (links === null || links === 0) return null;
  return (
    <div data-zerops-surface="project-links-row">
      <DoorRow
        icon={<LinkIcon />}
        link={<Link params={{ groupId }} search={{ tab: "links" }} to="/group/$groupId/settings" />}
        title="Public links"
        what={typeof links === "number" ? String(links) : links.failed}
      />
    </div>
  );
}
