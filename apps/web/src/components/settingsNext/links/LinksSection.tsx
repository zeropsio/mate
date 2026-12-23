/** A project's Links page: its public links as read (`useLinksPage`), and their presses. */
import { useLinksPage } from "~/zerops/useAppLinks";

import { LinksView } from "./LinksView";

export function LinksSection({ groupId }: { readonly groupId: string }) {
  const links = useLinksPage(groupId);
  return (
    <LinksView
      onAgain={links.again}
      onExtend={links.extend}
      onTurnOff={links.turnOff}
      view={links.view}
    />
  );
}
