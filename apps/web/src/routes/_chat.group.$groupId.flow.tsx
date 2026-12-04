import { createFileRoute, useLocation } from "@tanstack/react-router";
import { useMemo } from "react";

import { ZeropsGroupDetailPage } from "../components/zerops/ProjectPage";
import {
  agentSettingsTarget,
  type AgentSettingsTarget,
} from "../components/settings/agentSettingsLocation";
import { parseMirrorSearch } from "../components/zerops/gitMirror.logic";
import { DRAFT_MODE_HASH } from "../components/zerops/projectMerging/projectMerging.logic";
import {
  projectSettingsSection,
  type ProjectSettingsSection,
} from "../components/zerops/project/projectSettings.logic";

type GroupSettingsSearch = ReturnType<typeof parseMirrorSearch> &
  Partial<AgentSettingsTarget> & {
    readonly setup?: ProjectSettingsSection;
    readonly place?: string;
    readonly mate?: string;
    readonly person?: string;
  };

function GroupFlowPage() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  const { agents, instanceId } = search;
  const agentSettings = useMemo((): AgentSettingsTarget | undefined => {
    if (agents === "providers") return { agents, instanceId };
    if (agents === "usage") return { agents };
    return undefined;
  }, [agents, instanceId]);
  const navigate = Route.useNavigate();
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
  const mirror =
    search.mirror === groupId
      ? {
          repo: search.repo,
          close: () => void navigate({ search: { setup: "code" }, replace: true }),
        }
      : undefined;
  return (
    <ZeropsGroupDetailPage
      agentSettings={agentSettings}
      groupId={groupId}
      key={groupId}
      mate={search.mate}
      mirror={mirror}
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
  validateSearch: (raw: Record<string, unknown>): GroupSettingsSearch => {
    const setup = projectSettingsSection(raw.setup);
    return {
      ...parseMirrorSearch(raw),
      ...(setup === undefined ? {} : { setup }),
      ...(setup === "places" && typeof raw.place === "string" ? { place: raw.place } : {}),
      ...(setup === "mates" && typeof raw.mate === "string" && raw.mate !== ""
        ? { mate: raw.mate, ...agentSettingsTarget(raw) }
        : {}),
      ...(setup === "people" && typeof raw.person === "string" ? { person: raw.person } : {}),
    };
  },
  component: GroupFlowPage,
});
