/**
 * *New project* — a group, and its first Mate (guide 4.1, 4.2) — as a page in the main column
 * beside the menu (`/zerops/new`). An account's first run draws the same form after it
 * meets the Mate (`FirstRunScreen`), on the same reads and Create (`useNewProjectAnswer`).
 *
 * ## A project is an application in HQ
 *
 * Nothing platform-side is created for the project itself. The group is an
 * application in the organization's HQ (ADR 0002), which HQ names, and which
 * stands before any project does (ADR 0001). The first Mate is an ordinary
 * Zerops project, attached to the application in HQ as it is born, so it never
 * exists ungrouped.
 *
 * That is why the registration comes first and the Mate second: a Mate
 * attached to a group the registry does not know about is a Mate in a project
 * nobody has heard of.
 *
 * ## Two questions
 *
 * The project's name, and who its first Mate is: a name, a colour and a
 * shape, asked with the picker *New Mate* uses (`MateFacePicker`) and the same
 * rules — the face follows the name until a pick sticks, the name is new on
 * the account (`ZeropsNewProjectForm`). The Mate is born as *New Mate* makes
 * one — its record in HQ, its one import — but asks for no stand-up:
 * a new project has no code to stand up, and its person says what to build.
 * No brief and no agent pick: the container offers
 * every agent when `ZCP_AGENTS` is absent, which an empty selection is
 * (`newProject.ts`). Where it lives is asked only where the account has more
 * than one place.
 *
 * ## One step
 *
 * HQ accepts one Create and finishes the birth. Its pushed navigation follows the same birth id
 * even when this page missed the answer.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import {
  locationChoices,
  organizationBillingAtom,
  organizationLocations,
  regionRecommendation,
  demandLocationLatency,
  initialStream,
  type LocationChoice,
  type LocationsRead,
  type OrganizationBilling,
} from "@t3tools/client-runtime/data";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo, useState } from "react";

import { generateBotName, newMateTint } from "@t3tools/client-runtime/zerops";
import { newProject } from "@t3tools/client-runtime/data/projections/project";

import { configuredHq } from "~/zerops/accountHq";
import { randomUUID } from "~/lib/utils";
import { useCreationReadsTrouble } from "~/zerops/creationReads";
import {
  beginCreation,
  dismissCreation,
  tryCreationAgain,
  useReleaseHqAnsweredCreations,
  useCreation,
} from "~/zerops/creations";
import { locationsError } from "./ZeropsNewProjectForm.logic";
import {
  createRefusalField,
  createRefusalWay,
  newProjectView,
  type NewProjectAsk,
} from "~/zerops/newProjectBirth";
import { useSharedBirths } from "~/zerops/sharedBirths";
import { useCreateBirth } from "~/zerops/useRunNewProject";
import { hqCreditUrl } from "~/zerops/hqCredit";
import { useCreditOffers } from "~/zerops/usePlatformCapabilities";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { useCreditForecastRead } from "~/zerops/useCreditForecast";
import { usePreloadMateViews } from "~/zerops/usePreloadMateViews";
import { useProjectNames } from "~/zerops/useProjectNames";
import { useTakenBotNames, useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import {
  AccountStoreContext,
  useAccountDataOptional,
  useProjection,
} from "~/zerops/ZeropsAccountData";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { PageStandIn } from "../RoutePending";
import { SidebarInset } from "../ui/sidebar";
import { accessShownNow, keepAccessShown } from "~/zerops/accessGiven";
import { ProjectAccessDraft } from "./projects/ProjectPeople";
import { firstProjectCost } from "./FirstProjectCost";
import { CreditForecastLine } from "./ZeropsCreditForecast";
import { ZeropsNewProjectPage } from "./NewProjectStage";
import {
  NewProjectPageFrame,
  type NewProjectChoice,
  type NewProjectFormInput,
} from "./ZeropsNewProjectForm";
import { ZeropsOrganizationWait } from "./ZeropsOrganizationScope";

/** What New project holds of `project.create` before the account is read: not read yet. */
const UNREAD_NEW_PROJECT = Atom.make({ kind: "unread" } as const);

/** How long New project waits for its reads before it opens with whatever is still out. */
const NEW_PROJECT_OPEN_WAIT_MS = 600;

const NO_BILLING = Atom.make<OrganizationBilling | null>(null);
const NO_RECOMMENDATION = Atom.make<string | null>(null);
const NO_CHOICES = Atom.make<ReadonlyArray<LocationChoice>>([]);
const UNREAD_LOCATIONS = Atom.make<LocationsRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  status: "loading",
  settled: false,
  refused: false,
  locations: [],
});

/** Lets go of this tab's creations once HQ's births answer for them. */
export function ZeropsNewProjectCleanup() {
  useReleaseHqAnsweredCreations();
  return null;
}

