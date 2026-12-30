/** The project's own settings as a page under it (`?tab=settings`). */
import type { ComponentProps } from "react";

import { PageBody } from "~/components/ui/page";

import { GeneralSection } from "./GeneralSection";
import { backToProject, PageTop } from "./PageTop";

export function ProjectSettingsPage(props: ComponentProps<typeof GeneralSection>) {
  return (
    <PageBody data-zerops-surface="project-settings-page">
      <PageTop back={backToProject(props.groupId)} name="Project settings" />
      <GeneralSection {...props} />
    </PageBody>
  );
}
