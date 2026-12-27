# Scrokroad provider for the AI SDK

[Scrokroad](https://scrokroad.com/?utm_source=ai-sdk&utm_medium=package&utm_campaign=ai-sdk-provider&utm_content=readme) serves open-weight models, including uncensored variants, through one API on prepaid credits. This package is its provider for the [AI SDK](https://ai-sdk.dev).

Scrokroad maintains it. You need AI SDK 7 and Node.js 22 or later.

## Setup

```bash
npm install @scrokroad/ai-sdk-provider ai
```

1. Create a key under [API keys](https://scrokroad.com/dashboard/keys?utm_source=ai-sdk&utm_medium=package&utm_campaign=ai-sdk-provider&utm_content=setup).
2. Add credit, from $5, under **Billing**. A call without credit returns `402`.
3. Set the key as `SCROKROAD_API_KEY`, as in the command below.

## Use

Save this as `first.mjs`:

```js
import { scrokroad } from "@scrokroad/ai-sdk-provider";
import { generateText } from "ai";

const { text } = await generateText({
  model: scrokroad("deepseek-v4.1-flash-1214"),
  prompt: "Explain what a race condition is in two sentences.",
});

console.log(text);
```

```bash
SCROKROAD_API_KEY="PASTE_YOUR_KEY_HERE" node first.mjs
```

In PowerShell, run `$env:SCROKROAD_API_KEY="PASTE_YOUR_KEY_HERE"` first, then `node first.mjs`.

[`examples/basic.ts`](examples/basic.ts) streams an answer and prints its tokens and its cost.

The [models page](https://scrokroad.com/models?utm_source=ai-sdk&utm_medium=package&utm_campaign=ai-sdk-provider&utm_content=models) has the current ids and prices. Your editor suggests the ids this version knows, and any other id works too.

## Reasoning

```ts
await generateText({ model: scrokroad("deepseek-v4.1-flash-uncensored"), reasoning: "none", prompt }); // off
await generateText({ model: scrokroad("deepseek-v4.1-flash-uncensored"), reasoning: "high", prompt });
```

The model's page lists its levels. `"none"` turns reasoning off only on a model that lists `off`; the others use their lightest level. Reasoning is billed as output and counts toward `maxOutputTokens`, so a low limit can end the answer before its first word. In that case `finishReason` is `"length"`.

The reasoning is in `reasoningText`, apart from `text`.

## Tools, images and structured output

They work as in the AI SDK documentation.

- **Images:** the AI SDK sends them as base64. Check on the model's page that it takes images.
- **Structured output:** `Output.object` sends your schema to the model, but no model guarantees to follow it. The AI SDK checks the answer and throws when it does not match.

## Tokens and cost

```ts
const { usage, providerMetadata } = await generateText({ model: scrokroad("deepseek-v4.1-flash-1214"), prompt });

usage.inputTokenDetails.cacheReadTokens; // input read from the cache, at the lower price
usage.outputTokenDetails.reasoningTokens;
providerMetadata?.scrokroad?.chargedUsd; // what this request cost, for example "0.000123"
```

With tools, one `generateText` can call the model several times, and each call is charged. `usage` adds all of them, but `providerMetadata` belongs to the last one. For the total, add the steps:

```ts
const { steps } = await generateText({ /* ... */ });
const totalUsd = steps.reduce((sum, step) => sum + Number(step.providerMetadata?.scrokroad?.chargedUsd ?? 0), 0);
```

## Errors

A stream that fails halfway ends with `finishReason: "error"` and calls `onError`. The text you already received stays.

```ts
const result = streamText({
  model: scrokroad("deepseek-v4.1-flash-1214"),
  prompt,
  onError: ({ error }) => console.error(error),
});
```

An error before the answer starts is an `APICallError` with `statusCode` and our message. When you write to hello@scrokroad.com about one, include `error.responseHeaders["x-request-id"]`.

## Settings

```ts
import { createScrokroad } from "@scrokroad/ai-sdk-provider";

const scrokroad = createScrokroad({ apiKey: "..." });
```

| Setting | Default |
|---|---|
| `apiKey` | `SCROKROAD_API_KEY` |
| `baseURL` | `https://api.scrokroad.com/v1` |
| `headers` | none |
| `fetch` | the global `fetch` |

Requests carry `scrokroad-ai-sdk/<version>` in the `User-Agent`, so we can count how many come from this package.

There are no embedding or image generation models.

## Development

`npm test` builds the package and runs the tests against a local server. No key or network needed.

## License

MIT
