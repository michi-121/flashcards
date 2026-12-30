import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import { generateCards } from '@/lib/flashcards/generate';
import { ApiError } from '@/lib/store/errors';

const request = { images: [] as Blob[], text: 'der Hund = dog', focus: '', count: 'auto' as const };
const answer = (text: string) => ({ text, model: 'claude-x', inputTokens: 1000, outputTokens: 79 });

beforeEach(() => {
  invoke.mockReset();
});

describe('cards from Claude Code', () => {
  it('sends the material and reads the cards, fenced or not', async () => {
    invoke.mockResolvedValue(answer('```json\n{"title":"Tiere","cards":[{"term":"der Hund","definition":"dog"}]}\n```'));
    const images = [new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })];
    const result = await generateCards({ ...request, images }, { source: 'claude' });

    expect(result).toEqual({
      title: 'Tiere',
      cards: [{ term: 'der Hund', definition: 'dog' }],
      model: 'claude-x',
      billedTo: 'claude',
      usage: { promptTokens: 1000, completionTokens: 79, costUsd: null, isByok: null },
    });
    const [cmd, args] = invoke.mock.calls[0];
    expect(cmd).toBe('claude_ask');
    expect(args.question.text).toContain('der Hund = dog');
    expect(args.question.images).toEqual([{ mimeType: 'image/png', base64: 'AQID' }]);
    expect(Object.keys(args.question).sort()).toEqual(['images', 'system', 'text']);
  });

  it('passes on what Rust says, without a receipt', async () => {
    invoke.mockImplementation(async () => {
      throw 'Claude Code is not signed in.';
    });
    const err = await generateCards(request, { source: 'claude' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe('Claude Code is not signed in.');
    expect((err as ApiError).body).toEqual({});
  });

  it('says what an unusable answer took', async () => {
    invoke.mockResolvedValue(answer('Sorry, no.'));
    await expect(generateCards(request, { source: 'claude' })).rejects.toMatchObject({
      message: 'The model did not return usable JSON.',
      body: { billedTo: 'claude', usage: { completionTokens: 79 } },
    });
  });

  it('leaves OpenRouter as it was', async () => {
    const content = '{"title":"","cards":[{"term":"a","definition":"b"}]}';
    invoke.mockResolvedValue({ status: 200, body: JSON.stringify({ model: 'x/y', choices: [{ message: { content } }] }) });
    const result = await generateCards(request, { source: 'openrouter', model: 'x/y' });
    expect(result).toMatchObject({ model: 'x/y', billedTo: 'user' });
    expect(invoke.mock.calls[0][0]).toBe('ai_request');
  });
});
