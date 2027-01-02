/** A project's public links, a page under it: its links as read (`useLinksPage`), and their presses. */
import { LinksHelp } from "~/components/zerops/project/projectHelp";
import { PageBody } from "~/components/ui/page";
import { useLinksPage } from "~/zerops/useAppLinks";

import { backToProject, PageTop } from "../PageTop";
import { LinksView } from "./LinksView";

export function LinksSection({ groupId }: { readonly groupId: string }) {
  const links = useLinksPage(groupId);
  return (
    <PageBody>
      <PageTop back={backToProject(groupId)} help={<LinksHelp />} name="Public links" />
      <LinksView
        onAgain={links.again}
        onExtend={links.extend}
        onTurnOff={links.turnOff}
        view={links.view}
      />
    </PageBody>
  );
}
