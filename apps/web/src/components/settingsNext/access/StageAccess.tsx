import type { SettingsAccessRead } from "@t3tools/client-runtime/data";
import { ChevronDownIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";

const repositoryAccess = {
  public: "Anyone can read this repository.",
  internal: "The Git host marks this repository as internal.",
  unsupported: "This Git host doesn’t provide a reader list to HQ.",
  unavailable: "HQ couldn’t read this repository’s access.",
  too_many: "The repository has too many readers for HQ to list here.",
} as const;

export function StageAccess({
  label,
  access,
  expandable,
}: {
  readonly label: string;
  readonly expandable: boolean;
  readonly access: SettingsAccessRead["stages"][string];
}) {
  if (access?.state === "failed") return <Failure cause={access.words} size="line" />;
  if (access?.state !== "known") return null;
  const details =
    access.repositories.length === 0 ? (
      <Text render={<p />} variant="remark">
        No repositories attached.
      </Text>
    ) : (
      <ul className="grid gap-2 py-2">
        {access.repositories.map(({ repo, access, readers }) => (
          <li className="grid gap-0.5" key={repo}>
            <Text variant="heading">{repo}</Text>
            <Text className="break-words" variant="remark">
              {access === "listed"
                ? readers.length === 0
                  ? "No readers listed."
                  : readers.join(", ")
                : repositoryAccess[access]}
            </Text>
          </li>
        ))}
      </ul>
    );
  if (!expandable)
    return (
      <div>
        <Text render={<p />} variant="heading">
          Repository access · {label}
        </Text>
        {details}
      </div>
    );
  return (
    <Collapsible>
      <CollapsibleTrigger className="group" render={<Button size="sm" variant="secondary" />}>
        Repository access · {label}
        <ChevronDownIcon aria-hidden="true" className="group-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>{details}</CollapsiblePanel>
    </Collapsible>
  );
}
