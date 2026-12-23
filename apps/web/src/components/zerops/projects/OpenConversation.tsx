import { Button } from "../../ui/button";
import { Skeleton } from "../../ui/skeleton";

/** The way to the conversation: while it is read, and where the row cannot hold the answer. */
export function OpenConversation({
  onOpen,
  reading,
}: {
  readonly onOpen: () => void;
  /** What is still being read, its place drawn meanwhile. */
  readonly reading?: string | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      {reading === undefined ? null : (
        <Skeleton aria-label={reading} className="h-24 w-full" role="status" />
      )}
      <Button onClick={onOpen} size="sm" variant="secondary">
        Open its conversation
      </Button>
    </div>
  );
}
