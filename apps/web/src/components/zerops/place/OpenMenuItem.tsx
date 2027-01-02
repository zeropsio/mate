/**
 * **Open** in a project's or a Mate's menu: its second level lists every running copy, each under
 * whose it is, with every address it answers at and its vault. Production first, then the Stages,
 * then the Mates' own apps. Like the button of the same word (`OpenApp`) it picks none for the
 * person. The list is read from the moment the menu stands, so it is there as it opens.
 */
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { GlobeIcon, KeyRound } from "lucide-react";
import { useContext, type ReactElement } from "react";

import { MatePageLink, PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { useProjectName } from "~/zerops/projectDoor";

import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { MenuSub, MenuSubPopup, MenuSubTrigger } from "../../ui/menu";
import { AppCopies, AppCopy, OPEN_APP_WORDS } from "../addresses/OpenApp";
import { listedApps } from "../addresses/openApp.logic";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { standingLine, useMateMainPreview } from "./MateMainPreview";
import { PLACE_DOOR_WORDS } from "./PlaceDoors";
import { usePlaceSites } from "./PlaceSites";
import { useProjectCopies, type MateCopy, type PlaceCopy } from "./useProjectCopies";

export function OpenMenuItem({
  groupId,
  mateProjectId,
  onClose,
}: {
  readonly groupId: string;
  /** One Mate's menu: its own app alone. Absent, every copy of the project. */
  readonly mateProjectId?: string | undefined;
  /** Shuts the whole menu, as a press in the list leads away. */
  readonly onClose: () => void;
}) {
  const copies = useProjectCopies(groupId);
  const places = mateProjectId === undefined ? copies.places : [];
  const mates =
    mateProjectId === undefined
      ? copies.mates
      : copies.mates.filter(({ projectId }) => projectId === mateProjectId);
  const production = places.find((place) => place.production);
  if (places.length === 0 && mates.length === 0) return null;
  return (
    <MenuSub>
      <MenuSubTrigger>
        <GlobeIcon />
        {OPEN_APP_WORDS.open}
      </MenuSubTrigger>
      <MenuSubPopup aria-label={OPEN_APP_WORDS.open} keepMounted>
        <LeaveDialogContext value={onClose}>
          {/* As wide as its longest address, to the cap Open's own list has. */}
          <div className="w-max max-w-[min(34rem,calc(100vw-2.5rem))] min-w-64 px-2 pb-1 max-sm:w-auto max-sm:max-w-none">
            <AppCopies
              manage={
                production === undefined ? undefined : { groupId, environmentId: production.id }
              }
            >
              {places.map((place) => (
                <PlaceApps groupId={groupId} key={place.id} place={place} />
              ))}
              {mates.map((mate) => (
                <MateApps
                  // Among several, a Mate with nothing to open is no line of the list.
                  alone={places.length === 0 && mates.length === 1}
                  groupId={groupId}
                  key={mate.projectId}
                  mate={mate}
                />
              ))}
            </AppCopies>
          </div>
        </LeaveDialogContext>
      </MenuSubPopup>
    </MenuSub>
  );
}

/** A copy's vault, beside its name. */
function VaultPress({ of, link }: { readonly of: string; readonly link: ReactElement }) {
  const leave = useContext(LeaveDialogContext);
  return (
    <Button
      aria-label={`${PLACE_DOOR_WORDS.vault} · ${of}`}
      onClick={() => leave?.()}
      render={link}
      size="xs"
      variant="ghost-muted"
    >
      <KeyRound aria-hidden="true" />
      {PLACE_DOOR_WORDS.vault}
    </Button>
  );
}

const READING = <Loading className="flex h-5 items-center" label="Reading" quiet shape="line" />;

function PlaceApps({ groupId, place }: { readonly groupId: string; readonly place: PlaceCopy }) {
  const sites = usePlaceSites(groupId, place.id);
  return (
    <AppCopy
      end={
        // A place on Git, or none read yet, has no vault here.
        sites === undefined ? undefined : (
          <VaultPress
            link={<PlacePageLink groupId={groupId} place={place.id} sub="vault" />}
            of={place.name}
          />
        )
      }
      name={place.name}
      parts={sites?.changed ?? []}
      place={place.production ? "production" : "stage"}
      stands={place.stands ?? READING}
    />
  );
}

function MateApps({
  groupId,
  mate,
  alone,
}: {
  readonly groupId: string;
  readonly mate: MateCopy;
  readonly alone: boolean;
}) {
  const read = useMateMainPreview(groupId, mate.projectId);
  const project = useProjectName(groupId);
  const parts = read.sites?.changed ?? [];
  const reading = read.standing === "reading";
  if (!alone && !reading && listedApps(parts).length === 0) return null;
  const name = MAIN_PREVIEW_WORDS.title(read.name === "" ? mate.name : read.name);
  return (
    <AppCopy
      end={
        // A colleague's vault is theirs.
        mate.mine ? (
          <VaultPress
            link={<MatePageLink groupId={groupId} mate={mate.key} sub="vault" />}
            of={name}
          />
        ) : undefined
      }
      name={name}
      parts={parts}
      place={read.sites?.place ?? "main"}
      stands={reading ? READING : standingLine(read, project)}
    />
  );
}
