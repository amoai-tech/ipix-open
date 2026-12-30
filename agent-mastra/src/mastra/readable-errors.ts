/**
 * A failed model call, said in words (IPI-1611).
 *
 * OpenBot's bridge reads a failed stream as `Error(payload.error)`. Mastra sends the error as an
 * object, so the person read "[object Object]", and the object carries the request that failed.
 */
const sentence = (error: unknown) => {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  const code = typeof status === "number" ? ` (error ${status})` : "";
  // Too long a conversation is theirs to shorten; 408 and 429 pass; any other refusal is not theirs.
  if (status === 400 || status === 413)
    return `The AI model service refused this request${code}. Start a new chat or send a shorter message. If it happens again, tell your administrator.`;
  return typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
    ? `The AI model service refused this request${code}. Tell your administrator.`
    : `The AI model service could not answer${code}. Send your message again.`;
};

function said(line: string) {
  // The space after "data:" is optional in an event stream.
  if (!line.startsWith("data:") || !line.includes('"error"')) return line;
  try {
    const part = JSON.parse(line.slice(5));
    const error = part?.payload?.error;
    if (part?.type !== "error" || !error || typeof error !== "object")
      return line;
    part.payload.error = sentence(error);
    return `data: ${JSON.stringify(part)}${line.endsWith("\r") ? "\r" : ""}`;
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
