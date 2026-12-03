import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { PageTrail, usePageTrail, type Crumb } from "../system";
import {
  DEFAULT_PROJECT_SETTINGS_SECTION,
  projectSettingsSections,
  type ProjectSettingsSection,
  type SettingsAttention,
} from "./projectSettings.logic";

export function ProjectSettingsFrame({
  groupId,
  name,
  section,
  item,
  attention,
  entryNotice,
  mates,
  selectedMate,
  summary,
  children,
}: {
  readonly groupId: string;
  readonly name: string | undefined;
  readonly section: ProjectSettingsSection | undefined;
  readonly item?: string | undefined;
  readonly attention: SettingsAttention;
  readonly entryNotice?: ReactNode;
  readonly mates?: ReadonlyArray<{ readonly projectId: string; readonly name: string }> | undefined;
  readonly selectedMate?: string | undefined;
  readonly summary?: Parameters<typeof projectSettingsSections>[1];
  readonly children: (section: ProjectSettingsSection) => ReactNode;
}) {
  const navigate = useNavigate();
  const narrow = useMediaQuery("(width < 821px)");
  const projectTrail = usePageTrail({ project: { groupId, name }, here: "Settings" });
  const sections = projectSettingsSections(attention, summary);
  const activeId = section ?? (narrow ? undefined : DEFAULT_PROJECT_SETTINGS_SECTION);
  const active = sections.find(({ id }) => id === activeId);
  const sectionLocation = (search: { setup?: ProjectSettingsSection; mate?: string } = {}) =>
    ({
      hash: "",
      params: { groupId },
      search,
      to: "/group/$groupId/flow",
    }) as const;
  const trail: ReadonlyArray<Crumb> =
    section === undefined || active === undefined
      ? projectTrail
      : [
          ...projectTrail.filter(({ onClick }) => onClick !== undefined),
          {
            label: "Settings",
            onClick: () => {
              void navigate(sectionLocation());
            },
          },
          {
            label: active.label,
            onClick:
              item === undefined
                ? undefined
                : () => {
                    void navigate(sectionLocation({ setup: active.id }));
                  },
          },
          ...(item === undefined ? [] : [{ label: item }]),
        ];
  const breadcrumb = <PageTrail trail={trail} />;
  return (
    <div className="grid min-w-0 gap-6" data-zerops-surface="project-settings">
      {narrow && item !== undefined ? (
        breadcrumb
      ) : (
        <PageHeader
          actions={
            narrow ? undefined : (
              <Button
                render={<Link params={{ groupId }} to="/group/$groupId/board" />}
                size="sm"
                variant="secondary"
              >
                Back to Board
              </Button>
            )
          }
          title={narrow ? (active?.label ?? "Settings") : "Settings"}
          trail={breadcrumb}
        />
      )}
      <div
        className={cn(
          "grid min-w-0 items-start gap-6",
          narrow ? "grid-cols-1" : "grid-cols-[180px_minmax(0,1fr)]",
        )}
      >
        {narrow ? (
          active === undefined ? (
            (entryNotice ?? (
              <nav aria-label="Project settings">
                <List edges render={<ul />}>
                  {sections.map(({ id, label, summary, attention }) => (
                    <li key={id}>
                      <Row
                        control={
                          <>
                            {attention && (
                              <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                            )}
                            <ChevronRightIcon
                              aria-hidden="true"
                              className="size-4 text-muted-foreground"
                            />
                          </>
                        }
                        line={summary}
                        pressable
                        render={<Link {...sectionLocation({ setup: id })} />}
                        size="sm"
                        title={label}
                      />
                    </li>
                  ))}
                </List>
              </nav>
            ))
          ) : null
        ) : (
          <nav aria-label="Project settings">
            <ul className="grid gap-1">
              {sections.map(({ id, label, attention: marked }) => (
                <li className="grid min-w-0 gap-1" key={id}>
                  <Button
                    className="min-w-0 justify-start gap-1.5 whitespace-normal text-start"
                    render={
                      <Link
                        {...sectionLocation({ setup: id })}
                        aria-current={activeId === id && item === undefined ? "page" : undefined}
                      />
                    }
                    variant={activeId === id ? "secondary" : "ghost"}
                  >
                    {label}
                    {marked && <Badge aria-label="Needs attention" dot role="img" tone="warning" />}
                  </Button>
                  {id === "mates" && activeId === id && mates !== undefined && mates.length > 0 ? (
                    <ul aria-label="Project Mates" className="ms-3 grid gap-1 border-s ps-1.5">
                      {mates.map(({ projectId, name }) => (
                        <li className="min-w-0" key={projectId}>
                          <Button
                            className="w-full min-w-0 justify-start gap-1.5 text-start font-normal"
                            render={
                              <Link
                                {...sectionLocation({ setup: "mates", mate: projectId })}
                                aria-current={projectId === selectedMate ? "page" : undefined}
                                title={name}
                              />
                            }
                            size="sm"
                            variant={projectId === selectedMate ? "secondary" : "ghost"}
                          >
                            <span className="truncate">{name}</span>
                            {attention.mateOperations?.includes(projectId) === true && (
                              <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                            )}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </nav>
        )}
        {active === undefined ? null : (
          <section
            aria-label={active.label}
            className="grid w-full min-w-0 max-w-[720px] grid-cols-1 gap-4"
            data-settings-section={active.id}
            key={active.id}
          >
            {narrow ? null : <SectionHeader title={active.label} />}
            {children(active.id)}
          </section>
        )}
      </div>
    </div>
  );
}
