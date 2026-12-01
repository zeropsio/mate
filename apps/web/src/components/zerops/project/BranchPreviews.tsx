/**
 * Previews: the project's Mates that have a preview — an address their work answers at, or a
 * Preview build under way or failed — read as the Sites panel reads them (`useSitesSections`).
 * *All* or *Mine* (the viewer's own Mates) where colleagues' Mates are among them.
 * Draws nothing until the menu has drawn the project, and nothing where no Mate has a preview.
 */
import { CheckIcon, CopyIcon, GitBranchIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { LogoTile } from "~/components/ui/logo-tile";
import { Text } from "~/components/ui/text";
import { RealName } from "~/components/ui/real-name";
import { Skeleton } from "~/components/ui/skeleton";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";

import { MateOwnerMark } from "../MateOwnerMark";
import { MateFace, StepGlyph } from "../primitives";
import { useProjectSitesOfGroup } from "../projectPartsShown";
import type { SitesSection, SitesService } from "../SidebarProjectSites.logic";
import { ownerMark } from "../SidebarMateRow.logic";
import { useSitesSections, ZeropsDoor, type SitesMate } from "../SidebarProjectSites";
import { AddressLink, ManageAddresses, PlaceRow, StatusView } from "./PlaceRow";
import type { PreviewsShown, PublishStatus } from "./publishing.logic";

export function BranchPreviews({ groupId }: { readonly groupId: string }) {
  const sites = useProjectSitesOfGroup(groupId);
  if (sites === undefined || sites.mates.length === 0) return null;
  return <Previews groupId={groupId} mates={sites.mates} />;
}

function Previews({
  groupId,
  mates,
}: {
  readonly groupId: string;
  readonly mates: ReadonlyArray<SitesMate>;
}) {
  const [openedAt] = useState(Date.now);
  const [shown, setShown] = useState<PreviewsShown>("all");
  const { sections } = useSitesSections({
    groupId,
    production: undefined,
    stages: undefined,
    mates,
    line: undefined,
    openedAt,
  });
  const sectionOf = (projectId: string) =>
    sections.find(
      (section): section is Extract<SitesSection, { kind: "mate" }> =>
        section.kind === "mate" && section.projectId === projectId,
    );
  // Only Mates with a preview: one still being read keeps its row until it is known.
  const previewing = mates.filter((mate) => {
    const section = sectionOf(mate.candidate.project.id);
    return section === undefined || section.links === undefined || hasPreview(section);
  });
  const mine = (mate: SitesMate) => mate.owner === undefined || mate.owner.isViewer;
  const colleagues = previewing.some((mate) => !mine(mate));
  const listed = shown === "mine" ? previewing.filter(mine) : previewing;
  if (previewing.length === 0) return null;
  return (
    <Card className="overflow-hidden" data-zerops-surface="project-branch-previews">
      <div className="flex min-h-14 items-center gap-3 p-3">
        <LogoTile ground="flat">
          <GitBranchIcon />
        </LogoTile>
        <Text className="flex-1" variant="heading">
          Previews
        </Text>
        {colleagues ? (
          <ToggleGroup
            aria-label="Whose previews"
            onValueChange={(value) => {
              const next = value[0];
              if (next === "all" || next === "mine") setShown(next);
            }}
            value={[shown]}
            variant="segmented"
          >
            <Toggle value="all">All</Toggle>
            <Toggle value="mine">Mine</Toggle>
          </ToggleGroup>
        ) : null}
      </div>
      {listed.length === 0 ? (
        <p className="border-t px-4 py-3 text-line text-muted-foreground">
          None of your Mates has a preview yet.
        </p>
      ) : (
        // 4 px more under the last row than the rows keep between them.
        <div className="pb-1">
          <List>
            {listed.map((mate) => (
              <MatePreviews
                groupId={groupId}
                key={mate.candidate.project.id}
                mate={mate}
                section={sectionOf(mate.candidate.project.id)}
              />
            ))}
          </List>
        </div>
      )}
    </Card>
  );
}

/**
 * One Mate's row: its face and name (and whose); each address as the Sites list names it (Draft,
 * Preview, a service) with a build under way or failed beside it; then its Zerops door and its
 * addresses' settings.
 */
function MatePreviews({
  mate,
  section,
  groupId,
}: {
  readonly mate: SitesMate;
  readonly section: Extract<SitesSection, { kind: "mate" }> | undefined;
  readonly groupId: string;
}) {
  const projectId = mate.candidate.project.id;
  const mark = mate.owner === undefined || mate.owner.isViewer ? undefined : ownerMark(mate.owner);
  const owner = mate.owner === undefined || mate.owner.isViewer ? undefined : mate.owner.called;
  const lines = section === undefined ? [] : previewLines(section);
  // A Mate whose addresses are not read yet holds its lines' room.
  const reading = section !== undefined && section.links === undefined && lines.length === 0;
  return (
    <div data-zerops-preview-mate={projectId}>
      <PlaceRow
        actions={
          <>
            <ZeropsDoor name={mate.name} projectId={projectId} />
            <ManageAddresses
              groupId={groupId}
              name={mate.name}
              projectId={projectId}
              variant="ghost-muted"
            />
          </>
        }
        address={
          reading ? (
            <Skeleton className="h-4 w-56" />
          ) : (
            <span className={"flex min-w-0 flex-col"}>
              {lines.map((line) => (
                // Each line as tall as the row's first, so several grow down from the top.
                <span className="group/line flex h-8 min-w-0 items-center gap-2" key={line.key}>
                  <Text className="shrink-0" variant="remark">
                    <RealName>{line.label}</RealName>
                  </Text>
                  {line.url === undefined ? (
                    <Text truncate variant="remark">
                      {line.why?.replace(/\.$/u, "")}
                    </Text>
                  ) : (
                    <PreviewAddress url={line.url} />
                  )}
                  {line.status === undefined ? null : (
                    <span className="ms-2 flex shrink-0 items-center">
                      {line.status.busy === true ? (
                        // A build under way wears the Sites list's mark for it.
                        <span className="inline-flex items-center gap-1.5 text-line text-foreground">
                          <StepGlyph state="running" />
                          {line.status.text}
                        </span>
                      ) : (
                        <StatusView status={line.status} />
                      )}
                    </span>
                  )}
                </span>
              ))}
            </span>
          )
        }
        groupId={groupId}
        lead={
          // Centred in the header icon's 32 px, so faces stand under it.
          <span className="relative mx-1 inline-flex size-6 shrink-0">
            <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint ?? "slate"} />
            {mark === undefined ? null : (
              <MateOwnerMark
                className="top-auto -right-1 -bottom-1 left-auto size-3.5 text-5xs ring-2 ring-card"
                seat={{ kind: "person", mark }}
              />
            )}
          </span>
        }
        name={
          <>
            {mate.name}
            {owner === undefined ? null : (
              <span className="font-normal text-muted-foreground">
                {" · "}
                <RealName>{owner}</RealName>'s
              </span>
            )}
          </>
        }
        projectId={undefined}
        top
      />
    </div>
  );
}

