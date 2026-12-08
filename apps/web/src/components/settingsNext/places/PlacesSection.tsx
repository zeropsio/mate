import { applicationEnvironments } from "@t3tools/client-runtime/zerops";
import { placeSpendTotals } from "@t3tools/client-runtime/data/projections/place";
import { stageStanding } from "@t3tools/client-runtime/data";
import { placeLine } from "@t3tools/client-runtime/zerops/work/placeLine";
import { Atom } from "effect/reactivity";
import { useMemo, useState, type ComponentProps } from "react";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { EnvironmentSetUpSheet } from "~/components/zerops/EnvironmentSetUpSheet";
import {
  ALREADY_LIVE_ELSEWHERE,
  OutsideProductionForm,
} from "~/components/zerops/project/OutsideProduction";
import { useProjectSpend } from "~/components/zerops/projects/ProjectSpend";
import { ReadAccessAsk } from "~/components/zerops/projects/ReadAccessRequests";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { toastManager } from "~/lib/toasts";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { useOpenPutLive } from "~/zerops/putLive";
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { DevMates } from "./DevMates";
import { PlaceInformation } from "./PlaceInformation";
import { PlacesView } from "./PlacesView";
import { placeSubPage, placesOffers, type SettingsPlaceRow } from "./places.logic";
import { PlaceSubPage } from "./PlaceSubPage";
import { ServicesByPlaceRead } from "./ServicesByPlace";
import type { PlaceSubPageId, SettingsSearch } from "../settingsNext.logic";
import { useSettingsPlaceRows } from "./useSettingsPlaceRows";
import { useProjectOffers } from "~/zerops/projectDoor";

