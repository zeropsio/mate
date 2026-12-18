/**
 * The one drawing of "you may not create projects", wherever a person meets it: the press, dimmed,
 * and under it who can let them (the owner, 2026-12-18 #1015; the card "A person who may not create
 * projects or add Mates sees the disabled press with who can let them"). The first run's empty list
 * and the New project page draw it alike; only the words around it are their own.
 */
import { PlusIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

export function CreateProjectRefused({ reason }: { readonly reason: string }) {
  const why = useId();
  return (
    <div className="flex flex-col items-center gap-2.5" data-create-project-refused="">
      <Button aria-describedby={why} disabled size="md" type="button" variant="primary">
        <PlusIcon aria-hidden />
        New project
      </Button>
      <Text className="m-0" id={why} render={<p />} variant="description">
        {reason}
      </Text>
    </div>
  );
}