/** `/zerops/new`: the page, one per organization, once the person is signed in. */
export function ZeropsNewProjectRoute() {
  const { status, activeOrganization } = useZeropsSession();
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      {status === "signed-in" ? <NewProjectPage key={activeOrganization?.id ?? ""} /> : null}
    </SidebarInset>
  );
}

function NewProjectPage() {
  const answer = useNewProjectAnswer();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  // Until one is chosen the root draws the choice alone: here only its read back can be awaited.
  if (answer.kind === "organization-wait")
    return (
      <NewProjectPageFrame>
        <ZeropsOrganizationWait />
      </NewProjectPageFrame>
    );
  // Held until what it says is read, so it opens whole.
  if (!answer.opens) return <PageStandIn />;
  return (
    <ZeropsNewProjectPage
      input={answer.form}
      onClose={() => {
        if (canGoBack) router.history.back();
        else void router.navigate({ to: "/zerops" });
      }}
    />
  );
}

/** What New project answers with, wherever its form is drawn. */
type NewProjectAnswer =
  | { readonly kind: "organization-wait" }
  | {
      readonly kind: "form";
      readonly form: NewProjectFormInput;
      /** What the form says is read, or its short wait is over: it opens whole. */
      readonly opens: boolean;
    };

/**
 * New project's reads and its Create, for a form drawn anywhere: the New project page, or an
 * account's first run (`FirstRunScreen`), whose page is the form. One birth id per Create, a repeat
 * after a lost answer included — what is asked after HQ refused the last for what it asked is
 * another Create; once HQ accepts it the person lands on the first Mate's view.
 */