/** A Mate has a preview where it has an address or a Preview build to say. */
function hasPreview(section: Extract<SitesSection, { kind: "mate" }>): boolean {
  return previewLines(section).some((line) => line.url !== undefined || line.status !== undefined);
}

interface PreviewLine {
  readonly key: string;
  readonly why: string | undefined;
  readonly label: string;
  readonly url: string | undefined;
  readonly status: PublishStatus | undefined;
}

/** A Mate's addresses as its row says them: its parts' services, then its other addresses. */
function previewLines(
  section: Extract<SitesSection, { kind: "mate" }>,
): ReadonlyArray<PreviewLine> {
  const services = section.services.flatMap((service): ReadonlyArray<PreviewLine> =>
    service.kind === "running-version"
      ? []
      : [
          {
            key: service.key,
            why: service.why,
            label: service.label,
            url: service.url,
            status: serviceStatus(service),
          },
        ],
  );
  const links = (section.links ?? []).map((link): PreviewLine => ({
    key: link.key,
    why: undefined,
    label: link.service,
    url: link.url,
    status: undefined,
  }));
  return [...services, ...links];
}

/** A Preview's build: under way, or failed where its last build did not pass; else nothing. */
function serviceStatus(service: SitesService): PublishStatus | undefined {
  if (service.kind === "preview") {
    const state = service.progress?.state;
    if (state === "queued" || state === "building")
      return { tone: "info", text: "Building…", busy: true };
    if (service.standing.kind === "unpassed") return { tone: "warning", text: "Build failed" };
  }
  return undefined;
}

/**
 * A preview's address in its line's secondary ink: its arrow and its copy press stand only while
 * the pointer is on the line (or the keyboard on them; always on a touch screen), so a list of
 * addresses reads quietly.
 */
function PreviewAddress({ url }: { readonly url: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "address" });
  // What shows only on hover stands in a wrapper of its own: the link and the button keep their looks.
  const onHover =
    "opacity-0 transition-opacity group-hover/line:opacity-100 group-focus-within/line:opacity-100 pointer-coarse:opacity-100";
  return (
    <span className="flex min-w-0 items-center gap-0.5">
      <span className="flex min-w-0 [&_svg]:opacity-0 [&_svg]:transition-opacity group-hover/line:[&_svg]:opacity-100 group-focus-within/line:[&_svg]:opacity-100 pointer-coarse:[&_svg]:opacity-100">
        <AddressLink url={url} />
      </span>
      <span className={`relative z-10 flex shrink-0 ${onHover}`}>
        <Button
          aria-label="Copy address"
          onClick={() => {
            copyToClipboard(url, undefined);
          }}
          size="icon-xs"
          variant="ghost-muted"
        >
          {isCopied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
        </Button>
      </span>
    </span>
  );
}
