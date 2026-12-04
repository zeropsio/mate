import { createFileRoute } from "@tanstack/react-router";

import { MainViewControl } from "../components/zerops/MainViewControl";
import { useMainView } from "../zerops/useMainView";
import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";
import { boardSearch, workKey, workSelection } from "../zerops/mainViewSwitch";

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { chat, domain, work, workApp } = Route.useSearch();
  const navigate = Route.useNavigate();
  const mainView = useMainView();
  const conversation = chat === undefined ? {} : { chat };
  const selection = work === undefined ? null : workSelection(work);
  return (
    <BoardPage
      domainOpen={domain === true}
      groupId={groupId}
      onDomain={(open) =>
        void navigate({
          search: {
            ...conversation,
            ...(open
              ? { domain: true }
              : work === undefined
                ? {}
                : { work, ...(workApp === undefined ? {} : { workApp }) }),
          },
        })
      }
      onSelect={(next, app = groupId) =>
        void navigate({
          search:
            next === null
              ? conversation
              : {
                  ...conversation,
                  work: workKey(next),
                  ...(app === groupId ? {} : { workApp: app }),
                },
        })
      }
      selection={selection}
      workApp={workApp ?? groupId}
      viewControl={
        mainView === null ? null : (
          <MainViewControl chatOffered={mainView.canSwitch} onChange={mainView.open} view="board" />
        )
      }
    />
  );
}

export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
