/**
 * A failed model call, said in words (IPI-1611).
 *
 * OpenBot's bridge reads a failed stream as `Error(payload.error)`. Mastra sends the error as an
 * object, so the person read "[object Object]", and the object carries the request that failed.
 */
const sentence = (error: unknown) => {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return `The AI model service could not answer${typeof status === "number" ? ` (error ${status})` : ""}. Send your message again.`;
};

function said(line: string) {
  if (!line.startsWith("data: {") || !line.includes('"error"')) return line;
  try {
    const part = JSON.parse(line.slice(6));
    const error = part?.payload?.error;
    if (part?.type !== "error" || !error || typeof error !== "object")
      return line;
    part.payload.error = sentence(error);
    return `data: ${JSON.stringify(part)}`;
  } catch {
    return line;
  }
}

/** The same event stream, with every failure in it said in words. */
export function withReadableErrors(response: Response): Response {
  if (!response.body) return response;
  let rest = "";
  const lines = new TransformStream<string, string>({
    transform(chunk, out) {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop() ?? "";
      for (const line of parts) out.enqueue(`${said(line)}\n`);
    },
    flush(out) {
      if (rest) out.enqueue(said(rest));
    },
  });
  const body = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(lines)
    .pipeThrough(new TextEncoderStream());
  return new Response(body, response);
}
