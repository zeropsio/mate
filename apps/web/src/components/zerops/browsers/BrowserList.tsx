import { SettingsLines } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import type { useBrowsers } from "~/zerops/browsers";
import { useNowMs } from "~/zerops/useNowMs";
import { browserRows } from "./browserDisplay";
import { BrowserRow } from "./BrowserRow";

export function BrowserList({
  page,
  windowOnly,
  overdue = false,
}: {
  readonly page: ReturnType<typeof useBrowsers>;
  readonly windowOnly: boolean;
  readonly overdue?: boolean;
}) {
  const now = useNowMs();
  const rows = browserRows(page);
  if (page.failure || overdue || (!page.reading && !page.empty && rows.length === 0))
    return (
      <Failure
        size="page"
        cause={page.failure ?? "Couldn't read your browsers."}
        action={
          <Button variant="secondary" onClick={page.again}>
            Try again
          </Button>
        }
      />
    );
  if (!page.reading && page.empty)
    return (
      <EmptyState size="row">Mate can't recognize this browser, so it isn't listed.</EmptyState>
    );
  if (rows.length === 0) return <Loading shape="area" height={168} label="Reading your browsers" />;
  return (
    <SettingsLines>
      {rows.map((row) => (
        <BrowserRow key={row.id} row={row} reader={page} now={now} windowOnly={windowOnly} />
      ))}
    </SettingsLines>
  );
}
