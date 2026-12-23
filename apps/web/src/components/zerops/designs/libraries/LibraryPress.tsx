/**
 * Choosing a design's library, and offering the design as one: the press at the head of the
 * Components page. The line over the canvas says when the library it uses is gone.
 */
import { LibraryBigIcon } from "lucide-react";
import { createContext, use } from "react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { libraryStanding, type LibraryChoice } from "./library.logic";

/** The project's designs this one may use as its library; the panel provides them from its list. */
export const DesignLibrariesContext = createContext<ReadonlyArray<LibraryChoice>>([]);

const NONE = "";

/** What the press says: the library in use by its name, its being gone, or the way to choose one. */
export function useLibraryWords(): string {
  const standing = useDesignSession(useShallow(libraryStanding));
  return standing.kind === "none"
    ? "Use a library"
    : standing.kind === "gone"
      ? `${standing.name} is gone`
      : `Library: ${standing.name}`;
}

/** The menu's rows: which library, or none; and offering this design as one. */
export function LibraryMenuItems() {
  const store = useDesignSessionStore();
  const choices = use(DesignLibrariesContext);
  const chosen = useDesignSession((s) => s.manifest.library);
  const isLibrary = useDesignSession((s) => s.manifest.isLibrary);
  const standing = useDesignSession(useShallow(libraryStanding));
  // A library it uses stays listed even when the project no longer offers it, so it can be left.
  const listed =
    chosen === null || choices.some((choice) => choice.folder === chosen)
      ? choices
      : [...choices, { folder: chosen, name: standing.kind === "none" ? chosen : standing.name }];
  const choose = (folder: string) =>
    store.getState().changeManifest((manifest) => ({
      ...manifest,
      library: folder === NONE ? null : folder,
    }));
  return (
    <>
      <MenuGroup>
        <MenuGroupLabel>Components and variables from</MenuGroupLabel>
        <MenuRadioGroup
          onValueChange={(value) => choose(typeof value === "string" ? value : NONE)}
          value={chosen ?? NONE}
        >
          <MenuRadioItem value={NONE}>No library</MenuRadioItem>
          {listed.map((choice) => (
            <MenuRadioItem key={choice.folder} value={choice.folder}>
              {choice.name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        {listed.length === 0 ? (
          <MenuItem disabled>No other design of the project is a library yet</MenuItem>
        ) : null}
      </MenuGroup>
      <MenuSeparator />
      <MenuItem
        onClick={() =>
          store.getState().changeManifest((manifest) => ({ ...manifest, isLibrary: !isLibrary }))
        }
      >
        {isLibrary ? "Stop offering it as a library" : "Make this design a library"}
      </MenuItem>
    </>
  );
}

export function LibraryPress() {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const label = useLibraryWords();
  return (
    <Menu>
      <MenuTrigger
        disabled={!mayEdit}
        render={<Button className="w-full" size="xs" variant="secondary" />}
      >
        <LibraryBigIcon />
        {label}
      </MenuTrigger>
      <MenuPopup align="start">
        <LibraryMenuItems />
      </MenuPopup>
    </Menu>
  );
}

/** Over the canvas while the library it uses is gone: its screens draw, its components as placeholders. */
export function LibraryGone() {
  const store = useDesignSessionStore();
  const standing = useDesignSession(useShallow(libraryStanding));
  const mayEdit = useDesignSession((s) => s.mayEdit);
  if (standing.kind !== "gone") return null;
  return (
    <Toolbar aria-label="Its library" size="stage">
      <Tooltip>
        <TooltipTrigger render={<span className="flex h-7 items-center ps-2 whitespace-nowrap" />}>
          <Text variant="note">{`Its library, ${standing.name}, is gone`}</Text>
        </TooltipTrigger>
        <TooltipPopup side="bottom">Its components stand as placeholders.</TooltipPopup>
      </Tooltip>
      {mayEdit ? (
        <Button
          onClick={() =>
            store.getState().changeManifest((manifest) => ({ ...manifest, library: null }))
          }
          size="sm"
          variant="ghost-muted"
        >
          Stop using it
        </Button>
      ) : null}
    </Toolbar>
  );
}
