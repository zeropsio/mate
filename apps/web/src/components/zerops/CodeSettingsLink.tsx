import { useRouter } from "@tanstack/react-router";

import { appBasePath } from "~/basePath";
import { codeTabLocation } from "../settingsNext/settingsNext.logic";
import { InlineButton } from "../ui/button";

/** The project's Code settings, from a card in a conversation that names something to do there. */
export function CodeSettingsLink({
  appId,
  words,
}: {
  readonly appId: string;
  readonly words: string;
}) {
  // Without a router (a design page) it is a plain address; with one, a plain click is the app's own navigation.
  const router = useRouter({ warn: false });
  const at = codeTabLocation(appId);
  const href = `${appBasePath()}/group/${encodeURIComponent(appId)}/settings?tab=code`;
  return (
    <span data-origin-settings="">
      <InlineButton
        className="inline whitespace-normal"
        render={
          <a
            href={href}
            onClick={(event) => {
              if (
                router === undefined ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              void router.navigate(at);
            }}
          />
        }
      >
        {words}
      </InlineButton>
    </span>
  );
}
