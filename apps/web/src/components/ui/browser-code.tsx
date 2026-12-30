import { Text } from "./text";

/** The six digits both browsers compare, in two groups with the same width. */
export function BrowserCode({ code }: { readonly code: string }) {
  return (
    <Text variant="title" className="block whitespace-nowrap tabular-nums">
      {code.slice(0, 3)} {code.slice(3)}
    </Text>
  );
}
