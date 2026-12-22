import { workspaceQuery } from "./workspace";

/** What a checkout on a Mate's computer holds beyond a ref: its commits since it, and its edits. */
export const reviewEnvironment = { diffPreview: workspaceQuery("reviewPreview") };
