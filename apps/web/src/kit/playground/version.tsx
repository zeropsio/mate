import { Version } from "~/components/ui/version";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "version",
  name: "Version",
  imports: 'import { Version } from "~/components/ui/version";',
  controls: {
    tag: { kind: "enum", options: ["v0.1.4", "v1.0.7", "v12.3.0-rc.1"], note: "a release's tag" },
  },
  initial: { tag: "v0.1.4" },
  render: ({ tag }) => <Version>{tag}</Version>,
  jsx: ({ tag }) => jsxElement("Version", {}, tag),
  usage: {
    do: ["Name what a place runs or a release is, before the change it brought."],
    dont: ["Show a Stage's commit hash as a word for a person.", "Bold or colour it by hand."],
  },
});
