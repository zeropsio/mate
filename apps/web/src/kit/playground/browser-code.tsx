import { BrowserCode } from "~/components/ui/browser-code";
import { definePlayground, jsxElement } from "../kitPlayground";
export default definePlayground({
  section: "browser-code",
  name: "BrowserCode",
  imports: 'import { BrowserCode } from "~/components/ui/browser-code";',
  controls: { code: { kind: "text", note: "Six digits, including any leading zeroes" } },
  initial: { code: "012345" },
  render: ({ code }) => <BrowserCode code={code} />,
  jsx: ({ code }) => jsxElement("BrowserCode", { code }),
  usage: {
    do: ["Use the same code in the question and its Settings row."],
    dont: ["Turn the code into a number. It may start with a zero."],
  },
});
