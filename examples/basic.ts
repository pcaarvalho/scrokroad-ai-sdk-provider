/** Run: SCROKROAD_API_KEY=... npx tsx examples/basic.ts */
import { scrokroad } from "@scrokroad/ai-sdk-provider";
import { streamText } from "ai";

const result = streamText({
  model: scrokroad("deepseek-v4.1-flash-1214"),
  maxOutputTokens: 1000,
  prompt: "Explain what a race condition is in two sentences.",
});

for await (const text of result.textStream) process.stdout.write(text);

const { inputTokens, outputTokens } = await result.usage;
console.log(`\n\n${inputTokens} in, ${outputTokens} out, $${(await result.providerMetadata)?.scrokroad?.chargedUsd}`);
