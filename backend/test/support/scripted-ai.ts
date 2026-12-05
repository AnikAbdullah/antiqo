import type {
  AiChatEvent,
  AiChatRequest,
  AiProvider,
  AiTurn,
} from '../../src/ai/providers/ai-provider.interface';

type ModelTurn = Extract<AiTurn, { role: 'model' }>;
export type Step = ModelTurn | Error | ((request: AiChatRequest) => ModelTurn);

// Plays the model's side of a conversation from a script, so the assistant
// runs end to end (real tools, real database) without an API key or quota.
// Off until a test gives it a script, like a server without GEMINI_API_KEY.
export class ScriptedAi implements AiProvider {
  readonly model = 'scripted';
  configured = false;
  readonly requests: AiChatRequest[] = [];
  private readonly steps: Step[] = [];
  private readonly jsonReplies: unknown[] = [];

  play(...steps: Step[]) {
    this.steps.push(...steps);
    this.configured = true;
  }

  answerJson(value: unknown) {
    this.jsonReplies.push(value);
    this.configured = true;
  }

  // Steps not played yet; a test that leaves some behind would leak them
  // into the next one.
  get remaining() {
    return this.steps.length + this.jsonReplies.length;
  }

  isConfigured() {
    return this.configured;
  }

  async *chat(request: AiChatRequest): AsyncGenerator<AiChatEvent> {
    this.requests.push({ ...request, turns: [...request.turns] });
    const step = this.steps.shift();
    if (!step) {
      throw new Error('The AI script ran out of steps.');
    }
    if (step instanceof Error) {
      throw step;
    }
    const turn = typeof step === 'function' ? step(request) : step;
    if (turn.text) {
      yield { type: 'text', text: turn.text };
    }
    await Promise.resolve();
    yield { type: 'turn', turn };
  }

  json(): Promise<unknown> {
    if (this.jsonReplies.length === 0) {
      return Promise.reject(new Error('No scripted JSON reply left.'));
    }
    return Promise.resolve(this.jsonReplies.shift());
  }
}

export const callTool = (
  name: string,
  args: Record<string, unknown>,
): ModelTurn => ({
  role: 'model',
  text: '',
  calls: [{ id: `${name}-call`, name, args }],
});

export const say = (text: string): ModelTurn => ({
  role: 'model',
  text,
  calls: [],
});

// The tool results the assistant sent back on the latest round.
export function toolResults(request: AiChatRequest) {
  const last = request.turns.at(-1);
  if (last?.role !== 'tool') {
    throw new Error('The last turn was not a tool result.');
  }
  return last.results;
}
