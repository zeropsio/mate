/**
 * Edit photo in words, beside the picture press at the head of the properties: on every picture
 * the photo editor opens (the act's `can`), and nowhere else. A press is the act's, from any way in.
 */
import { SlidersHorizontalIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

import { actById, runAct } from "../canvas/canvasActs";
import { useDesignSession, useDesignSessionStore } from "../designSession";

export function EditPhoto() {
  const store = useDesignSessionStore();
  const act = actById("picture-photo");
  const can = useDesignSession((s) => act?.can(s) ?? false);
  if (act === undefined || !can) return null;
  return (
    <Button onClick={() => runAct(store, act, {})} size="xs" variant="ghost">
      <SlidersHorizontalIcon aria-hidden />
      {act.name}
    </Button>
  );
}
