import type { z } from "zod";

/**
 * A planning step that validates its input and its output. Plain Zod, not
 * Mastra's createTool, so the same rules run in a Supabase Edge Function.
 */
export function planningTool<
  Input extends z.ZodType,
  Output extends z.ZodType,
>(tool: {
  id: string;
  description: string;
  inputSchema: Input;
  outputSchema: Output;
  execute: (
    // eslint-disable-next-line no-unused-vars -- a parameter name in a type
    input: z.output<Input>,
  ) => z.input<Output> | Promise<z.input<Output>>;
}) {
  return {
    ...tool,
    execute: async (input: z.input<Input>): Promise<z.output<Output>> => {
      const parsed = tool.inputSchema.safeParse(input);
      if (!parsed.success) {
        throw new Error(
          `Planning tool ${tool.id} rejected its input: ${parsed.error.message}`,
        );
      }
      const result = tool.outputSchema.safeParse(
        await tool.execute(parsed.data),
      );
      if (!result.success) {
        throw new Error(
          `Planning tool ${tool.id} rejected its output: ${result.error.message}`,
        );
      }
      return result.data;
    },
  };
}
