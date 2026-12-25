/** The fields a person puts on a page by hand (`putField`), as the tools and a condition offer them. */
import {
  ChevronsUpDownIcon,
  CircleDotIcon,
  RectangleHorizontalIcon,
  SquareCheckIcon,
  TextCursorInputIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import { actById, runAct } from "./canvasActs";
import { FIELD_KINDS, putField, type FieldKind } from "./putField";
import { Tip } from "./Tip";

const FIELD_ICONS: Readonly<Record<FieldKind, ComponentType<{ "aria-hidden"?: boolean }>>> = {
  text: TextCursorInputIcon,
  check: SquareCheckIcon,
  choice: CircleDotIcon,
  list: ChevronsUpDownIcon,
  button: RectangleHorizontalIcon,
};

/**
 * The five kinds of field, each put at once where the selection is (`putField`); `keep`: the
 * selection stays. Their names and whether they can go now are their acts'.
 */
export function FieldMenuItems({ keep = false }: { readonly keep?: boolean }) {
  const store = useDesignSessionStore();
  const can = useDesignSession((s) => actById("field-text")?.can(s) ?? false);
  return FIELD_KINDS.map((kind) => {
    const act = actById(`field-${kind}`);
    const Icon = FIELD_ICONS[kind];
    return act ? (
      <MenuItem
        disabled={!can}
        key={kind}
        onClick={() => (keep ? putField(store, kind, true) : runAct(store, act, {}))}
      >
        <Icon aria-hidden />
        {act.name}
      </MenuItem>
    ) : null;
  });
}

/** A field on the page, what a condition waits on: one press opens the five kinds. */
export function FieldPress() {
  return (
    <Menu>
      <Tip label="Field">
        <MenuTrigger render={<Button aria-label="Field" size="icon-sm" variant="ghost" />}>
          <TextCursorInputIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup align="center" side="top">
        <FieldMenuItems />
      </MenuPopup>
    </Menu>
  );
}
