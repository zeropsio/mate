/**
 * What an agent reads back when it proposes a plan with its own plan tool. Mate has no approval of a
 * plan: the person reads it in the conversation as the agent's message (engine/bridge/translate.ts
 * `sayPlan`) and answers there.
 *
 * @module provider/proposedPlan
 */
export const PLAN_IS_SEEN =
  "The person now reads your whole plan in the conversation, as a message from you. There is no approve button: they answer in the conversation. Stop here and wait for their answer in a later turn; do not repeat the plan. If another Mate's message or a comment on a change started this work, whoever wrote it reads only your last message, never the plan: write there what they need of it, and leave out what is meant for your person alone.";

export const PLAN_IS_EMPTY =
  "This call carried no plan, so the person sees none. Write the plan and call this tool again, or write the plan as your message.";
