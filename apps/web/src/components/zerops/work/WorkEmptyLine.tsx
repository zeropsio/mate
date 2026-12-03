import { Dot } from "~/components/ui/dot";
import { EmptyState } from "~/components/ui/empty";

export function WorkEmptyLine({ words }: { readonly words: string }) {
  return (
    <EmptyState size="line">
      <span className="flex items-center gap-2">
        <Dot hollow />
        {words}
      </span>
    </EmptyState>
  );
}
