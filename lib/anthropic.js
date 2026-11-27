// Claude API(Haiku) 호출. 글 하나당 한 번만 부른다.
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const modelName = () => process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

export async function callClaude({ system, user, maxTokens = 600 }) {
  const f = globalThis.__ccAiFetch || fetch;
  const res = await f('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY || '',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: modelName(),
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const err = new Error(`AI 호출 실패 ${res.status}`);
    err.status = res.status;
    err.detail = data && data.error ? data.error.message : null;
    throw err;
  }
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return {
    text,
    input_tokens: (data.usage && data.usage.input_tokens) || 0,
    output_tokens: (data.usage && data.usage.output_tokens) || 0,
  };
}
