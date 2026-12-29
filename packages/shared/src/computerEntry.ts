/**
 * What a computer and its Mate's page say of somebody who was in a terminal on the Mate's server: which
 * way they came, and never a name, which nobody knows for most ways. PROTOTYPE (z3 b23).
 */
const CAME: Readonly<Record<string, string>> = {
  ssh: "Somebody connected to its server over SSH",
  service: "Somebody connected to its server from another service of the project",
  web: "Somebody opened its server's terminal or files in Zerops",
  "mate-terminal": "Somebody opened a terminal in Mate",
  command: "An operator of Mate ran a command on its server",
  vscode: "Somebody opened a terminal in VS Code",
};
export const cameBy = (way: string): string => CAME[way] ?? "Somebody was on its server";
