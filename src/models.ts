/**
 * Model ids for editor completion. The catalog changes, so any other string is accepted too:
 * https://scrokroad.com/models has the current list, and `GET /v1/models` returns it for your key.
 */
export type ScrokroadModelId =
  | "deepseek-v4.1-flash"
  | "deepseek-v4.1-flash-1214"
  | "deepseek-v4.1-flash-uncensored"
  | "deepseek-v4.1-flash-uncensored-turbo"
  | "glm-5.3-flash-uncensored"
  | "glm-5.3-uncensored"
  | "glm-5.4-uncensored"
  | "kimi-k3.1-pro"
  | "kimi-k3.1-pro-turbo"
  | "kimi-k3.1-pro-uncensored"
  | "minimax-m3.1-flash"
  | "qwen4-35b-uncensored"
  | "waypoint-1.0"
  | (string & {});
