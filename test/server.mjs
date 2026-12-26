import { createServer } from "node:http";

/** A local stand-in for the API: records each request and answers with what `reply` returns. No network, no key. */
export async function startServer() {
  const requests = [];
  const state = { reply: () => completion({ content: "ok" }) };
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const body = JSON.parse(raw);
      requests.push({ path: req.url, headers: req.headers, body });
      const answer = state.reply(body, requests.length);
      if (answer.events) {
        res.writeHead(200, { "content-type": "text/event-stream", "x-request-id": "req_test" });
        for (const event of answer.events) res.write(`data: ${typeof event === "string" ? event : JSON.stringify(event)}\n\n`);
        return res.end();
      }
      res.writeHead(answer.status ?? 200, { "content-type": "application/json", "x-request-id": "req_test", ...answer.headers });
      res.end(JSON.stringify(answer.json));
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    requests,
    baseURL: `http://127.0.0.1:${server.address().port}/v1`,
    reply: (fn) => void (state.reply = fn),
    close: () => new Promise((done) => server.close(done)),
  };
}

export const USAGE = {
  prompt_tokens: 1000,
  completion_tokens: 50,
  total_tokens: 1050,
  prompt_tokens_details: { cached_tokens: 800 },
  completion_tokens_details: { reasoning_tokens: 30 },
};

export function completion(message, finish_reason = "stop") {
  return { json: { id: "chatcmpl_1", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", ...message }, finish_reason }], usage: USAGE } };
}

export const chunk = (delta, finish_reason = null) => ({ id: "chatcmpl_1", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta, finish_reason }] });
export const usageChunk = { id: "chatcmpl_1", object: "chat.completion.chunk", created: 1, model: "m", choices: [], usage: USAGE };
