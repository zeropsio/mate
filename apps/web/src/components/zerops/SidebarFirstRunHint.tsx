import { EmptyState } from "../ui/empty";

/**
 * The menu at an account's first run (`useAccountFirstRun`): nothing to list yet, said in one quiet
 * line where the first project will stand. Words, never grey bars: rows in grey read as rows still
 * loading.
 */
export function SidebarFirstRunHint() {
  return (
    <div className="mt-1 px-2.5" data-zerops-surface="sidebar-first-run">
      <EmptyState size="row">You don't have any projects</EmptyState>
    </div>
  );
}
