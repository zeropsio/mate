import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";

export function WorkEmptyLine({
  words,
  reading,
  readFailed,
}: {
  readonly words: string;
  readonly reading?: boolean | undefined;
  readonly readFailed?: boolean | undefined;
}) {
  if (readFailed) return null;
  if (reading) return <Loading label="Work" shape="lines" />;
  return (
    <EmptyState size="line">
      <span className="flex items-center gap-2">
        <Dot hollow />
        {words}
      </span>
    </EmptyState>
  );
}