export function useNewProjectAnswer(): NewProjectAnswer {
  const births = useSharedBirths();
  const createBirth = useCreateBirth();
  const { activeOrganization, organizationStatus } = useZeropsSession();
  const navigate = useNavigate();
  usePreloadMateViews();
  // The account's Mates: the names a new one may not take, and the tints its face walks past.
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const taken = useTakenBotNames();
  // Only a first candidate: the form offers it once every name is read and it is still free.
  const [defaultBotName] = useState(() =>
    generateBotName(taken.names, (bytes) => crypto.getRandomValues(bytes)),
  );

  const [locationChoice, setLocationChoice] = useState<{
    readonly key: string;
    readonly id: string;
  } | null>(null);
  const [birthId, setBirthId] = useState(randomUUID);
  const creation = useCreation(birthId);
  const creating = creation !== undefined && creation.failed === null;
  const failed = creation?.failed ?? null;
  const way = failed === null ? null : createRefusalWay(failed);
  const names = useProjectNames();
  const accepted = creation?.intent === birthId || births.some((birth) => birth.id === birthId);
  useEffect(() => {
    if (!accepted) return;
    void navigate(newProjectView(birthId));
  }, [accepted, birthId, navigate]);

  const account = useAccountDataOptional();
  const demandDetail = account?.demandDetail;
  const orgId = account?.orgId ?? null;
  // Who may make an application: the organization's `create_app` from the person's Zerops
  // membership alone (`project.create`). Not read yet keeps the form standing with Create held;
  // only a refusal, or a membership that could not be read, closes it.
  const createApp = useProjection(newProject, orgId, UNREAD_NEW_PROJECT);
  const canCreate = createApp.kind === "open";
  const closedWords = createApp.kind === "closed" ? createApp.reason : undefined;
  // Where it may live is read while the form can create: once on opening, and again while open.
  const placesFor =
    activeOrganization && closedWords === undefined && orgId === activeOrganization.id
      ? orgId
      : null;
  useEffect(() => {
    if (demandDetail === undefined || placesFor === null) return;
    return demandDetail({ family: "organizationLocations", ownerId: placesFor });
  }, [demandDetail, placesFor]);
  const offered = useProjection(organizationLocations, placesFor, UNREAD_LOCATIONS);
  const locations = offered.locations;
  const locationKey = activeOrganization?.id ?? "";
  const store = useContext(AccountStoreContext);
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (store === null || placesFor === null || locations.length <= 1) return;
    const release = locations.map((location) =>
      demandLocationLatency({ store, orgId: placesFor, location }),
    );
    return () => {
      for (const stop of release) stop();
    };
  }, [store, placesFor, locations]);
  const recommendation = useProjection(
    regionRecommendation,
    placesFor === null ? null : { orgId: placesFor, locations },
    NO_RECOMMENDATION,
  );
  // Each place with this browser's latency to it, as its tile says it.
  const choices = useProjection(
    locationChoices,
    placesFor === null ? null : { orgId: placesFor, locations },
    NO_CHOICES,
  );
  const locationId =
    locationChoice?.key === locationKey &&
    locations.some((location) => location.id === locationChoice.id)
      ? locationChoice.id
      : (recommendation ?? locations[0]?.id ?? null);
  const locationStatus =
    !activeOrganization || closedWords !== undefined ? "ready" : offered.status;
  // Create waits for the first answer only: the reads made again while it is open keep the places
  // they had, and say nothing on the button.
  const placesKnown = offered.fact.kind === "known";
  const locationsLoading = locationStatus === "loading" && !placesKnown;
  const locationError = locationsError(offered.status, placesKnown);
  const unanswered = useCreationReadsTrouble({
    hq: !taken.complete,
    zerops:
      locationsLoading ||
      createApp.kind === "unread" ||
      (locations.length > 0 && locationId === null),
  });
  // The project limit is read from the form's opening, and the form opens once it and the
  // places have answered — whole, never growing a line a frame later — or once its short wait is
  // over, whatever is still out.
  const limit = useCreditForecastRead(
    closedWords === undefined ? (activeOrganization?.id ?? null) : null,
  );
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), NEW_PROJECT_OPEN_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const opens = waited || closedWords !== undefined || (limit.settled && !locationsLoading);

  // What a first run says it costs: billing only where the person's role reads it.
  const billing = useAtomValue(
    activeOrganization !== null && mayReadBilling(activeOrganization.roleCode)
      ? organizationBillingAtom(activeOrganization.id)
      : NO_BILLING,
  );
  const { addCredit } = useCreditOffers();

  if (organizationStatus !== "selected" || activeOrganization === null)
    return { kind: "organization-wait" };

  const createProject = ({ name, botName, face, accessChanges }: NewProjectChoice) => {
    if (!canCreate || (creation !== undefined && way !== "edit")) return;
    // HQ refused that Create for certain: another answer is another Create, under its own id.
    const id = creation === undefined ? birthId : randomUUID();
    if (creation !== undefined) {
      dismissCreation(birthId);
      setBirthId(id);
    }
    keepAccessShown(
      registry,
      id,
      accessShownNow(registry, null, { name, maker: activeOrganization.membershipId }),
    );
    const ask: NewProjectAsk = {
      organizationId: activeOrganization.id,
      creator: activeOrganization.membershipId,
      birthId: id,
      name,
      botName,
      face,
      locationId,
      // Every agent: an empty selection omits `ZCP_AGENTS` (`newProject.ts`).
      agents: [],
      ...(accessChanges === undefined ? {} : { accessChanges }),
    };
    beginCreation({
      ask,
      hq: configuredHq(),
      now: Date.now(),
      run: createBirth,
    });
  };

  return {
    kind: "form",
    opens,
    form: {
      // A brand new app: its creator, and whom the organization's roles give it.
      access: (held, _mate, shut) => (
        <ProjectAccessDraft
          groupId={null}
          kind="mate"
          label="Who gets access to this project"
          look={shut === true ? "line" : "settings"}
          held={held}
        />
      ),
      forecast:
        limit.forecast === null ? null : (
          <CreditForecastLine forecast={limit.forecast} organizationId={activeOrganization.id} />
        ),
      cost: firstProjectCost({
        billing,
        limit: limit.forecast,
        topUp: addCredit ? hqCreditUrl(activeOrganization.id) : null,
        waited,
      }),
      closed:
        closedWords === undefined || creation !== undefined
          ? undefined
          : { reason: closedWords, browse: () => void navigate({ to: "/zerops" }) },
      creating,
      names,
      retry:
        creation !== undefined && failed !== null && (way === "try-again" || way === "add-credit")
          ? { reason: failed.reason, send: () => tryCreationAgain(creation) }
          : undefined,
      refusal:
        creation !== undefined && failed !== null && way === "edit"
          ? { reason: failed.reason, field: createRefusalField(failed.code), asked: creation }
          : undefined,
      ended:
        failed !== null && (way === "start-again" || way === "go-to-projects")
          ? {
              reason: failed.reason,
              startAgain:
                way === "start-again"
                  ? () => {
                      dismissCreation(birthId);
                      setBirthId(randomUUID());
                    }
                  : undefined,
            }
          : undefined,
      defaultBotName,
      defaultTintFor: (botName) => newMateTint(candidates, botName),
      locationError,
      locationId,
      // Create is held while the verdict is not read yet, on the form as it stands.
      loading: locationsLoading || createApp.kind === "unread",
      locations: choices,
      onCreate: createProject,
      onLocation: (id) => {
        setLocationChoice({ key: locationKey, id });
      },
      proposeAnotherName: (current) =>
        generateBotName([...taken.names, current], (bytes) => crypto.getRandomValues(bytes)),
      takenBotNames: taken,
      unanswered,
    },
  };
}
