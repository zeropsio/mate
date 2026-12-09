import { hqNavigation } from "@t3tools/client-runtime/data";
import {
  projectPlaces,
  type ProjectPlacesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { ProductionRemoval } from "../zerops/ProductionRemoval";
import { Link } from "@tanstack/react-router";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";

const NONE = Atom.make(null);
const UNREAD_PLACES = Atom.make<ProjectPlacesRead>({ read: "unread", places: [], delivered: [] });

/**
 * Settings › Environments: every shared environment of every application, each Stage and the
 * Production in the project's one order of places, named as it is everywhere else ("Shop ·
 * Production", "Shop · Client demo"), never by the slug HQ made it under.
 */
export function ConnectionsSettings() {
  const orgId = useAccountOrgId();
  const navigation = useProjection(hqNavigation, orgId, NONE);
  return (
    <SettingsPageContainer>
      <SettingsSection title="Zerops environments">
        {/* On a phone its words stand at the heading's edge, in the app's size. */}
        <p className="max-sm:px-3 max-sm:text-body">
          Mate uses your Zerops account to connect to projects you can operate.
        </p>
        <Link
          className="max-sm:inline-flex max-sm:min-h-10 max-sm:items-center max-sm:px-3 max-sm:text-body"
          to="/zerops"
        >
          Open your projects
        </Link>
        {/* Nothing listed until HQ's structure is read, as before: an unread one is no empty one. */}
        {orgId !== null &&
          navigation?.structure?.apps?.map((app) => (
            <ApplicationEnvironments appId={app.id} appName={app.name} key={app.id} orgId={orgId} />
          ))}
      </SettingsSection>
    </SettingsPageContainer>
  );
}

function ApplicationEnvironments({
  orgId,
  appId,
  appName,
}: {
  readonly orgId: string;
  readonly appId: string;
  readonly appName: string;
}) {
  const { places } = useProjection(projectPlaces, { orgId, appId }, UNREAD_PLACES);
  return places.map((place) =>
    place.kind === "dev" ? null : (
      <div className="max-sm:px-3 max-sm:text-body" key={place.environmentId}>
        <h3>
          <Link {...placePageLocation(appId, place.environmentId)}>
            {`${appName} · ${environmentTitle(place.kind, place.name)}`}
          </Link>
        </h3>
        {place.kind === "production" ? (
          <ProductionRemoval appId={appId} environmentId={place.environmentId} />
        ) : null}
      </div>
    ),
  );
}
