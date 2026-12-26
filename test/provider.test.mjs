import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { APICallError, NoSuchModelError } from "@ai-sdk/provider";
import { generateText, isStepCount, Output, streamText, tool } from "ai";
import { z } from "zod";
import { createScrokroad, scrokroad, VERSION } from "@scrokroad/ai-sdk-provider";
import { chunk, completion, startServer, usageChunk } from "./server.mjs";

const MODEL = "deepseek-v4.1-flash-1214";
let server;
let provider;
const savedKey = process.env.SCROKROAD_API_KEY;

before(async () => {
  server = await startServer();
});
beforeEach(() => {
  delete process.env.SCROKROAD_API_KEY;
  server.requests.length = 0;
  server.reply(() => completion({ content: "ok" }));
  provider = createScrokroad({ apiKey: "test-key", baseURL: server.baseURL });
});
afterEach(() => {
  if (savedKey === undefined) delete process.env.SCROKROAD_API_KEY;
  else process.env.SCROKROAD_API_KEY = savedKey;
});
after(() => server.close());

const last = () => server.requests.at(-1);

test("VERSION is the package version", () => {
  assert.equal(VERSION, JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version);
});

test("generateText: address, key, model and text", async () => {
  const { text } = await generateText({ model: provider(MODEL), prompt: "hi" });
  assert.equal(text, "ok");
  assert.equal(last().path, "/v1/chat/completions");
  assert.equal(last().headers.authorization, "Bearer test-key");
  assert.equal(last().body.model, MODEL);
});

test("the three ways to name a model are the same", () => {
  for (const model of [provider(MODEL), provider.languageModel(MODEL), provider.chat(MODEL)]) {
    assert.equal(model.modelId, MODEL);
    assert.equal(model.provider, "scrokroad.chat");
    assert.equal(model.specificationVersion, "v4");
  }
});

test("the User-Agent names this package, on generateText and streamText, and keeps the caller's own headers", async () => {
  const withHeaders = createScrokroad({ apiKey: "test-key", baseURL: server.baseURL, headers: { "x-app": "mine" } });
  await generateText({ model: withHeaders(MODEL), prompt: "hi" });
  server.reply(() => ({ events: [chunk({ content: "ok" }, "stop"), "[DONE]"] }));
  await streamText({ model: withHeaders(MODEL), prompt: "hi" }).text;
  assert.equal(server.requests.length, 2);
  for (const request of server.requests) {
    assert.ok(request.headers["user-agent"].split(" ").includes(`scrokroad-ai-sdk/${VERSION}`), request.headers["user-agent"]);
    assert.equal(request.headers["x-app"], "mine");
  }
});

test("the key comes from SCROKROAD_API_KEY at request time; without one the error names the variable and nothing is sent", async () => {
  const fromEnv = createScrokroad({ baseURL: server.baseURL });
  await assert.rejects(generateText({ model: fromEnv(MODEL), prompt: "hi", maxRetries: 0 }), /SCROKROAD_API_KEY/);
  assert.equal(server.requests.length, 0);
  process.env.SCROKROAD_API_KEY = "env-key";
  await generateText({ model: fromEnv(MODEL), prompt: "hi" });
  assert.equal(last().headers.authorization, "Bearer env-key");
});

