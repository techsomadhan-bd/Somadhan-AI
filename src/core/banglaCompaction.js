const BANGLA_CHAR_RE = /[\u0980-\u09FF]/g;

export function estimateTokensBanglaAware(text) {
  if (typeof text !== 'string' || !text) return 0;
  const banglaMatches = text.match(BANGLA_CHAR_RE);
  const banglaChars = banglaMatches ? banglaMatches.length : 0;
  const otherChars = Math.max(0, text.length - banglaChars);
  // Conservative ~1.8x-2x density for Bengali Unicode vs Latin text (F33)
  return Math.ceil(banglaChars * 0.75 + otherChars * 0.28);
}

export function compactConversationMessages(
  messages = [],
  { maxInputTokens = 4500, systemPromptTokens = 300, keepRecentTurns = 4 } = {},
) {
  const budget = Math.max(400, maxInputTokens - systemPromptTokens);
  const valid = messages.filter((m) => m && typeof m.content === 'string' && m.content.trim());

  const totalTokens = valid.reduce((sum, m) => sum + estimateTokensBanglaAware(m.content) + 6, 0);
  if (totalTokens <= budget || valid.length <= keepRecentTurns) {
    return { messages: valid, compacted: false, estimatedTokens: totalTokens };
  }

  const recent = valid.slice(-keepRecentTurns);
  const older = valid.slice(0, -keepRecentTurns);

  let recentTokens = recent.reduce((sum, m) => sum + estimateTokensBanglaAware(m.content) + 6, 0);
  const summaryLines = older.map((m) => {
    const prefix = m.role === 'assistant' ? 'Assistant' : 'User';
    return `${prefix}: ${m.content.replace(/\s+/g, ' ').slice(0, 120)}`;
  });

  const maxSummaryChars = Math.max(200, Math.floor((budget - recentTokens) * 1.5));
  let summaryBody = summaryLines.join(' | ');
  if (summaryBody.length > maxSummaryChars) {
    summaryBody = `${summaryBody.slice(0, maxSummaryChars)}...`;
  }

  const compactedMsg = {
    role: 'system',
    content: `[Earlier conversation summary]: ${summaryBody}`,
  };

  const finalMessages = [compactedMsg, ...recent];
  const estimatedTokens = finalMessages.reduce(
    (sum, m) => sum + estimateTokensBanglaAware(m.content) + 6,
    0,
  );

  return {
    messages: finalMessages,
    compacted: true,
    droppedTurns: older.length,
    estimatedTokens,
  };
}
