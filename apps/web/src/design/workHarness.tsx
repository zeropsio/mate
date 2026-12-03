import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";
import { Text } from "~/components/ui/text";

import type { HarnessSelection } from "./harnessPage";

export type WorkStates = Readonly<Record<string, ReactElement>>;

const modules = import.meta.glob<WorkStates>("/src/design/work/*.states.tsx", {
  eager: true,
  import: "default",
});
const elements = new Map(Object.values(modules).flatMap((states) => Object.entries(states)));

export function renderState({ state, links }: HarnessSelection): ReactElement {
  const element = elements.get(state);
  if (element !== undefined) return element;

  const listed = links.map(({ id, href }) => ({
    id,
    href: id === "harness-empty" || elements.has(id) ? href : undefined,
  }));
  const builtCount = listed.filter(({ href }) => href !== undefined).length;
  const requestedStateListed = listed.some(({ id }) => id === state);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8" data-kit-state={state}>
      <PageHeader
        title="Work states"
        count={listed.length > 0 ? `${builtCount} of ${listed.length} built` : undefined}
        line={requestedStateListed ? undefined : `${state} is not built yet`}
      />
      {listed.length > 0 && (
        <ul
          aria-label="Planned states"
          className="mt-4 grid gap-x-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
        >
          {listed.map(({ id, href }) => (
            <li key={id}>
              {href === undefined ? (
                <Text variant="heading" className="block wrap-anywhere px-2.5 py-1">
                  {id}{" "}
                  <Text variant="meta" className="whitespace-nowrap">
                    not built yet
                  </Text>
                </Text>
              ) : (
                <Button render={<a href={href} />} variant="link" size="sm">
                  {id}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
