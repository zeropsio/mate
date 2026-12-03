import {
  createFileRoute,
  redirect,
  useCanGoBack,
  useLocation,
  useRouter,
} from "@tanstack/react-router";

import { previewPlaceLocation } from "../components/zerops/preview/preview.logic";
import {
  PreviewWindowPage,
  type PreviewWindowBack,
} from "../components/zerops/previewWindow/PreviewWindowPage";
import { useApplicationAddresses } from "../components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../components/zerops/system/useApplicationPlaces";
import { buildThreadRouteParams, resolveThreadRouteRef } from "../threadRoutes";
import { previewAddressSearch } from "../zerops/previewWindowLocation";
import { projectBoardLocation } from "../zerops/projectBoardLocation";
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
  const sourceMateName = sourceMate?.[1]?.name;
  const back: PreviewWindowBack = canGoBack
    ? { kind: "origin", sourceMateName, go: () => router.history.back() }
    : conversation !== null
      ? {
          kind: "origin",
          sourceMateName,
          go: () => {
            void router.navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(conversation),
              replace: true,
            });
          },
        }
      : {
          kind: "project",
          go: () => {
            void router.navigate({
              ...projectBoardLocation(groupId),
              replace: true,
            });
          },
        };

  const { repository, number } = search;
  return (
    <PreviewWindowPage
      {...addresses}
      at={search.at}
      back={back}
      groupId={groupId}
      initialRequest={initialRequest}
      mateOf={(projectId) =>
        [...mates.values()].find((mate) => mate?.projectId === projectId) ?? undefined
      }
      onPlace={(address) => void router.navigate(previewPlaceLocation(groupId, address, search))}
      width={{
        choice: search.w ?? "fit",
        onChoice: (w) =>
          void router.navigate({
            to: "/view/$groupId",
            params: { groupId },
            search: { ...search, w },
            state: true,
            replace: true,
            resetScroll: false,
          }),
      }}
      work={repository === undefined || number === undefined ? undefined : { repository, number }}
      workMateName={mateName}
    />
  );
}
