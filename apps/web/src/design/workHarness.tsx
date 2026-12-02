import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { PageHeader } from "~/components/ui/page-header";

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

  return (
    <main className="mx-auto max-w-6xl px-6 py-8" data-kit-state={state}>
      <PageHeader
        title="Work states"
        count={links.length || undefined}
        line={`not built yet: ${state}`}
      />
      {links.length > 0 && (
        <nav className="mt-4" aria-label="Planned states">
          <ul className="grid gap-x-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {links.map(({ id, href }) => (
              <li key={id}>
                <Button
                  render={<a href={href} />}
                  aria-current={id === state ? "page" : undefined}
                  variant="link"
                  size="sm"
                >
                  {id}
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </main>
  );
}
