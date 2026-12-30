// The same JSON-answering call as openrouter/chat.ts, made by the user's own
// Claude Code on this computer (claude.rs starts it and picks its model).

import { claudeAsk, type ClaudeAnswer, type ClaudeQuestion } from '@/lib/app/native';
import { AiError, extractJson, type ChatJsonResult } from '@/lib/openrouter/chat';
import type { AiUsage } from '@/lib/openrouter/types';

export async function claudeJson(question: ClaudeQuestion): Promise<ChatJsonResult> {
  let answer: ClaudeAnswer;
  try {
    answer = await claudeAsk(question);
  } catch (err) {
    // Rust's messages are written for the user.
    const said = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
    throw new AiError(said || 'Claude Code could not be reached.', 502);
  }
  const usage: AiUsage = {
    promptTokens: answer.inputTokens,
    completionTokens: answer.outputTokens,
    costUsd: null,
    isByok: null,
  };
  if (answer.text.trim() === '') throw new AiError('Claude returned an empty answer.', 502, usage);
  try {
    return { json: extractJson(answer.text), model: answer.model ?? 'Claude', usage };
  } catch (err) {
    throw new AiError(err instanceof Error ? err.message : 'Unusable answer.', 502, usage);
  }
}
