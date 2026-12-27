// What each model costs, in dollars per million tokens: [input, output, cache read].
// Source: platform.claude.com/docs/en/about-claude/pricing, checked on 2026-12-28.
// Writing to the cache costs 1.25x the input price (kept 5 minutes) or 2x (kept 1 hour).
const FABLE_52 = [8, 40, 0.2], FABLE_51 = [10, 50, 0.25], FABLE_5 = [10, 50, 1]
const OPUS_55 = [4, 20, 0.2], OPUS_45 = [5, 25, 0.5], OPUS_4 = [15, 75, 1.5]
const SONNET_55 = [2, 10, 0.1], SONNET_4 = [3, 15, 0.3]

const PRICES = {
  'fable-5-2': FABLE_52, 'mythos-5-2': FABLE_52, 'fable-5-1': FABLE_51, 'mythos-5-1': FABLE_51, 'fable-5': FABLE_5, 'mythos-5': FABLE_5,
  'opus-5-6': OPUS_55, 'opus-5-5': OPUS_55, 'opus-5': OPUS_45, 'opus-4-8': OPUS_45, 'opus-4-7': OPUS_45, 'opus-4-6': OPUS_45, 'opus-4-5': OPUS_45,
  'opus-4-1': OPUS_4, 'opus-4': OPUS_4, 'opus-4-0': OPUS_4,
  'sonnet-5-6': SONNET_55, 'sonnet-5-5': SONNET_55, 'sonnet-5': [2, 10, 0.2], 'sonnet-4-6': SONNET_4, 'sonnet-4-5': SONNET_4, 'sonnet-4': SONNET_4, 'sonnet-4-0': SONNET_4,
  'haiku-5-5': [0.1, 0.5, 0.01], 'haiku-4-5': [1, 5, 0.1],
}
const HAIKU_55_LONG = [0.5, 2.5, 0.05]   // the whole request, once its prompt passes 100,000 tokens
const WEB_SEARCH = 0.01                   // dollars per search

/** 'us.anthropic.claude-opus-4-5-20251101-v1:0' -> 'opus-4-5' */
export const family = (model) => String(model || '').match(/claude-([a-z]+-\d+(?:-\d{1,2})?)(?!\d)/)?.[1] ?? null

export function tokensOf(u = {}) {
  const write = u.cache_creation_input_tokens || 0
  const hour = Math.min(write, u.cache_creation?.ephemeral_1h_input_tokens || 0)
  const fresh = u.input_tokens || 0, read = u.cache_read_input_tokens || 0
  return { fresh, read, hour, five: write - hour, out: u.output_tokens || 0, prompt: fresh + read + write }
}

/** Dollars for one answer at public API prices, or null when the model is not in the table: never guess a price. */
export function costOf(model, u = {}) {
  const name = family(model)
  const t = tokensOf(u)
  const p = name === 'haiku-5-5' && t.prompt > 100_000 ? HAIKU_55_LONG : PRICES[name]
  if (!p) return null
  const [input, output, read] = p
  let usd = (t.fresh * input + t.five * input * 1.25 + t.hour * input * 2 + t.read * read + t.out * output) / 1e6
  if (u.speed === 'fast') usd *= 2
  if (u.inference_geo === 'us') usd *= 1.1
  return usd + (u.server_tool_use?.web_search_requests || 0) * WEB_SEARCH
}
