import { Text } from "~/components/ui/text";

/** Above a site's frame, the version and its standing stay legible as the title shrinks. */
export function AddressVersionWords({ line }: { readonly line: ReadonlyArray<string> }) {
  const [place, title, ...details] = line;
  const standing = details.join(" · ");
  return (
    <Text
      className="flex min-w-0 flex-1 items-baseline overflow-hidden whitespace-pre"
      data-address-version-line=""
      title={line.join(" · ")}
      variant="meta"
    >
      <span className="shrink-0">{place}</span>
      {title ? (
        <span className="min-w-0 overflow-hidden text-ellipsis">{` · ${title}`}</span>
      ) : null}
      {standing ? <span className="shrink-0">{` · ${standing}`}</span> : null}
    </Text>
  );
}
