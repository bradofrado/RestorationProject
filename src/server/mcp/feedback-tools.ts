import { z } from 'zod4';
import { sendFeedback } from '~/server/services/feedback';
import { FEEDBACK_KINDS } from '~/utils/types/feedback';
import { defineTool, type Tool } from './tool';

const text = (max: number) => z.string().trim().min(1).max(max);

const sendFeedbackTool = defineTool({
  name: 'send_feedback',
  title: "Send feedback to the site's team",
  description:
    "Contributing through an assistant is in beta. Tell the site's team when the tools let you or the person down: something no tool can do, a workaround you needed, a confusing result or error, or the person's own suggestion. Describe what they needed, without names, emails or other personal details about them. Does not change the timeline or essays.",
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    kind: z.enum(FEEDBACK_KINDS).describe('What sort of feedback it is'),
    goal: text(300).describe(
      'What the person was trying to do, in plain words'
    ),
    detail: text(1000).describe(
      "What happened, and what would have helped. For a person's own idea, their words."
    ),
    toolsTried: z
      .array(text(100))
      .max(10)
      .optional()
      .describe('The names of the tools that you called for this'),
    blocked: z
      .boolean()
      .describe('True if the person could not get what they needed at all'),
    fromUser: z
      .boolean()
      .optional()
      .describe('True if the person asked you to send this'),
  }),
  run: async (feedback, { db, actor }) => {
    await sendFeedback({ db, actor, feedback });
    return { sent: true, message: "Sent to the site's team." };
  },
});

export const FEEDBACK_TOOLS: Tool[] = [sendFeedbackTool];
