// TypeSafe playground share links.

import lzString from "lz-string";
import { jsonText } from "./json_text.ts";

export function makePlaygroundLink(options: {
  state: string | Record<string, unknown> | unknown[];
  questions: Record<string, unknown>;
  baseUrl?: string;
  models?: string[];
}): string {
  const baseUrl = options.baseUrl ?? "https://console.typesafe.ai";
  const compact = { indent: null, ensureAscii: false } as const;
  const share: Record<string, unknown> = {
    documentText: typeof options.state === "string" ? options.state : jsonText(options.state, compact),
    promptsText: jsonText(options.questions, compact),
    apiVersion: "v1",
  };
  if (options.models && options.models.length > 0) share.selectedModels = options.models;
  const encoded = lzString.compressToEncodedURIComponent(jsonText(share, compact));
  return `${baseUrl}/playground#share/${encoded}`;
}
