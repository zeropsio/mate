import { createFileRoute, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ZeropsGroupDetailPage } from "../components/zerops/ProjectPage";
import { parseMirrorSearch } from "../components/zerops/gitMirror.logic";
import { rememberSeen } from "../components/zerops/github/githubConnect.logic";
import { DRAFT_MODE_HASH } from "../components/zerops/projectMerging/projectMerging.logic";
import {
  projectSettingsSection,
  type ProjectSettingsSection,
} from "../components/zerops/project/projectSettings.logic";

function GroupFlowPage() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  const hash = useLocation({ select: (location) => location.hash });
  const section =
    search.setup ??
    (search.mirror === groupId
      ? "code"
      : hash.startsWith("access-")
        ? "people"
        : hash === DRAFT_MODE_HASH
          ? "merging"
          : undefined);
  return <SettingsRoute groupId={groupId} key={groupId} section={section} />;
}

function SettingsRoute({
  groupId,
  section,
}: {
  readonly groupId: string;
  readonly section: ProjectSettingsSection | undefined;
}) {
  const search = Route.useSearch();
  const [connectReturned] = useState(() => {
    if (search.mirror !== groupId) return null;
    rememberSeen(search["connect-seen"], search.github);
    return { repo: search.repo };
  });
  const navigate = Route.useNavigate();
  useEffect(() => {
    if (search.mirror !== undefined) {
      void navigate({ search: { setup: "code" }, replace: true });
    }
  }, [navigate, search.mirror]);
  return (
    <ZeropsGroupDetailPage
      connectReturned={connectReturned}
      groupId={groupId}
      mate={search.mate}
      person={search.person}
      place={search.place}
      section={section}
    />
  );
}

/**
 * Without a section, Settings opens at the responsive entry screen. The third path segment
 * distinguishes it from a conversation's `/$environmentId/$threadId` route.
 */
export const Route = createFileRoute("/_chat/group/$groupId/flow")({
  validateSearch: (raw: Record<string, unknown>) => {
    const setup = projectSettingsSection(raw.setup);
    return {
      ...parseMirrorSearch(raw),
      ...(setup === undefined ? {} : { setup }),
      ...(setup === "places" && typeof raw.place === "string" ? { place: raw.place } : {}),
      ...(setup === "mates" && typeof raw.mate === "string" ? { mate: raw.mate } : {}),
      ...(setup === "people" && typeof raw.person === "string" ? { person: raw.person } : {}),
    };
  },
  component: GroupFlowPage,
});
