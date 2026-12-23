/**
 * Asking the Mate: the canvas's one solid press, always in the same seat at the tools' end. The
 * press asks about what is in hand; the small press beside it lists what else can be asked of the
 * Mate about it: versions, its phone page.
 */
import { ChevronUpIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Group, GroupSeparator } from "~/components/ui/group";
import { Menu, MenuItem, MenuPopup, MenuShortcut, MenuTrigger } from "~/components/ui/menu";

import type { PreparedAsk } from "../asks";
import { useDesignSession } from "../designSession";
import { ASK_KEYS } from "../panel/designPointing";
import type { PhonePageAsk } from "../versions/usePhonePage";
import type { SubagentModel } from "../versions/versionModels";
import { VersionsAsk, versionedScreen } from "../versions/VersionsAsk";
import { Tip } from "./Tip";

export function AskPress({
  mate,
  models,
  onAsk,
  phone,
}: {
  readonly mate: string;
  /** The models the agent behind the composer can start a subagent on; null: it cannot pick one. */
  readonly models: ReadonlyArray<SubagentModel> | null;
  readonly onAsk: (ask?: PreparedAsk, about?: undefined, how?: { readonly send: true }) => void;
  readonly phone: PhonePageAsk | null;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [versions, setVersions] = useState(false);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const selected = useDesignSession((s) => s.selection.kind !== "none");
  const versioned = useDesignSession((s) => {
    const screen = versionedScreen(s);
    return screen === null ? null : s.screenName(screen);
  });
  return (
    <>
      <Group ref={setAnchor}>
        <Tip keys={ASK_KEYS} label={selected ? "About what is selected" : "About this design"}>
          <Button onClick={() => onAsk()} size="xs" variant="primary">
            {`Ask ${mate}`}
          </Button>
        </Tip>
        <GroupSeparator />
        <Menu>
          <Tip label={`More to ask ${mate}`}>
            <MenuTrigger
              render={<Button aria-label={`More to ask ${mate}`} size="xs" variant="primary" />}
            >
              {/* Under a finger the press is a whole target wide, beside Ask and never over it. */}
              <span className="flex pointer-coarse:px-2.5">
                <ChevronUpIcon aria-hidden />
              </span>
            </MenuTrigger>
          </Tip>
          <MenuPopup align="end" side="top">
            <MenuItem onClick={() => onAsk()}>
              {selected ? "About what is selected" : "About this design"}
              <MenuShortcut>{ASK_KEYS}</MenuShortcut>
            </MenuItem>
            {mayEdit ? (
              <MenuItem onClick={() => setVersions(true)}>
                {versioned === null ? "Your next ask in versions…" : `Versions of ${versioned}…`}
              </MenuItem>
            ) : null}
            {phone ? <MenuItem onClick={phone.ask}>{phone.words}</MenuItem> : null}
          </MenuPopup>
        </Menu>
      </Group>
      <VersionsAsk
        anchor={anchor}
        mate={mate}
        models={models}
        onAsk={(ask, send) => onAsk(ask, undefined, send ? { send: true } : undefined)}
        onOpenChange={setVersions}
        open={versions}
      />
    </>
  );
}
