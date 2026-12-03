import {
  createFileRoute,
  redirect,
  useCanGoBack,
  useLocation,
  useRouter,
} from "@tanstack/react-router";

import {
  PreviewWindowPage,
  WorkPreviewWindowPage,
} from "../components/zerops/previewWindow/PreviewWindowPage";
import { useApplicationAddresses } from "../components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../components/zerops/system/useApplicationPlaces";
import { buildThreadRouteParams, resolveThreadRouteRef } from "../threadRoutes";
import { previewAddressSearch } from "../zerops/previewWindowLocation";
import { useZeropsMateDirectory } from "../zerops/useZeropsMates";
import { resolveDoor } from "./-door";
import { loadDoorEnvironmentCount } from "./-doorEnvironments";

export const Route = createFileRoute("/view/$groupId")({
  validateSearch: previewAddressSearch,
  beforeLoad: async ({ context, location }) => {
    const door = resolveDoor(context.authGateState, {
      pathname: location.pathname,
      environmentCount: await loadDoorEnvironmentCount(),
    });
    if (door.redirect !== null) throw redirect({ to: door.redirect, replace: true });
  },
  component: PreviewRoute,
});

function PreviewRoute() {
  const { groupId } = Route.useParams();
  const search = Route.useSearch();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const initialRequest = useLocation({ select: ({ state }) => state.previewRunRequest });
  const application = useApplicationPlaces(groupId);
  const source = search.from === "conversation" ? search : undefined;
  const addresses = useApplicationAddresses(groupId, application, {
    from: source,
  });
  const liveVersion = addresses.placeVersions.find(({ kind }) => kind === "production")?.release;
  const mates = useZeropsMateDirectory();
  const sourceMate =
    source === undefined
      ? undefined
      : [...mates].find(([, mate]) => mate?.projectId === source.mateProjectId);
  const conversation = resolveThreadRouteRef({
    environmentId: sourceMate?.[0],
    threadId: source?.conversationId,
  });
  const mateName = (projectId: string) =>
    application.groupFlow?.mates.find((mate) => mate.projectId === projectId)?.name;
  const back =
    source !== undefined && !canGoBack && conversation === null
      ? undefined
      : {
          sourceMateName: sourceMate?.[1]?.name,
          go: () => {
            if (canGoBack) router.history.back();
            else if (conversation !== null)
              void router.navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(conversation),
                replace: true,
              });
            else
              void router.navigate({
                to: "/group/$groupId/flow",
                params: { groupId },
                replace: true,
              });
          },
        };

  const { repository, number } = search;
  return repository === undefined || number === undefined ? (
    <PreviewWindowPage
      {...addresses}
      application={application}
      at={search.at}
      back={back}
      groupId={groupId}
      liveVersion={liveVersion}
    />
  ) : (
    <WorkPreviewWindowPage
      {...addresses}
      at={search.at}
      back={back}
      groupId={groupId}
      initialRequest={initialRequest}
      key={JSON.stringify([groupId, repository, number])}
      liveVersion={liveVersion}
      work={{ repository, number }}
      workMateName={mateName}
    />
  );
}