test("the default instance calls the production address", async () => {
  process.env.SCROKROAD_API_KEY = "env-key";
  const realFetch = globalThis.fetch;
  let url;
  globalThis.fetch = async (input) => {
    url = String(input);
    return Response.json(completion({ content: "ok" }).json);
  };
  try {
    await generateText({ model: scrokroad(MODEL), prompt: "hi" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(url, "https://api.scrokroad.com/v1/chat/completions");
});

test("usage separates cached input and reasoning, without and with streaming", async () => {
  const expected = (usage) => {
    assert.equal(usage.inputTokens, 1000);
    assert.equal(usage.inputTokenDetails.cacheReadTokens, 800);
    assert.equal(usage.inputTokenDetails.noCacheTokens, 200);
    assert.equal(usage.outputTokens, 50);
    assert.equal(usage.outputTokenDetails.reasoningTokens, 30);
  };
  expected((await generateText({ model: provider(MODEL), prompt: "hi" })).usage);
  server.reply(() => ({ events: [chunk({ content: "ok" }), chunk({}, "stop"), usageChunk, "[DONE]"] }));
  expected(await streamText({ model: provider(MODEL), prompt: "hi" }).usage);
  assert.deepEqual(last().body.stream_options, { include_usage: true });
});

test("the charge is in the provider metadata, without and with streaming, and absent when the API sent none", async () => {
  const charge = { scrokroad: { charged_usd: "0.000123" } };
  server.reply(() => ({ json: { ...completion({ content: "ok" }).json, ...charge } }));
  assert.equal((await generateText({ model: provider(MODEL), prompt: "hi" })).providerMetadata.scrokroad.chargedUsd, "0.000123");
  server.reply(() => ({ events: [chunk({ content: "ok" }), { ...chunk({}, "stop"), ...charge }, usageChunk, "[DONE]"] }));
  assert.equal((await streamText({ model: provider(MODEL), prompt: "hi" }).providerMetadata).scrokroad.chargedUsd, "0.000123");
  server.reply(() => ({ events: [chunk({ content: "ok" }, "stop"), "[DONE]"] }));
  assert.equal((await streamText({ model: provider(MODEL), prompt: "hi" }).providerMetadata)?.scrokroad?.chargedUsd, undefined);
});

test("with tools each call to the model is a step with its own charge; the README's sum adds them all", async () => {
  const charged = ["0.000100", "0.000023"];
  const answers = [
    completion({ content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "now", arguments: "{}" } }] }, "tool_calls"),
    completion({ content: "noon" }),
  ];
  server.reply((_, call) => ({ json: { ...answers[call - 1].json, scrokroad: { charged_usd: charged[call - 1] } } }));
  const result = await generateText({
    model: provider(MODEL),
    prompt: "time?",
    stopWhen: isStepCount(2),
    tools: { now: tool({ inputSchema: z.object({}), execute: async () => "12:00" }) },
  });
  assert.equal(result.text, "noon");
  const finalStep = result.steps.at(-1);
  assert.equal(finalStep.providerMetadata.scrokroad.chargedUsd, "0.000023");
  const total = result.steps.reduce((sum, step) => sum + Number(step.providerMetadata?.scrokroad?.chargedUsd ?? 0), 0);
  assert.equal(total.toFixed(6), "0.000123");
  assert.equal(result.providerMetadata.scrokroad.chargedUsd, "0.000023", "the result itself carries only the last step's charge");
  assert.equal(result.usage.inputTokens, 2000, "while usage adds every step");
});

test("reasoning: off, a level, the provider option, and nothing sent by default", async () => {
  const sent = async (options) => {
    await generateText({ model: provider(MODEL), prompt: "hi", ...options });
    return last().body.reasoning_effort;
  };
  assert.equal(await sent({ reasoning: "none" }), "none");
  assert.equal(await sent({ reasoning: "high" }), "high");
  assert.equal(await sent({ providerOptions: { scrokroad: { reasoningEffort: "max" } } }), "max");
  await sent({});
  assert.ok(!("reasoning_effort" in last().body));
});

test("reasoning text is returned apart from the answer", async () => {
  server.reply(() => completion({ content: "42", reasoning_content: "6 times 7" }));
  const result = await generateText({ model: provider(MODEL), prompt: "hi" });
  assert.equal(result.text, "42");
  assert.equal(result.reasoningText, "6 times 7");
  server.reply(() => ({ events: [chunk({ reasoning_content: "6 times 7" }), chunk({ content: "42" }), chunk({}, "stop"), "[DONE]"] }));
  const streamed = streamText({ model: provider(MODEL), prompt: "hi" });
  assert.equal(await streamed.text, "42");
  assert.equal(await streamed.reasoningText, "6 times 7");
});

