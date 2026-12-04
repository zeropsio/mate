import { productionProjectOf } from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import { changeWorkKey } from "@t3tools/client-runtime/data";
import { ArrowUpRightIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

import { isElectron } from "~/env";
import { useIsMobile, useMediaQuery } from "~/hooks/useMediaQuery";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useAddMate } from "~/zerops/newMate";
import type {
  MergedWorkStep,
  WorkPageTarget,
  WorkReference,
  WorkSelection,
} from "~/rightPanelStore";
import { boardAskAnchor } from "~/zerops/projectBoardLocation";
import { putLiveAddress } from "~/zerops/putLive.logic";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import { useAddEnvironment, useEnvironmentQuestionFacts } from "~/zerops/useAddEnvironment";

import { Button, InlineButton } from "../../ui/button";
import { PreviewPanelShell } from "../../RightPanelShell";
import { RightPanelSheet } from "../../RightPanelSheet";
import { WorkspacePageHeader } from "../../WorkspacePageHeader";
import { Page } from "../../ui/page";
import { ScrollArea } from "../../ui/scroll-area";
import { SidebarInset } from "../../ui/sidebar";
import { Text } from "../../ui/text";
import { PageHeader } from "../../ui/page-header";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { projectSettingsSections } from "../project/projectSettings.logic";
import { useProjectSettings } from "../project/useProjectSettings";
import { PageTrail, usePageTrail } from "../system";
import { useApplicationPlaceRead } from "../system/useApplicationPlaces";
import { ProductionDomainLink, WorkDomainStep, useProductionDomain } from "../work/WorkDomainStep";
import { WorkDetailBackLabel } from "../work/WorkDetailFrame";
import { WorkSelectionDetail } from "../work/WorkPage";
import { MergedStep } from "../work/MergedStep";
import { StageLinePress } from "../work/StageLinePress";
import { stageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import { mergedStageStanding } from "../work/stageLine.logic";
import { useGroupName } from "../ZeropsGroupDetail";
import { boardProductionLine, boardProductionPress } from "./boardPage.logic";
import type { BoardView } from "./boardView";
import { ProjectAutomationView, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import type { BoardPersonFilter } from "./taskBoard.logic";
import { useBoardRows } from "./useBoardRows";

export function BoardPage({
  domainOpen,
  groupId,
  onDomain,
  selection,
  workApp = groupId,
  viewControl,
  onSelect,
}: {
  readonly domainOpen: boolean;
  readonly groupId: string;
  readonly onDomain: (open: boolean) => void;
  readonly selection: WorkSelection | null;
  readonly workApp?: string;
  readonly viewControl?: ReactNode;
  readonly onSelect: (work: WorkSelection | null, appId?: string) => void;
}) {
  const name = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name } });
  const places = useApplicationPlaceRead(groupId);
  const { flow, facts } = places;
  const { board, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  const [mergedStep, setMergedStep] = useState<MergedWorkStep>();
  const onTask = (taskId: string) => {
    setMergedStep(undefined);
    onSelect({ taskId });
  };
  const onChange = (work: WorkReference) => {
    setMergedStep(undefined);
    onSelect(work);
  };
  const releaseFailure = facts?.releases.kind === "answered" ? facts.releases.failure : undefined;
  const { changes, release, fixRelease, onOpenAsk, hasMate } = useBoardRows(
    groupId,
    board,
    onTask,
    releaseFailure,
    onChange,
    () => setMergedStep("release"),
  );
  const { attention } = useProjectSettings(groupId, flow, release.offered);
  const settingsCount = projectSettingsSections(attention).filter(
    (section) => section.attention,
  ).length;
  const domain = useProductionDomain(
    flow === undefined ? undefined : productionProjectOf(flow.environments),
  );
  const live = changes.work?.answer?.live;
  const putLive = changes.work?.releaseAction === "put-live";
  const failedAsk = board.asks?.find((ask) => ask.kind === "release-failed");
  const production = boardProductionLine(
    places,
    changes.work?.answer,
    release,
    putLive,
    failedAsk?.tag,
  );
  const addEnvironment = useAddEnvironment();
  const { addable } = useEnvironmentQuestionFacts(groupId, flow);
  const stage = stageLine(mergedStageStanding(flow, changes.work), {
    kind: "board",
    canAdd: addable.stage,
  });
  const stageAddress = putLiveAddress(
    places.groupFlow?.mainStages?.find(({ id }) => id === stage?.place)?.addresses ?? [],
  );
  const fix = production.press === "fix" ? fixRelease : undefined;
  const canRelease = production.press === "fix" && release.offered;
  const press = canRelease && fix === undefined ? "release" : production.press;
  const productionPress = boardProductionPress(press, release.tag, fix?.name);
  const listedSelection = workApp === groupId ? selection : null;
  const pickedTask =
    listedSelection !== null && "taskId" in listedSelection ? listedSelection.taskId : undefined;
  const pickedChange =
    listedSelection !== null && "repository" in listedSelection
      ? changeWorkKey(listedSelection.repository, listedSelection.number)
      : undefined;
  const [person, setPerson] = useState<BoardPersonFilter>("everyone");
  const addMate = useAddMate();
  const addDoor = useAddMateDoor()(groupId);
  const emptyProject =
    hasMate === false && name !== undefined
      ? {
          name,
          onAdd: addDoor.kind === "offered" ? () => addMate(groupId) : undefined,
          addWhy: addDoor.kind === "off" ? addDoor.why : undefined,
        }
      : undefined;
  const view: BoardView = {
    ...board,
    release,
    selected: pickedTask,
    selectedChange: pickedChange,
    onPick: onTask,
    emptyProject,
    onOpenAsk,
  };
  const close = () => {
    if (mergedStep !== undefined) setMergedStep(undefined);
    else if (domainOpen) onDomain(false);
    else onSelect(null);
  };
  const renderDetail =
    mergedStep !== undefined
      ? (back: () => void) => (
          <MergedStep
            groupId={groupId}
            key={mergedStep}
            onBack={back}
            onLive={back}
            step={mergedStep}
          />
        )
      : domainOpen && domain !== undefined
        ? (back: () => void) => (
            <WorkDomainStep
              domain={domain}
              onClose={back}
              release={live == null ? undefined : { tag: live.tag, since: live.at ?? undefined }}
            />
          )
        : selection === null
          ? undefined
          : (back: () => void) => (
              <BoardWorkDetail
                groupId={workApp}
                key={JSON.stringify([workApp, selection])}
                onClose={back}
                onSelect={(next) => onSelect(next, workApp)}
                work={selection}
              />
            );
  return (
    <BoardPageView
      renderDetail={renderDetail}
      viewControl={viewControl}
      picked={pickedTask ?? pickedChange}
      reading={view.read.state === "reading"}
      name={name}
      onPersonChange={setPerson}
      person={person}
      pool={
        // Its room is held until the pool and the lanes are read: which Mates are free is said
        // once, never taken back. Where no automated Mate works the Board, nothing stands there,
        // read or not.
        poolKnown && pool.length === 0 ? undefined : !poolKnown || view.read.state === "reading" ? (
          <PoolLineHeld />
        ) : (
          <PoolLine board={view} onOpenMate={onOpenMate} pool={pool} />
        )
      }
      list={
        <ProjectAutomationView
          board={view}
          changes={{ ...changes, failure: flow?.changesFailure ?? changes.failure }}
          person={person}
        />
      }
      onClose={close}
      settings={{
        count: settingsCount,
        link: <Link params={{ groupId }} to="/group/$groupId/flow" />,
      }}
      trail={<PageTrail trail={trail} />}
      places={
        <>
          <BoardPlaceLine
            anchor={failedAsk === undefined ? undefined : boardAskAnchor(failedAsk.key)}
            groupId={groupId}
            kind="production"
            place={production.place}
            press={
              productionPress === undefined ? undefined : (
                <>
                  <InlineButton
                    data-zerops-primary-action={
                      press === "put-live" || fix !== undefined ? undefined : REVIEW_RELEASE_LABEL
                    }
                    onClick={(event) => {
                      if (press === "put-live") setMergedStep("put-live");
                      else if (fix !== undefined) fix.press();
                      else release.onReview(event.currentTarget);
                    }}
                  >
                    {productionPress}
                  </InlineButton>
                  {canRelease && fix !== undefined ? (
                    <>
                      {" · "}
                      <InlineButton
                        data-zerops-primary-action={REVIEW_RELEASE_LABEL}
                        onClick={(event) => release.onReview(event.currentTarget)}
                      >
                        {boardProductionPress("release", release.tag, undefined)}
                      </InlineButton>
                    </>
                  ) : null}
                </>
              )
            }
            text={production.text}
          >
            {domain?.offer === "line" ? (
              <ProductionDomainLink domain={domain} onOpen={() => onDomain(true)} />
            ) : null}
          </BoardPlaceLine>
          {stage === undefined ? null : (
            <BoardPlaceLine
              groupId={groupId}
              kind="stage"
              branch={stage.branch}
              place={stage.place}
              placesLink={false}
              press={
                stage.check !== undefined ||
                stage.link !== undefined ||
                stage.place !== undefined ? (
                  <StageLinePress
                    address={stageAddress?.url}
                    groupId={groupId}
                    onAdd={() => addEnvironment(groupId, "stage")}
                    openLabel="Open"
                    stage={stage}
                  />
                ) : undefined
              }
              text={stage.text}
            />
          )}
        </>
      }
    />
  );
}

