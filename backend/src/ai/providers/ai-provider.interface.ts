// Everything the assistant needs from a model vendor. Tools, guardrails and
// storage only see these types, so another vendor would be one new class.

export const AI_PROVIDER = Symbol('AI_PROVIDER');

export interface AiToolDeclaration {
  name: string;
  description: string;
  // JSON Schema for the arguments.
  parameters: Record<string, unknown>;
}

export interface AiFunctionCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export type AiTurn =
  | { role: 'user'; text: string }
  // `raw` is the vendor's own message, sent back as-is on the next round
  // (Gemini needs its thought signatures returned unchanged).
  | { role: 'model'; text: string; calls: AiFunctionCall[]; raw?: unknown }
  | {
      role: 'tool';
      results: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }>;
    };

export interface AiChatRequest {
  system: string;
  turns: AiTurn[];
  tools: AiToolDeclaration[];
}

// One model round, streamed: text pieces as they arrive, then the whole turn.
export type AiChatEvent =
  | { type: 'text'; text: string }
  | { type: 'turn'; turn: Extract<AiTurn, { role: 'model' }> };

export interface AiJsonRequest {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
}

export interface AiProvider {
  readonly model: string;
  isConfigured(): boolean;
  chat(request: AiChatRequest): AsyncGenerator<AiChatEvent>;
  json(request: AiJsonRequest): Promise<unknown>;
}

// The vendor is rate limiting us (quota). Worth retrying later.
export class AiBusyError extends Error {}

// The vendor is down, or refused our key or request.
export class AiUnavailableError extends Error {}
