/**
 * The zoom menu's rows for how the view shows: the rulers and the layout guides, ticked while they
 * show, and whether every page near the view moves, each keyed as its act is.
 */
import { MenuCheckboxItem, MenuSeparator, MenuShortcut } from "~/components/ui/menu";

import { useActs } from "../canvasHand";
import { pagesMovePreference } from "../../designPreferences";
import { layoutGuidesShown, rulersShown, useLayoutGuidesShown, useRulersShown } from "./aidsShown";

export function ViewItems() {
  const actById = useActs();
  const rulers = useRulersShown();
  const guides = useLayoutGuidesShown();
  const [pagesMove, setPagesMove] = pagesMovePreference.useValue();
  const row = (id: string, checked: boolean, toggle: () => void) => {
    const act = actById(id);
    return act === undefined ? null : (
      <MenuCheckboxItem checked={checked} closeOnClick={false} onCheckedChange={toggle}>
        <span className="flex items-center gap-4">
          {act.name}
          {act.keys ? <MenuShortcut>{act.keys}</MenuShortcut> : null}
        </span>
      </MenuCheckboxItem>
    );
  };
  return (
    <>
      <MenuSeparator />
      {row("rulers", rulers, rulersShown.toggle)}
      {row("layout-guides", guides, layoutGuidesShown.toggle)}
      {row("pages-move", pagesMove, () => setPagesMove(!pagesMove))}
    </>
  );
}