test("a tool call split over several chunks runs the tool, and its result goes back to the model", async () => {
  server.reply((_, call) =>
    call === 1
      ? {
          events: [
            chunk({ tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "weather", arguments: '{"ci' } }] }),
            chunk({ tool_calls: [{ index: 0, function: { arguments: 'ty":"Recife"}' } }] }),
            chunk({}, "tool_calls"),
            "[DONE]",
          ],
        }
      : { events: [chunk({ content: "30 degrees" }, "stop"), "[DONE]"] },
  );
  const cities = [];
  const result = streamText({
    model: provider(MODEL),
    prompt: "weather?",
    stopWhen: isStepCount(2),
    tools: {
      weather: tool({ description: "Weather", inputSchema: z.object({ city: z.string() }), execute: async ({ city }) => (cities.push(city), "30") }),
    },
  });
  assert.equal(await result.text, "30 degrees");
  assert.deepEqual(cities, ["Recife"]);
  assert.equal(server.requests[0].body.tools[0].function.name, "weather");
  const toolMessage = server.requests[1].body.messages.at(-1);
  assert.equal(toolMessage.role, "tool");
  assert.equal(toolMessage.tool_call_id, "call_1");
});

test("an image goes as a base64 data URL", async () => {
  await generateText({
    model: provider(MODEL),
    messages: [{ role: "user", content: [{ type: "text", text: "what is it?" }, { type: "file", mediaType: "image/png", data: new Uint8Array([137, 80, 78, 71]) }] }],
  });
  assert.equal(last().body.messages[0].content[1].image_url.url, "data:image/png;base64,iVBORw==");
});

test("structured output sends the schema, and an answer that does not match it is an error", async () => {
  const output = Output.object({ schema: z.object({ n: z.number() }) });
  server.reply(() => completion({ content: '{"n":3}' }));
  assert.deepEqual((await generateText({ model: provider(MODEL), prompt: "hi", output })).output, { n: 3 });
  assert.equal(last().body.response_format.type, "json_schema");
  server.reply(() => completion({ content: '{"n":"three"}' }));
  await assert.rejects(async () => (await generateText({ model: provider(MODEL), prompt: "hi", output })).output);
});

test("an error in the middle of a stream is an error, not a short answer", async () => {
  server.reply(() => ({
    events: [chunk({ content: "The first ha" }), { error: { message: "The answer was cut.", type: "api_error", code: "upstream_error" } }, "[DONE]"],
  }));
  const errors = [];
  const result = streamText({ model: provider(MODEL), prompt: "hi", onError: ({ error }) => void errors.push(error) });
  const types = [];
  for await (const part of result.fullStream) types.push(part.type);
  assert.ok(types.includes("error"));
  assert.equal(await result.finishReason, "error");
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /The answer was cut\./);
  assert.equal(errors[0].code, "upstream_error");
  assert.equal(server.requests.length, 1, "a partly delivered answer is not asked again");
});

test("a stream that just stops is an error too", async () => {
  server.reply(() => ({ events: [chunk({ content: "half" })] }));
  const result = streamText({ model: provider(MODEL), prompt: "hi", onError: () => {} });
  await result.consumeStream();
  assert.equal(await result.finishReason, "error");
});

test("no credit (402) keeps our message, the status and the request id, and is not retried", async () => {
  server.reply(() => ({ status: 402, json: { error: { message: "Insufficient credits.", type: "insufficient_quota", code: "insufficient_credits" } } }));
  await assert.rejects(generateText({ model: provider(MODEL), prompt: "hi" }), (error) => {
    assert.ok(APICallError.isInstance(error));
    assert.equal(error.statusCode, 402);
    assert.equal(error.message, "Insufficient credits.");
    assert.equal(error.data.error.code, "insufficient_credits");
    assert.equal(error.responseHeaders["x-request-id"], "req_test");
    return true;
  });
  assert.equal(server.requests.length, 1);
});

test("a custom fetch gets the final request", async () => {
  let agent;
  const custom = createScrokroad({ apiKey: "k", baseURL: server.baseURL, fetch: (url, init) => ((agent = new Headers(init.headers).get("user-agent")), fetch(url, init)) });
  await generateText({ model: custom(MODEL), prompt: "hi" });
  assert.match(agent, /scrokroad-ai-sdk\//);
});

test("embeddings and image generation are refused by name", () => {
  assert.throws(() => provider.embeddingModel("x"), NoSuchModelError);
  assert.throws(() => provider.imageModel("x"), NoSuchModelError);
});