export function BoardPlaceLine({
  groupId,
  kind,
  place,
  text,
  branch,
  placesLink = true,
  press,
  anchor,
  children,
}: {
  readonly groupId: string;
  readonly kind: "production" | "stage";
  readonly place?: string | undefined;
  readonly text: string;
  readonly branch?: string | undefined;
  readonly placesLink?: boolean;
  readonly press?: ReactNode;
  readonly anchor?: string | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <span className="block wrap-anywhere" data-zerops-place={kind} id={anchor}>
      {kind === "production" ? "Production" : "Stage"}
      {branch === undefined ? null : <> ({branch})</>} · {text}
      {press == null ? null : <> · {press}</>}
      {children == null ? null : <> · {children}</>}
      {placesLink ? (
        <>
          {" · "}
          <InlineButton
            aria-label={kind === "production" ? "Production places" : "Stage places"}
            render={
              <Link
                params={{ groupId }}
                search={{ setup: "places", ...(place === undefined ? {} : { place }) }}
                to="/group/$groupId/flow"
              />
            }
          >
            Places <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        </>
      ) : null}
    </span>
  );
}

function BoardWorkDetail({
  groupId,
  work,
  onClose,
  onSelect,
}: {
  readonly groupId: string;
  readonly work: WorkSelection;
  readonly onClose: () => void;
  readonly onSelect: (work: WorkSelection) => void;
}) {
  const [look, setLook] = useState<WorkPageTarget["look"]>();
  return (
    <WorkSelectionDetail
      onClose={onClose}
      onSelect={(next) => {
        if (next.work === work) setLook(next.look);
        else onSelect(next.work);
      }}
      target={{ groupId, work, ...(look === undefined ? {} : { look }) }}
    />
  );
}

