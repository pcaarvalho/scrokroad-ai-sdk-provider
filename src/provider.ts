import { createOpenAICompatible, type MetadataExtractor, type OpenAICompatibleLanguageModelChatOptions } from "@ai-sdk/openai-compatible";
import { type LanguageModelV4, NoSuchModelError, type ProviderV4 } from "@ai-sdk/provider";
import { type FetchFunction, loadApiKey, withoutTrailingSlash } from "@ai-sdk/provider-utils";
import type { ScrokroadModelId } from "./models.js";
import { VERSION } from "./version.js";

const DEFAULT_BASE_URL = "https://api.scrokroad.com/v1";

/** `providerOptions.scrokroad` */
export type ScrokroadLanguageModelOptions = OpenAICompatibleLanguageModelChatOptions;

export interface ScrokroadProviderSettings {
  /** API key. Defaults to the `SCROKROAD_API_KEY` environment variable. */
  apiKey?: string;
  /** Base URL of the API. Defaults to `https://api.scrokroad.com/v1`. */
  baseURL?: string;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
  /** Custom fetch, for a proxy or for tests. */
  fetch?: FetchFunction;
}

export interface ScrokroadProvider extends ProviderV4 {
  (modelId: ScrokroadModelId): LanguageModelV4;
  languageModel(modelId: ScrokroadModelId): LanguageModelV4;
  /** Same as `languageModel`. */
  chat(modelId: ScrokroadModelId): LanguageModelV4;
}

/** Creates a Scrokroad provider. The API key is read when a request is made, not here. */
export function createScrokroad(settings: ScrokroadProviderSettings = {}): ScrokroadProvider {
  const compatible = createOpenAICompatible({
    name: "scrokroad",
    baseURL: withoutTrailingSlash(settings.baseURL) ?? DEFAULT_BASE_URL,
    apiKey: () =>
      loadApiKey({ apiKey: settings.apiKey, environmentVariableName: "SCROKROAD_API_KEY", description: "Scrokroad" }),
    headers: settings.headers,
    fetch: identify(settings.fetch),
    // Without it a streamed answer reports no token usage.
    includeUsage: true,
    // The schema is sent as `response_format: json_schema`; the AI SDK validates the answer against it.
    supportsStructuredOutputs: true,
    metadataExtractor: chargeExtractor,
  });

  const languageModel = (modelId: ScrokroadModelId): LanguageModelV4 => compatible.chatModel(modelId);
  const unsupported = (modelType: "embeddingModel" | "imageModel") => (modelId: string) => {
    throw new NoSuchModelError({ modelId, modelType });
  };

  return Object.assign((modelId: ScrokroadModelId) => languageModel(modelId), {
    specificationVersion: "v4" as const,
    languageModel,
    chat: languageModel,
    embeddingModel: unsupported("embeddingModel"),
    imageModel: unsupported("imageModel"),
  });
}

/** `providerMetadata.scrokroad.chargedUsd`: what the request cost, as the exact decimal string the API returns. */
const chargeOf = (body: unknown) => {
  const charged = (body as { scrokroad?: { charged_usd?: unknown } } | null)?.scrokroad?.charged_usd;
  return typeof charged === "string" ? { scrokroad: { chargedUsd: charged } } : undefined;
};
const chargeExtractor: MetadataExtractor = {
  extractMetadata: async ({ parsedBody }) => chargeOf(parsedBody),
  createStreamExtractor: () => {
    let charge: ReturnType<typeof chargeOf>;
    return {
      processChunk: (chunk) => void (charge = chargeOf(chunk) ?? charge),
      buildMetadata: () => charge,
    };
  },
};

/**
 * Names this package in the User-Agent. `generateText` replaces the provider's own User-Agent header with the AI SDK's,
 * so the name is added at the last step, after whatever is already there.
 */
function identify(fetch: FetchFunction | undefined): FetchFunction {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("user-agent", [headers.get("user-agent"), `scrokroad-ai-sdk/${VERSION}`].filter(Boolean).join(" "));
    return (fetch ?? globalThis.fetch)(input, { ...init, headers });
  };
}

/** Default instance: reads `SCROKROAD_API_KEY`. */
export const scrokroad: ScrokroadProvider = createScrokroad();
