//! What each model costs, in dollars per million tokens: [input, output, cache read].
//! Source: platform.claude.com/docs/en/about-claude/pricing, checked on 2026-12-28.
//! Writing to the cache costs 1.25x the input price (kept 5 minutes) or 2x (kept 1 hour).
use crate::util::re;
use serde_json::Value;

const WEB_SEARCH: f64 = 0.01; // dollars per search

fn price(name: &str, prompt: f64) -> Option<[f64; 3]> {
    Some(match name {
        "fable-5-2" | "mythos-5-2" => [8.0, 40.0, 0.2],
        "fable-5-1" | "mythos-5-1" => [10.0, 50.0, 0.25],
        "fable-5" | "mythos-5" => [10.0, 50.0, 1.0],
        "opus-5-6" | "opus-5-5" => [4.0, 20.0, 0.2],
        "opus-5" | "opus-4-8" | "opus-4-7" | "opus-4-6" | "opus-4-5" => [5.0, 25.0, 0.5],
        "opus-4-1" | "opus-4" | "opus-4-0" => [15.0, 75.0, 1.5],
        "sonnet-5-6" | "sonnet-5-5" => [2.0, 10.0, 0.1],
        "sonnet-5" => [2.0, 10.0, 0.2],
        "sonnet-4-6" | "sonnet-4-5" | "sonnet-4" | "sonnet-4-0" => [3.0, 15.0, 0.3],
        "haiku-5-5" if prompt > 100_000.0 => [0.5, 2.5, 0.05], // the whole request, once its prompt passes 100,000 tokens
        "haiku-5-5" => [0.1, 0.5, 0.01],
        "haiku-4-5" => [1.0, 5.0, 0.1],
        _ => return None,
    })
}

/// 'us.anthropic.claude-opus-4-5-20251101-v1:0' -> 'opus-4-5'
pub fn family(model: &str) -> Option<String> {
    let c = re!(r"claude-([a-z]+-[0-9]+)(?:-([0-9]+))?").captures(model)?;
    Some(match c.get(2) {
        Some(minor) if minor.len() <= 2 => format!("{}-{}", &c[1], minor.as_str()),
        _ => c[1].to_owned(),
    })
}

#[derive(Default, Clone, Copy, PartialEq, Debug)]
pub struct Tokens {
    pub fresh: f64,
    pub read: f64,
    pub hour: f64,
    pub five: f64,
    pub out: f64,
    pub prompt: f64,
}
/// No answer has a thousand million tokens: a damaged count weighs nothing.
fn sane(v: Option<&Value>) -> f64 {
    v.and_then(Value::as_f64).filter(|n| (0.0..1e9).contains(n)).unwrap_or(0.0)
}
pub fn tokens(u: &Value) -> Tokens {
    let n = |v: &Value, k: &str| sane(v.get(k));
    let write = n(u, "cache_creation_input_tokens");
    let hour = write.min(n(&u["cache_creation"], "ephemeral_1h_input_tokens"));
    let (fresh, read) = (n(u, "input_tokens"), n(u, "cache_read_input_tokens"));
    Tokens { fresh, read, hour, five: write - hour, out: n(u, "output_tokens"), prompt: fresh + read + write }
}

/// Where the money of one answer goes: going over what it already had, taking in what is new, and writing.
#[derive(Default, Clone, Copy, PartialEq, Debug)]
pub struct Cost {
    pub again: f64,
    pub new: f64,
    pub out: f64,
}
impl Cost {
    pub fn total(&self) -> f64 {
        self.again + self.new + self.out
    }
}

/// Dollars for one answer at public API prices, or None when the model is not in the table: never guess a price.
pub fn cost(model: &str, u: &Value) -> Option<Cost> {
    let t = tokens(u);
    let [input, output, read] = price(&family(model)?, t.prompt)?;
    let mut k = 1e-6;
    if u["speed"] == "fast" {
        k *= 2.0;
    }
    if u["inference_geo"] == "us" {
        k *= 1.1;
    }
    let searches = u["server_tool_use"]["web_search_requests"].as_f64().unwrap_or(0.0);
    Some(Cost {
        again: t.read * read * k,
        new: (t.fresh * input + t.five * input * 1.25 + t.hour * input * 2.0) * k + searches * WEB_SEARCH,
        out: t.out * output * k,
    })
}

/// The same for OpenAI's models. Source: developers.openai.com/api/docs/pricing (standard), checked on 2026-12-28.
/// Here the input already includes what was kept, and past 272,000 tokens of input the whole request costs more.
pub fn openai(model: &str, u: &Value) -> Option<Cost> {
    let [input, output, read] = match model {
        "gpt-6.3-astra" | "gpt-6.2-astra" => [8.0, 40.0, 0.4],
        "gpt-6-astra" => [10.0, 50.0, 1.0],
        "gpt-6.2-sol" | "gpt-6.1-sol" => [2.0, 10.0, 0.1],
        "gpt-6-sol" => [2.0, 10.0, 0.2],
        "gpt-6.1-terra" => [1.0, 5.0, 0.05],
        "gpt-6-luna" => [0.1, 0.5, 0.01],
        _ => return None,
    };
    let n = |k: &str| sane(u.get(k));
    let (all, again, write) = (n("input_tokens"), n("cached_input_tokens"), n("cache_write_input_tokens"));
    let (more, more_out) = if all > 272_000.0 { (2e-6, 1.5e-6) } else { (1e-6, 1e-6) };
    Some(Cost { again: again * read * more, new: ((all - again - write).max(0.0) * input + write * input * 1.25) * more, out: n("output_tokens") * output * more_out })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn names_and_prices() {
        assert_eq!(family("us.anthropic.claude-opus-4-5-20251101-v1:0").unwrap(), "opus-4-5");
        assert_eq!(family("claude-sonnet-4-20250514").unwrap(), "sonnet-4");
        assert!(cost("claude-future-9", &json!({ "input_tokens": 5 })).is_none());
        let near = |m: &str, u: Value, want: f64| {
            let got = cost(m, &u).unwrap().total();
            assert!((got - want).abs() < 1e-9, "{got} is not {want}");
        };
        near("claude-haiku-5-5", json!({ "input_tokens": 100_000 }), 0.01);
        near("claude-haiku-5-5", json!({ "input_tokens": 1, "cache_read_input_tokens": 100_000 }), 0.0050005);
        near("claude-opus-5-6", json!({ "cache_creation_input_tokens": 2e6, "cache_creation": { "ephemeral_1h_input_tokens": 1e6 } }), 13.0);
        let gpt = |u: Value| openai("gpt-6.3-astra", &u).unwrap().total();
        assert!((gpt(json!({ "input_tokens": 100_000, "cached_input_tokens": 50_000, "cache_write_input_tokens": 10_000, "output_tokens": 1000 })) - 0.48).abs() < 1e-9);
        assert!((gpt(json!({ "input_tokens": 300_000, "output_tokens": 1000 })) - 4.86).abs() < 1e-9);
        assert!(openai("gpt-9", &json!({})).is_none());
        near("claude-opus-5-6", json!({ "input_tokens": 1e6, "speed": "fast", "server_tool_use": { "web_search_requests": 2 } }), 8.02);
    }
}