export function PlacesSection({
  application,
  groupId,
  projectName,
  place,
  sub,
  addresses,
}: {
  readonly application: ApplicationPlaces;
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly place?: string | undefined;
  /** One of the place's pages below Places, drawn in the column with a trail back. */
  readonly sub?: PlaceSubPageId | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const { flow, groupFlow } = application;
  const [stageOpen, setStageOpen] = useState(false);
  const openPutLive = useOpenPutLive();
  const askToFix = useAskMateToFix();
  // Who says where production is deployed is whoever may change the project's structure.
  const outsideControl = useAppOutsideProduction(groupId);
  const structure = outsideControl.editable === true;
  const environmentFacts = useApplicationEnvironmentFacts();
  const { blocked } = useEnvironmentCreationActivity();
  const environment = applicationEnvironments(
    environmentFacts(
      groupId,
      flow === undefined
        ? undefined
        : {
            environments: flow.environmentInputs,
            recipeRead: flow.recipeRead,
            recipeTiers: flow.recipeTiers,
            merged: flow.merged,
            pullRequests: flow.pullRequests,
            changesKnown: flow.changesKnown,
            outside: flow.outside,
          },
    ),
  );
  const available = !blocked.has(groupId);
  const offers = placesOffers({
    structure,
    stageAvailable: environment.addable.stage && available,
  });
  const addStage =
    offers.addStage && projectName !== undefined
      ? {
          control: (
            <Button onClick={() => setStageOpen(true)} size="sm" variant="secondary">
              Add a Stage…
            </Button>
          ),
        }
      : undefined;
  const stage = stageStanding(flow, undefined);
  const { rows, hiddenById, repairs, finishing } = useSettingsPlaceRows(application, groupId);
  const [fixer] = useFixMates(
    rows.some(({ problem }) => problem !== undefined) ? { projectId: groupId, groupId } : undefined,
    "operated",
  );
  const asks = useReadAccessRequests(hiddenById.size > 0);
  const production = groupFlow?.production;
  const stageSetup =
    stage !== undefined && !("place" in stage) && !rows.some(({ kind }) => kind === "stage")
      ? placeLine(
          { kind: "stage", standing: stage, addresses: [] },
          {
            kind: "settings",
            canAdd: environment.addable.stage,
          },
        )
      : undefined;
  const outside = production?.kind === "outside";
  const outsideAddress = flow?.outside?.target;
  // Put it live as HQ offers it, while none of its environments is being created.
  const mayPutLive = useProjectOffers(groupId).putLive && available;
  const outsideName =
    outsideControl.editable === true &&
    (production?.kind === "absent" || (outside && outsideAddress !== undefined))
      ? projectName
      : undefined;
  // One verb in P1's slot: where Put it live is offered, its sheet also offers Already live
  // elsewhere; otherwise the outside form's own action stands there.
  const productionActions = mayPutLive ? (
    <Button className="min-w-32" onClick={() => openPutLive(groupId)} size="sm" variant="secondary">
      Put it live…
    </Button>
  ) : outsideName === undefined ? null : (
    <OutsideProductionForm
      control={outsideControl}
      current={outsideAddress ?? null}
      name={outsideName}
    >
      {outside ? "Change" : ALREADY_LIVE_ELSEWHERE}
    </OutsideProductionForm>
  );
  const actions = (row: SettingsPlaceRow) => {
    if (row.hidden) {
      const entry = row.id === undefined ? undefined : hiddenById.get(row.id);
      if (entry === undefined || !asks.available || asks.read.state !== "known") return undefined;
      const trouble = asks.troubles[entry.id];
      return {
        control: <ReadAccessAsk asks={asks} open={asks.read.requests} projectId={entry.id} />,
        line: trouble === undefined ? row.text : <Failure cause={trouble} size="line" />,
      };
    }
    const id = row.projectId ?? row.id;
    const repair = id === undefined ? undefined : repairs.get(id);
    if (repair === undefined)
      return row.kind === "production" ? { control: productionActions } : undefined;
    const active = finishing.finishing.has(groupId);
    const reason = finishing.refused.get(groupId);
    if (!repair.finish) return undefined;
    return {
      control: (
        <Button
          className="min-w-32"
          disabled={active}
          onClick={() => finishing.finish(repair)}
          size="sm"
          variant="secondary"
        >
          {active ? <Spinner aria-hidden="true" size="sm" /> : null}
          Finish setup
        </Button>
      ),
      line: active ? (
        "Finishing setup…"
      ) : reason === undefined ? undefined : (
        <Failure cause={reason} size="line" />
      ),
    };
  };

  if (place !== undefined && sub !== undefined) {
    return (
      <PlaceSubPage
        addresses={addresses}
        groupId={groupId}
        page={placeSubPage(application.groupRead, rows, place)}
        place={place}
        sub={sub}
      />
    );
  }
  return (
    <>
      <PlacesWithSpend
        actions={actions}
        fixer={
          fixer === undefined
            ? undefined
            : {
                mate: fixer.name,
                ask: (problem) => askToFix(fixer.mateProjectId, problem),
              }
        }
        groupId={groupId}
        information={PlaceInformation}
        mates={<DevMates application={application} groupId={groupId} place={place} />}
        place={place}
        places={rows}
        read={application.groupRead}
        stageSetup={
          addStage ??
          (stageSetup?.tier === "stage"
            ? { line: stageSetup.text }
            : stage?.kind === "none" && !rows.some(({ kind }) => kind === "stage")
              ? {}
              : undefined)
        }
      />
      {stageOpen && projectName !== undefined ? (
        <SettingsStageSheet
          close={() => setStageOpen(false)}
          flow={flow}
          groupId={groupId}
          projectName={projectName}
        />
      ) : null}
    </>
  );
}

const NO_TOTALS = Atom.make<Readonly<Record<string, number>>>({});

/**
 * The bands and Services by place with what each place cost: read only while the bands, not a
 * place's page, show. A Stage or Production says the total its own services add up to.
 */
function PlacesWithSpend(
  props: Omit<ComponentProps<typeof PlacesView>, "spend" | "servicesByPlace">,
) {
  const { places } = useProjectSpend({ appId: props.groupId });
  const orgId = useAccountOrgId();
  const placed = props.places.flatMap(({ projectId }) =>
    projectId === undefined ? [] : [projectId],
  );
  const placedKey = placed.join(",");
  const key = useMemo(
    () => (orgId === null ? null : { orgId, projectIds: placedKey.split(",").filter(Boolean) }),
    [orgId, placedKey],
  );
  const cents = useProjection(placeSpendTotals, key, NO_TOTALS);
  const spend = useMemo(() => ({ dev: places, cents }), [places, cents]);
  return (
    <PlacesView
      {...props}
      servicesByPlace={<ServicesByPlaceRead groupId={props.groupId} spend={spend} />}
      spend={spend}
    />
  );
}

function SettingsStageSheet({
  groupId,
  projectName,
  flow,
  close,
}: {
  readonly groupId: string;
  readonly projectName: string;
  readonly flow: ZeropsProjectFlow | undefined;
  readonly close: () => void;
}) {
  const entry = useProjectInventoryEntry(groupId);
  return (
    <EnvironmentSetUpSheet
      close={close}
      environments={entry?.environments ?? []}
      flow={flow}
      group={{ groupId, name: projectName }}
      onResult={(run) => {
        if (run.kind === "refused" && run.reason !== null)
          toastManager.add({ type: "error", title: run.reason });
      }}
      role="stage"
    />
  );
}
