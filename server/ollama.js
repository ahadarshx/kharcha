const BASE = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';

export const MODELS = {
  quick: process.env.QUICK_MODEL || 'qwen3:4b',
  deep: process.env.DEEP_MODEL || 'qwen3:8b',
  vision: process.env.VISION_MODEL || 'qwen3-vl:4b',
};

async function call(path, payload) {
  const options = payload && {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  };
  const response = await fetch(BASE + path, options);
  if (!response.ok) throw new Error(`Ollama ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

export const installedModels = async () => (await call('/api/tags')).models.map((m) => m.name);

export async function chat({ model, messages, format }) {
  const result = await call('/api/chat', {
    model,
    messages,
    format,
    stream: false,
    keep_alive: '30m',
    // the cap stops a small model that gets stuck repeating itself
    options: { temperature: 0, num_ctx: 4096, num_predict: 700 },
    ...(!model.includes('vl') && { think: false }),
  });
  // qwen3 can still leak its reasoning, so keep only what follows it
  return (result.message?.content ?? '').replace(/^[\s\S]*<\/think>\s*/, '');
}
