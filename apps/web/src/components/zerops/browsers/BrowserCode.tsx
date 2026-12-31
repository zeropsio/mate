import { Text } from "~/components/ui/text";

/** The six digits a person compares in two browsers, in two groups of the same width. */
export function BrowserCode({ code }: { readonly code: string }) {
  return (
    <div className="whitespace-nowrap tabular-nums">
      <Text variant="title">
        {code.slice(0, 3)} {code.slice(3)}
      </Text>
    </div>
  );
}
