import { ConfigService } from '@nestjs/config';
import { ApiError } from '@google/genai';
import type { GenerateContentResponse } from '@google/genai';
import { AiBusyError, AiUnavailableError } from './ai-provider.interface';
import type { AiChatEvent, AiChatRequest } from './ai-provider.interface';
import { DEFAULT_GEMINI_MODEL, GeminiProvider } from './gemini.provider';

const request: AiChatRequest = {
  system: 'test',
  turns: [{ role: 'user', text: 'hi' }],
  tools: [],
};

function makeProvider(env: Record<string, string> = {}) {
  const config = new ConfigService({ GEMINI_API_KEY: 'test-key', ...env });
  const provider = new GeminiProvider(config);
  provider.retryDelaysMs = [0, 0];
  const models = (
    provider as unknown as {
      client: {
        models: {
          generateContentStream: jest.Mock;
          generateContent: jest.Mock;
        };
      };
    }
  ).client.models;
  models.generateContentStream = jest.fn();
  models.generateContent = jest.fn();
  return { provider, models };
}

async function* streamOf(...texts: string[]) {
  for (const text of texts) {
    yield await Promise.resolve({
      candidates: [{ content: { role: 'model', parts: [{ text }] } }],
    } as GenerateContentResponse);
  }
}

async function collect(events: AsyncGenerator<AiChatEvent>) {
  const out: AiChatEvent[] = [];
  for await (const event of events) {
    out.push(event);
  }
  return out;
}

const apiError = (status: number) =>
  new ApiError({ status, message: `status ${status}` });

describe('GeminiProvider', () => {
  it('uses the default model unless GEMINI_MODEL is set', () => {
    expect(makeProvider().provider.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(
      makeProvider({ GEMINI_MODEL: 'gemini-3.5-flash' }).provider.model,
    ).toBe('gemini-3.5-flash');
  });

  it('retries a temporary overload and then answers', async () => {
    const { provider, models } = makeProvider();
    models.generateContentStream
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValueOnce(streamOf('Hello', ' there'));

    const events = await collect(provider.chat(request));

    expect(models.generateContentStream).toHaveBeenCalledTimes(2);
    expect(events.filter((e) => e.type === 'text')).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({
      type: 'turn',
      turn: { role: 'model', text: 'Hello there', calls: [] },
    });
  });

  it('reports busy after the retries run out', async () => {
    const { provider, models } = makeProvider();
    models.generateContentStream.mockRejectedValue(apiError(503));

    await expect(collect(provider.chat(request))).rejects.toBeInstanceOf(
      AiBusyError,
    );
    expect(models.generateContentStream).toHaveBeenCalledTimes(3);
  });

  it('does not retry once text has been streamed', async () => {
    const { provider, models } = makeProvider();
    async function* breaksHalfway() {
      yield* streamOf('Hel');
      throw apiError(503);
    }
    models.generateContentStream.mockResolvedValue(breaksHalfway());

    const seen: AiChatEvent[] = [];
    await expect(
      (async () => {
        for await (const event of provider.chat(request)) {
          seen.push(event);
        }
      })(),
    ).rejects.toBeInstanceOf(AiBusyError);
    expect(models.generateContentStream).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([{ type: 'text', text: 'Hel' }]);
  });

  it('does not retry a quota error', async () => {
    const { provider, models } = makeProvider();
    models.generateContentStream.mockRejectedValue(apiError(429));

    await expect(collect(provider.chat(request))).rejects.toBeInstanceOf(
      AiBusyError,
    );
    expect(models.generateContentStream).toHaveBeenCalledTimes(1);
  });

  it('reports a missing model as unavailable', async () => {
    const { provider, models } = makeProvider();
    models.generateContentStream.mockRejectedValue(apiError(404));

    await expect(collect(provider.chat(request))).rejects.toThrow(
      new AiUnavailableError(`Gemini model ${DEFAULT_GEMINI_MODEL} not found.`),
    );
    expect(models.generateContentStream).toHaveBeenCalledTimes(1);
  });

  it('retries JSON requests too and rejects invalid JSON', async () => {
    const { provider, models } = makeProvider();
    const reply = (text: string) => ({
      candidates: [{ content: { parts: [{ text }] } }],
    });
    models.generateContent
      .mockRejectedValueOnce(apiError(500))
      .mockResolvedValueOnce(reply('{"title":"Lamp"}'))
      .mockResolvedValueOnce(reply('not json'));
    const jsonRequest = { system: 's', prompt: 'p', schema: {} };

    await expect(provider.json(jsonRequest)).resolves.toEqual({
      title: 'Lamp',
    });
    await expect(provider.json(jsonRequest)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
  });

  it('is unconfigured without an API key', () => {
    const provider = new GeminiProvider(new ConfigService({}));
    expect(provider.isConfigured()).toBe(false);
  });
});
