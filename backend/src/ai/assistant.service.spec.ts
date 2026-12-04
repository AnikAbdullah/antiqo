import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { UserRole } from '../common/enums/user-role.enum';
import { AiUsageService } from './ai-usage.service';
import { AssistantTools } from './assistant-tools';
import { AssistantService, MAX_ROUNDS } from './assistant.service';
import { AiRequest } from './entities/ai-request.entity';
import { AssistantConversation } from './entities/assistant-conversation.entity';
import { AssistantMessage } from './entities/assistant-message.entity';
import {
  AiBusyError,
  AiChatEvent,
  AiChatRequest,
  AiProvider,
  AiTurn,
} from './providers/ai-provider.interface';

const user = { userId: 3, role: UserRole.BUYER, emailVerified: true };
type ModelTurn = Extract<AiTurn, { role: 'model' }>;

// A provider that plays back scripted model turns, so the loop can be tested
// without a key or quota.
class ScriptedProvider implements AiProvider {
  readonly model = 'scripted';
  requests: AiChatRequest[] = [];
  constructor(
    private readonly script: Array<ModelTurn | Error>,
    private readonly configured = true,
  ) {}
  isConfigured() {
    return this.configured;
  }
  async *chat(request: AiChatRequest): AsyncGenerator<AiChatEvent> {
    this.requests.push({ ...request, turns: [...request.turns] });
    const next = this.script.shift();
    if (!next || next instanceof Error) {
      throw next ?? new Error('script ran out');
    }
    if (next.text) {
      yield { type: 'text', text: next.text };
    }
    yield { type: 'turn', turn: next };
    await Promise.resolve();
  }
  json(): Promise<unknown> {
    return Promise.resolve({});
  }
}

function setup(provider: AiProvider) {
  const saved: AssistantMessage[] = [];
  const deleted: number[] = [];
  let refunded = 0;
  const messages = {
    find: () => Promise.resolve([]),
    create: (m: Partial<AssistantMessage>) => m,
    save: (m: AssistantMessage) => {
      const row = { ...m, id: saved.length + 1 };
      saved.push(row);
      return Promise.resolve(row);
    },
    delete: (id: number) => {
      deleted.push(id);
      return Promise.resolve();
    },
  } as unknown as Repository<AssistantMessage>;
  const conversations = {
    create: (c: Partial<AssistantConversation>) => c,
    save: (c: AssistantConversation) => Promise.resolve({ ...c, id: 1 }),
    update: () => Promise.resolve(),
    delete: () => Promise.resolve(),
  } as unknown as Repository<AssistantConversation>;
  const usage = {
    dailyLimit: 50,
    take: () => Promise.resolve({ id: 1 } as AiRequest),
    refund: () => {
      refunded++;
      return Promise.resolve();
    },
  } as unknown as AiUsageService;
  const toolRuns: string[] = [];
  const tools = {
    run: (_u: unknown, name: string) => {
      toolRuns.push(name);
      return Promise.resolve({ products: [{ id: 1, title: 'Brass lamp' }] });
    },
  } as unknown as AssistantTools;
  const service = new AssistantService(
    provider,
    tools,
    usage,
    conversations,
    messages,
  );
  return { service, saved, deleted, toolRuns, refunded: () => refunded };
}

const call = (name: string): ModelTurn => ({
  role: 'model',
  text: '',
  calls: [{ id: name, name, args: { query: 'lamp' } }],
});
const answer = (text: string): ModelTurn => ({
  role: 'model',
  text,
  calls: [],
});

describe('AssistantService', () => {
  it('runs the tools the model asks for, then saves its answer', async () => {
    const provider = new ScriptedProvider([
      call('search_products'),
      answer('I found a brass lamp for ৳2,500.'),
    ]);
    const { service, toolRuns } = setup(provider);
    const events: string[] = [];
    const prepared = await service.prepare(user, { message: 'brass lamp?' });
    const reply = await service.reply(user, prepared, (e) =>
      events.push(e.type),
    );

    expect(toolRuns).toEqual(['search_products']);
    expect(reply.message).toMatchObject({
      role: 'assistant',
      content: 'I found a brass lamp for ৳2,500.',
      toolCalls: [{ name: 'search_products', args: { query: 'lamp' } }],
    });
    expect(events).toEqual(['start', 'tool', 'delta']);
    // The tool result went back to the model on the second round.
    const second = provider.requests[1].turns;
    expect(second[second.length - 1]).toMatchObject({
      role: 'tool',
      results: [{ name: 'search_products' }],
    });
  });

  it('stops after the round cap instead of looping forever', async () => {
    const provider = new ScriptedProvider(
      Array.from({ length: MAX_ROUNDS + 2 }, () => call('get_policies')),
    );
    const { service } = setup(provider);
    const prepared = await service.prepare(user, { message: 'policies?' });
    const reply = await service.reply(user, prepared);
    expect(provider.requests).toHaveLength(MAX_ROUNDS);
    expect(reply.message.content).toMatch(/could not finish/);
  });

  it('reports itself disabled without an API key', async () => {
    const { service } = setup(new ScriptedProvider([], false));
    expect(service.status()).toMatchObject({ enabled: false });
    await expect(service.prepare(user, { message: 'hi' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('turns a quota error into a friendly 503 and does not count it', async () => {
    const { service, deleted, refunded } = setup(
      new ScriptedProvider([new AiBusyError('429')]),
    );
    const prepared = await service.prepare(user, { message: 'hi' });
    const error = await service
      .reply(user, prepared)
      .catch((e: HttpException) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as HttpException).message).toMatch(/busy/);
    expect(deleted).toHaveLength(1);
    expect(refunded()).toBe(1);
  });
});
