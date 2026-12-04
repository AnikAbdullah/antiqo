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

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';
const REQUEST_TIMEOUT_MS = 30_000;

// Google Gemini through the Gen AI SDK, with an API key from Google AI
// Studio. Without GEMINI_API_KEY the provider reports itself unconfigured
// and the AI endpoints answer "disabled" instead of failing.
@Injectable()
export class GeminiProvider implements AiProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private readonly client: GoogleGenAI | null;
  readonly model: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('GEMINI_API_KEY');
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
    this.model = config.get<string>('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
  }

  isConfigured() {
    return this.client !== null;
  }

  async *chat(request: AiChatRequest): AsyncGenerator<AiChatEvent> {
    const client = this.requireClient();
    const parts: Part[] = [];
    let text = '';
    try {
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
    } catch (error) {
      throw this.translate(error);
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

  async json(request: AiJsonRequest): Promise<unknown> {
    const client = this.requireClient();
    try {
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
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new AiUnavailableError('The model returned invalid JSON.');
      }
      throw this.translate(error);
    }
  }

  private requireClient() {
    if (!this.client) {
      throw new AiUnavailableError('GEMINI_API_KEY is not set.');
    }
    return this.client;
  }

  private translate(error: unknown): Error {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        return new AiBusyError('Gemini rate limit or quota reached.');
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
