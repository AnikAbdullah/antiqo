import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiError, GoogleGenAI } from '@google/genai';
import type { Content, Part } from '@google/genai';
import {
  AiBusyError,
  AiChatEvent,
  AiChatRequest,
  AiFunctionCall,
  AiJsonRequest,
  AiProvider,
  AiTurn,
  AiUnavailableError,
} from './ai-provider.interface';

// Flash-Lite: fast enough for a chat that may take a few tool rounds, and
// kind to free-tier quotas. Any model the key lists can be set instead.
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 30_000;
// Google answers 5xx when a model is briefly overloaded; worth a quick retry.
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

// Google Gemini through the Gen AI SDK, with an API key from Google AI
// Studio. Without GEMINI_API_KEY the provider reports itself unconfigured
// and the AI endpoints answer "disabled" instead of failing.
@Injectable()
export class GeminiProvider implements AiProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private readonly client: GoogleGenAI | null;
  readonly model: string;
  // Waits before each retry of a temporary Gemini error.
  retryDelaysMs = [1_000, 3_000];

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('GEMINI_API_KEY');
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
    this.model = config.get<string>('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
  }

  isConfigured() {
    return this.client !== null;
  }

  // Retries a temporary failure only while nothing has been streamed yet,
  // so the client never sees the same text twice.
  async *chat(request: AiChatRequest): AsyncGenerator<AiChatEvent> {
    for (let attempt = 0; ; attempt++) {
      let started = false;
      try {
        for await (const event of this.chatOnce(request)) {
          started = true;
          yield event;
        }
        return;
      } catch (error) {
        if (started || !(await this.shouldRetry(error, attempt))) {
          throw this.translate(error);
        }
      }
    }
  }

  async json(request: AiJsonRequest): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.jsonOnce(request);
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new AiUnavailableError('The model returned invalid JSON.');
        }
        if (!(await this.shouldRetry(error, attempt))) {
          throw this.translate(error);
        }
      }
    }
  }

  private async *chatOnce(request: AiChatRequest): AsyncGenerator<AiChatEvent> {
    const client = this.requireClient();
    const parts: Part[] = [];
    let text = '';
    const stream = await client.models.generateContentStream({
      model: this.model,
      contents: request.turns.map(toContent),
      config: {
        systemInstruction: request.system,
        temperature: 0.3,
        maxOutputTokens: 1024,
        tools: [
          {
            functionDeclarations: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parametersJsonSchema: tool.parameters,
            })),
          },
        ],
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    });
    for await (const chunk of stream) {
      const chunkParts = chunk.candidates?.[0]?.content?.parts ?? [];
      parts.push(...chunkParts);
      const piece = chunkParts
        .filter((p) => typeof p.text === 'string' && !p.thought)
        .map((p) => p.text)
        .join('');
      if (piece) {
        text += piece;
        yield { type: 'text', text: piece };
      }
    }

    const calls: AiFunctionCall[] = parts
      .filter((p) => p.functionCall?.name)
      .map((p) => ({
        id: p.functionCall?.id,
        name: p.functionCall?.name ?? '',
        args: p.functionCall?.args ?? {},
      }));
    yield {
      type: 'turn',
      turn: {
        role: 'model',
        text,
        calls,
        raw: { role: 'model', parts } satisfies Content,
      },
    };
  }

  private async jsonOnce(request: AiJsonRequest): Promise<unknown> {
    const client = this.requireClient();
    const response = await client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
      config: {
        systemInstruction: request.system,
        temperature: 0.6,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
        responseJsonSchema: request.schema,
        abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    });
    const text = (response.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');
    return JSON.parse(text) as unknown;
  }

  private requireClient() {
    if (!this.client) {
      throw new AiUnavailableError('GEMINI_API_KEY is not set.');
    }
    return this.client;
  }

  private async shouldRetry(error: unknown, attempt: number) {
    const transient =
      error instanceof ApiError && TRANSIENT_STATUSES.has(error.status);
    if (!transient || attempt >= this.retryDelaysMs.length) {
      return false;
    }
    this.logger.warn(
      `Gemini ${error.status} on ${this.model}; retrying (${attempt + 1}/${this.retryDelaysMs.length}).`,
    );
    await new Promise((resolve) =>
      setTimeout(resolve, this.retryDelaysMs[attempt]),
    );
    return true;
  }

  private translate(error: unknown): Error {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        this.logger.warn(
          `Gemini 429 on ${this.model}: ${error.message.slice(0, 300)}`,
        );
        return new AiBusyError('Gemini rate limit or quota reached.');
      }
      if (TRANSIENT_STATUSES.has(error.status)) {
        return new AiBusyError(`Gemini is overloaded (${error.status}).`);
      }
      if (error.status === 404) {
        this.logger.warn(
          `Gemini has no model "${this.model}" for this key. Set GEMINI_MODEL to one it lists (see ai.models.list).`,
        );
        return new AiUnavailableError(`Gemini model ${this.model} not found.`);
      }
      this.logger.warn(`Gemini error ${error.status}: ${error.message}`);
      if (error.status === 400 && /api key/i.test(error.message)) {
        return new AiUnavailableError('Gemini rejected the API key.');
      }
      return new AiUnavailableError(`Gemini error ${error.status}.`);
    }
    if (error instanceof Error && /abort|timeout/i.test(error.name)) {
      return new AiUnavailableError('Gemini took too long to answer.');
    }
    return error instanceof Error ? error : new Error(String(error));
  }
}

function toContent(turn: AiTurn): Content {
  switch (turn.role) {
    case 'user':
      return { role: 'user', parts: [{ text: turn.text }] };
    case 'model':
      return (
        (turn.raw as Content | undefined) ?? {
          role: 'model',
          parts: [
            ...(turn.text ? [{ text: turn.text }] : []),
            ...turn.calls.map((call) => ({
              functionCall: { id: call.id, name: call.name, args: call.args },
            })),
          ],
        }
      );
    case 'tool':
      return {
        role: 'user',
        parts: turn.results.map((result) => ({
          functionResponse: {
            id: result.id,
            name: result.name,
            response: result.response,
          },
        })),
      };
  }
}
