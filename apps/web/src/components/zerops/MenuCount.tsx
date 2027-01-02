import { Text } from "../ui/text";

/** How many wait behind a menu's row, at its end; none counted, nothing drawn. */
export function MenuCount({ count }: { readonly count: number }) {
  return count === 0 ? null : (
    <Text className="flex-1 ps-3 text-end tabular-nums" render={<span />} variant="meta">
      {count}
    </Text>
  );
}
