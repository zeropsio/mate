/**
 * What the menu's list goes by, beside whose Mates it shows: one icon on the toggle's own ground,
 * its orders in a menu. The same choice as Settings' *Mates by* and the projects page's order
 * (`projectOrderPreference.ts`).
 */
import { ArrowDownWideNarrowIcon } from "lucide-react";

import { useMatesBy } from "~/zerops/projectOrderPreference";

import { Button } from "../ui/button";
import {
  Menu,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const ORDER_LABEL = "Mates by";

export function SidebarOrderButton() {
  const { value: order, options, choose } = useMatesBy();
  const now = options.find(({ value }) => value === order)?.label;
  const words = now === undefined ? ORDER_LABEL : `${ORDER_LABEL}: ${now}`;
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  aria-label={words}
                  data-zerops-surface="sidebar-order"
                  size="icon-sm"
                  variant="track"
                />
              }
            />
          }
        >
          <ArrowDownWideNarrowIcon aria-hidden="true" className="size-4" />
        </TooltipTrigger>
        <TooltipPopup side="bottom">{words}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end">
        <MenuRadioGroup
          onValueChange={(value) => {
            const picked = options.find((option) => option.value === value);
            if (picked !== undefined) choose(picked.value);
          }}
          value={order}
        >
          <MenuGroupLabel>{ORDER_LABEL}</MenuGroupLabel>
          {options.map(({ value, label }) => (
            <MenuRadioItem closeOnClick key={value} value={value} variant="check">
              {label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