/** The Board's list and the same panel shell the conversation uses. */
export function BoardPageView({
  name,
  trail,
  settings,
  person,
  onPersonChange,
  pool,
  places,
  list,
  renderDetail,
  viewControl,
  picked,
  reading,
  onClose,
}: {
  readonly name: string | undefined;
  readonly trail: ReactNode;
  readonly settings: { readonly count: number; readonly link: ReactElement };
  readonly person: BoardPersonFilter;
  readonly onPersonChange: (person: BoardPersonFilter) => void;
  readonly pool?: ReactNode;
  readonly places: ReactNode;
  readonly list: ReactNode;
  readonly renderDetail?: ((close: () => void) => ReactNode) | undefined;
  readonly viewControl?: ReactNode;
  readonly picked: string | undefined;
  readonly reading: boolean;
  readonly onClose: () => void;
}) {
  const body = useRef<HTMLDivElement | null>(null);
  const sheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const phone = useIsMobile();
  const close = () => {
    const row = body.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    onClose();
    if (row != null) requestAnimationFrame(() => row.focus());
  };
  const detail = renderDetail?.(close);
  useRevealPicked(body, picked, reading);
  return (
    <SidebarInset
      className="h-dvh min-h-0 min-w-0 overflow-hidden overscroll-y-none"
      data-zerops-surface="board-page"
      onKeyDown={(event) => {
        if (sheet || event.key !== "Escape" || detail == null || event.defaultPrevented) return;
        if (
          event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, [role=menu]")
        )
          return;
        event.preventDefault();
        close();
      }}
    >
      <WorkspacePageHeader className="bg-toolbar text-toolbar-foreground" electron={isElectron}>
        <div className="hidden items-center md:flex empty:hidden">{viewControl}</div>
        <Text truncate variant="label">
          {name}
        </Text>
      </WorkspacePageHeader>
      {viewControl == null ? null : (
        <div className="flex shrink-0 items-center border-b border-border px-4 py-1 md:hidden">
          {viewControl}
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1">
        <ScrollArea className="min-w-0 flex-1">
          <Page width="full">
            <div
              className="mx-auto flex w-full max-w-[calc(var(--container-4xl)_-_3rem)] min-w-0 flex-col gap-6"
              ref={body}
            >
              <PageHeader
                actions={
                  <>
                    <Button render={settings.link} size="sm" variant="ghost">
                      {settings.count === 0 ? "Settings" : `Settings · ${settings.count}`}
                    </Button>
                    <ToggleGroup
                      aria-label="Whose work"
                      value={[person]}
                      onValueChange={([next]) => {
                        if (next === "everyone" || next === "mine") onPersonChange(next);
                      }}
                    >
                      <Toggle value="everyone">Everyone</Toggle>
                      <Toggle value="mine">Mine</Toggle>
                    </ToggleGroup>
                  </>
                }
                line={
                  <>
                    {pool}
                    {places}
                  </>
                }
                title={name}
                trail={trail}
              />
              {list}
            </div>
          </Page>
        </ScrollArea>
        {detail == null || sheet ? null : (
          <PreviewPanelShell mode="inline">{detail}</PreviewPanelShell>
        )}
      </div>
      {sheet && detail != null ? (
        <RightPanelSheet fullWidth open onClose={close}>
          <WorkDetailBackLabel value={phone ? "Board" : undefined}>{detail}</WorkDetailBackLabel>
        </RightPanelSheet>
      ) : null}
    </SidebarInset>
  );
}

/** The picked task's row, brought into view once as the page opens at it (a link, a reload). */
function useRevealPicked(
  element: React.RefObject<HTMLElement | null>,
  id: string | undefined,
  reading: boolean,
) {
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || id === undefined || reading) return;
    const row = element.current?.querySelector<HTMLElement>(
      '[role="option"][aria-selected="true"]',
    );
    if (row != null) {
      revealed.current = true;
      row.scrollIntoView({ block: "nearest" });
    }
  }, [element, id, reading]);
}
