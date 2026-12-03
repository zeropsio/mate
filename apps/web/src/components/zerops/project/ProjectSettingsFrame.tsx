import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import { SectionHeader } from "~/components/ui/section";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { PageTrail, usePageTrail } from "../system";
import {
  projectSettingsSections,
  type ProjectSettingsSection,
  type SettingsAttention,
} from "./projectSettings.logic";

export function ProjectSettingsFrame({
  groupId,
  name,
  section,
  attention,
  children,
}: {
  readonly groupId: string;
  readonly name: string | undefined;
  readonly section: ProjectSettingsSection;
  readonly attention: SettingsAttention;
  readonly children: ReactNode;
}) {
  const navigate = useNavigate();
  const trail = usePageTrail({ project: { groupId, name } });
  const sections = projectSettingsSections(attention);
  return (
    <div className="grid min-w-0 gap-6" data-zerops-surface="project-settings">
      <PageHeader
        actions={
          <Button
            render={<Link params={{ groupId }} to="/group/$groupId/board" />}
            size="sm"
            variant="secondary"
          >
            Back to Board
          </Button>
        }
        title="Settings"
        trail={<PageTrail trail={trail} />}
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 min-[821px]:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Project settings" className="hidden gap-1 min-[821px]:grid">
          {sections.map((item) => (
            <Button
              className="min-w-0 justify-start gap-1.5 whitespace-normal text-start"
              key={item.id}
              render={
                <Link
                  aria-current={section === item.id ? "page" : undefined}
                  hash=""
                  params={{ groupId }}
                  search={{ setup: item.id }}
                  to="/group/$groupId/flow"
                />
              }
              variant={section === item.id ? "secondary" : "ghost"}
            >
              {item.label}
              {item.attention ? <Badge aria-label="Needs attention" dot tone="warning" /> : null}
            </Button>
          ))}
        </nav>
        <div className="min-[821px]:hidden">
          <Select
            items={sections.map(({ id, label, attention }) => ({
              value: id,
              label: attention ? `${label} · Needs attention` : label,
            }))}
            onValueChange={(setup) => {
              if (setup === null) return;
              void navigate({
                hash: "",
                params: { groupId },
                search: { setup },
                to: "/group/$groupId/flow",
              });
            }}
            value={section}
          >
            <SelectTrigger aria-label="Project settings section">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {sections.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                  {item.attention ? " · Needs attention" : null}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <section
          aria-labelledby="project-settings-section"
          className="grid min-w-0 grid-cols-1 gap-4"
          data-settings-section={section}
          key={section}
        >
          <SectionHeader
            id="project-settings-section"
            title={sections.find(({ id }) => id === section)?.label}
          />
          {children}
        </section>
      </div>
    </div>
  );
}
