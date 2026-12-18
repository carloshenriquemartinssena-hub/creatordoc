//! AI connections (docs/adr/0009). The core talks to the provider the user
//! connected, with the user's own key read from the OS vault at call time.
//! Nothing runs in the background: every request starts from a click, after
//! the screen showed what leaves the computer. Content is never logged.

pub mod oauth;
pub mod vault;

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    OpenRouter,
    #[serde(rename = "openai")]
    OpenAi,
    Anthropic,
    Gemini,
    Ollama,
}

impl Provider {
    pub const ALL: [Provider; 5] = [Provider::OpenRouter, Provider::OpenAi, Provider::Anthropic, Provider::Gemini, Provider::Ollama];

    pub fn id(self) -> &'static str {
        match self {
            Provider::OpenRouter => "openrouter",
            Provider::OpenAi => "openai",
            Provider::Anthropic => "anthropic",
            Provider::Gemini => "gemini",
            Provider::Ollama => "ollama",
        }
    }

    pub fn needs_key(self) -> bool {
        !matches!(self, Provider::Ollama)
    }
}

pub const OLLAMA: &str = "http://127.0.0.1:11434";
pub const TIMEOUT: Duration = Duration::from_secs(120);
/// Upper bound of what one request may carry (system + messages), in characters.
pub const MAX_INPUT_CHARS: usize = 200_000;
pub const MAX_OUTPUT_TOKENS: u32 = 4_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionRequest {
    pub provider: Provider,
    pub model: String,
    pub system: String,
    pub messages: Vec<Message>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub temperature: Option<f32>,
    /// Ask for a JSON object (where the provider supports it).
    #[serde(default)]
    pub json: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Completion {
    pub text: String,
    pub model: String,
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    /// Known to cost nothing per token (OpenRouter ":free" models, local models).
    pub free: bool,
}

/// What an HTTP call needs, built without doing it (testable).
#[derive(Debug, PartialEq)]
pub struct HttpCall {
    pub url: String,
    pub headers: Vec<(&'static str, String)>,
    pub body: Value,
}

pub fn validate(req: &CompletionRequest) -> Result<(), String> {
    let model = req.model.trim();
    if model.is_empty() || model.len() > 200 || model.chars().any(|c| c.is_whitespace() && c != ' ') {
        return Err("Escolha um modelo.".into());
    }
    if req.messages.is_empty() || req.messages.iter().all(|m| m.content.trim().is_empty()) {
        return Err("Não há nada para enviar.".into());
    }
    let size = req.system.chars().count() + req.messages.iter().map(|m| m.content.chars().count()).sum::<usize>();
    if size > MAX_INPUT_CHARS {
        return Err(format!("O pedido tem {size} caracteres; o limite é {MAX_INPUT_CHARS}. Encurte o roteiro ou a descrição."));
    }
    if let Some(t) = req.temperature {
        if !(0.0..=2.0).contains(&t) {
            return Err("Temperatura inválida.".into());
        }
    }
    Ok(())
}

fn max_tokens(req: &CompletionRequest) -> u32 {
    req.max_tokens.unwrap_or(1_500).clamp(16, MAX_OUTPUT_TOKENS)
}

fn openai_messages(req: &CompletionRequest) -> Vec<Value> {
    let mut out = Vec::with_capacity(req.messages.len() + 1);
    if !req.system.trim().is_empty() {
        out.push(json!({ "role": "system", "content": req.system }));
    }
    out.extend(req.messages.iter().map(|m| json!({ "role": m.role, "content": m.content })));
    out
}

pub fn build_completion(req: &CompletionRequest, key: Option<&str>) -> Result<HttpCall, String> {
    validate(req)?;
    let key = || key.filter(|k| !k.is_empty()).ok_or_else(|| "Conecte este provedor antes de usar.".to_string());
    let temperature = req.temperature.unwrap_or(0.7);
    Ok(match req.provider {
        Provider::OpenRouter | Provider::OpenAi => {
            let url = if req.provider == Provider::OpenRouter {
                "https://openrouter.ai/api/v1/chat/completions"
            } else {
                "https://api.openai.com/v1/chat/completions"
            };
            let mut body = json!({
                "model": req.model.trim(),
                "messages": openai_messages(req),
                "max_tokens": max_tokens(req),
                "temperature": temperature,
            });
            if req.json {
                body["response_format"] = json!({ "type": "json_object" });
            }
            let mut headers = vec![("Authorization", format!("Bearer {}", key()?))];
            if req.provider == Provider::OpenRouter {
                // Attribution headers OpenRouter documents for apps.
                headers.push(("X-Title", "IMUNIXX".into()));
                headers.push(("HTTP-Referer", "https://github.com/carloshenriquemartinssena-hub/creatordoc-releases".into()));
            }
            HttpCall { url: url.into(), headers, body }
        }
        Provider::Anthropic => HttpCall {
            url: "https://api.anthropic.com/v1/messages".into(),
            headers: vec![("x-api-key", key()?.to_string()), ("anthropic-version", "2023-06-01".into())],
            body: json!({
                "model": req.model.trim(),
                "system": req.system,
                "messages": req.messages.iter().map(|m| json!({ "role": m.role, "content": m.content })).collect::<Vec<_>>(),
                "max_tokens": max_tokens(req),
                "temperature": temperature.min(1.0),
            }),
        },
        Provider::Gemini => {
            let mut body = json!({
                "contents": req.messages.iter().map(|m| json!({
                    "role": if m.role == Role::Assistant { "model" } else { "user" },
                    "parts": [{ "text": m.content }],
                })).collect::<Vec<_>>(),
                "generationConfig": { "maxOutputTokens": max_tokens(req), "temperature": temperature },
            });
            if !req.system.trim().is_empty() {
                body["systemInstruction"] = json!({ "parts": [{ "text": req.system }] });
            }
            if req.json {
                body["generationConfig"]["responseMimeType"] = json!("application/json");
            }
            let model = req.model.trim().trim_start_matches("models/");
            if !model.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_')) {
                return Err("Nome de modelo inválido.".into());
            }
            HttpCall {
                url: format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"),
                headers: vec![("x-goog-api-key", key()?.to_string())],
                body,
            }
        }
        Provider::Ollama => {
            let mut body = json!({
                "model": req.model.trim(),
                "messages": openai_messages(req),
                "stream": false,
                "options": { "temperature": temperature, "num_predict": max_tokens(req) },
            });
            if req.json {
                body["format"] = json!("json");
            }
            HttpCall { url: format!("{OLLAMA}/api/chat"), headers: vec![], body }
        }
    })
}

pub fn parse_completion(provider: Provider, model: &str, v: &Value) -> Result<Completion, String> {
    let u = |p: &str| v.pointer(p).and_then(Value::as_u64);
    let (text, input_tokens, output_tokens) = match provider {
        Provider::OpenRouter | Provider::OpenAi => (
            v.pointer("/choices/0/message/content").and_then(Value::as_str).map(str::to_string),
            u("/usage/prompt_tokens"),
            u("/usage/completion_tokens"),
        ),
        Provider::Anthropic => (
            v.get("content").and_then(Value::as_array).map(|parts| {
                parts.iter().filter_map(|p| (p.get("type")? == "text").then(|| p.get("text")?.as_str()).flatten()).collect::<Vec<_>>().join("")
            }),
            u("/usage/input_tokens"),
            u("/usage/output_tokens"),
        ),
        Provider::Gemini => (
            v.pointer("/candidates/0/content/parts").and_then(Value::as_array).map(|parts| {
                parts.iter().filter_map(|p| p.get("text")?.as_str()).collect::<Vec<_>>().join("")
            }),
            u("/usageMetadata/promptTokenCount"),
            u("/usageMetadata/candidatesTokenCount"),
        ),
        Provider::Ollama => (
            v.pointer("/message/content").and_then(Value::as_str).map(str::to_string),
            u("/prompt_eval_count"),
            u("/eval_count"),
        ),
    };
    let text = text.filter(|t| !t.trim().is_empty()).ok_or_else(|| {
        if v.pointer("/promptFeedback/blockReason").is_some() || v.pointer("/candidates/0/finishReason").and_then(Value::as_str) == Some("SAFETY") {
            "O provedor recusou responder a este conteúdo.".to_string()
        } else {
            "O provedor respondeu sem texto. Tente de novo ou escolha outro modelo.".to_string()
        }
    })?;
    let model = v.get("model").and_then(Value::as_str).unwrap_or(model).to_string();
    Ok(Completion { text, model, input_tokens, output_tokens })
}

/// A message a person can act on, from a provider's HTTP status and body.
pub fn http_error(provider: Provider, status: u16, body: &Value) -> String {
    let detail = body
        .pointer("/error/message")
        .or_else(|| body.pointer("/error"))
        .and_then(Value::as_str)
        .map(|m| m.chars().take(240).collect::<String>());
    let base = match status {
        400 => "O provedor recusou o pedido".to_string(),
        401 | 403 => match provider {
            Provider::OpenRouter => "O OpenRouter recusou a conexão. Conecte de novo em Configurações → Conexões de IA".into(),
            _ => "A chave foi recusada pelo provedor. Confira ou troque a chave em Configurações → Conexões de IA".into(),
        },
        402 => "Sem créditos no provedor para este modelo. Escolha um modelo gratuito ou adicione créditos na sua conta".into(),
        404 => "O provedor não encontrou este modelo. Escolha outro".into(),
        408 | 504 => "O provedor demorou demais para responder. Tente de novo".into(),
        429 => "Limite de uso do provedor atingido. Espere um pouco ou escolha outro modelo".into(),
        500..=599 => "O provedor está com problemas agora. Tente mais tarde".into(),
        _ => format!("O provedor respondeu com erro {status}"),
    };
    match detail {
        Some(d) if status == 400 || status == 404 => format!("{base}: {d}"),
        _ => format!("{base}."),
    }
}

pub fn client() -> Result<reqwest::Client, String> {
    // reqwest is built without a default crypto provider; use ring, as the
    // updater does, so the app ships one TLS stack.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .timeout(TIMEOUT)
        .user_agent(concat!("IMUNIXX/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("não foi possível preparar a conexão: {e}"))
}

pub async fn send(client: &reqwest::Client, call: HttpCall) -> Result<(u16, Value), String> {
    let mut rb = client.post(&call.url).json(&call.body);
    for (k, v) in &call.headers {
        rb = rb.header(*k, v);
    }
    let res = rb.send().await.map_err(network_error)?;
    let status = res.status().as_u16();
    let body = res.json::<Value>().await.unwrap_or(Value::Null);
    Ok((status, body))
}

pub fn network_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "O provedor demorou demais para responder. Tente de novo.".into()
    } else if e.is_connect() {
        "Sem conexão com o provedor. Confira a internet (ou se o Ollama está aberto).".into()
    } else {
        "Falha de rede ao falar com o provedor.".into()
    }
}

pub async fn complete(client: &reqwest::Client, req: &CompletionRequest, key: Option<&str>) -> Result<Completion, String> {
    let call = build_completion(req, key)?;
    let (status, body) = send(client, call).await?;
    log::info!("ai request: provider={} status={status}", req.provider.id());
    if !(200..300).contains(&status) {
        return Err(http_error(req.provider, status, &body));
    }
    parse_completion(req.provider, req.model.trim(), &body)
}

/// Models offered by the provider. OpenRouter's list is public; the others use the key.
pub async fn list_models(client: &reqwest::Client, provider: Provider, key: Option<&str>) -> Result<Vec<ModelInfo>, String> {
    let (url, headers): (String, Vec<(&str, String)>) = match provider {
        Provider::OpenRouter => ("https://openrouter.ai/api/v1/models".into(), vec![]),
        Provider::Ollama => (format!("{OLLAMA}/api/tags"), vec![]),
        Provider::OpenAi => ("https://api.openai.com/v1/models".into(), vec![("Authorization", format!("Bearer {}", key.unwrap_or_default()))]),
        Provider::Anthropic => (
            "https://api.anthropic.com/v1/models?limit=100".into(),
            vec![("x-api-key", key.unwrap_or_default().to_string()), ("anthropic-version", "2023-06-01".into())],
        ),
        Provider::Gemini => (
            "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200".into(),
            vec![("x-goog-api-key", key.unwrap_or_default().to_string())],
        ),
    };
    if provider.needs_key() && provider != Provider::OpenRouter && key.is_none() {
        return Err("Conecte este provedor antes de usar.".into());
    }
    let mut rb = client.get(&url).timeout(Duration::from_secs(20));
    for (k, v) in &headers {
        rb = rb.header(*k, v);
    }
    let res = rb.send().await.map_err(network_error)?;
    let status = res.status().as_u16();
    let body = res.json::<Value>().await.unwrap_or(Value::Null);
    if !(200..300).contains(&status) {
        return Err(http_error(provider, status, &body));
    }
    Ok(parse_models(provider, &body))
}

pub fn parse_models(provider: Provider, v: &Value) -> Vec<ModelInfo> {
    let s = |x: &Value, k: &str| x.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    let mut out: Vec<ModelInfo> = match provider {
        Provider::OpenRouter => v
            .get("data")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|m| {
                let price = |k: &str| m.pointer(&format!("/pricing/{k}")).and_then(Value::as_str).map(|p| p.parse::<f64>().unwrap_or(1.0) == 0.0);
                ModelInfo { id: s(m, "id"), name: s(m, "name"), free: price("prompt") == Some(true) && price("completion") == Some(true) }
            })
            .collect(),
        Provider::Ollama => v
            .get("models")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|m| ModelInfo { id: s(m, "name"), name: s(m, "name"), free: true })
            .collect(),
        Provider::OpenAi => v
            .get("data")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|m| s(m, "id"))
            .filter(|id| id.starts_with("gpt-") || id.starts_with("o") && id.chars().nth(1).is_some_and(|c| c.is_ascii_digit()))
            .filter(|id| !id.contains("audio") && !id.contains("realtime") && !id.contains("transcribe") && !id.contains("tts") && !id.contains("image"))
            .map(|id| ModelInfo { name: id.clone(), id, free: false })
            .collect(),
        Provider::Anthropic => v
            .get("data")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|m| ModelInfo { id: s(m, "id"), name: s(m, "display_name"), free: false })
            .collect(),
        Provider::Gemini => v
            .get("models")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|m| {
                m.get("supportedGenerationMethods")
                    .and_then(Value::as_array)
                    .is_some_and(|a| a.iter().any(|x| x == "generateContent"))
            })
            .map(|m| ModelInfo { id: s(m, "name").trim_start_matches("models/").to_string(), name: s(m, "displayName"), free: false })
            .collect(),
    };
    out.retain(|m| !m.id.is_empty());
    for m in &mut out {
        if m.name.is_empty() {
            m.name = m.id.clone();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(provider: Provider) -> CompletionRequest {
        CompletionRequest {
            provider,
            model: "m-1".into(),
            system: "Você é útil.".into(),
            messages: vec![Message { role: Role::User, content: "Oi".into() }],
            max_tokens: Some(99_999),
            temperature: None,
            json: true,
        }
    }

    #[test]
    fn builds_each_provider() {
        let c = build_completion(&req(Provider::OpenRouter), Some("sk-or-1")).unwrap();
        assert_eq!(c.url, "https://openrouter.ai/api/v1/chat/completions");
        assert_eq!(c.headers[0], ("Authorization", "Bearer sk-or-1".to_string()));
        assert_eq!(c.body["messages"][0]["role"], "system");
        assert_eq!(c.body["max_tokens"], MAX_OUTPUT_TOKENS);
        assert_eq!(c.body["response_format"]["type"], "json_object");

        let c = build_completion(&req(Provider::Anthropic), Some("sk-ant-1")).unwrap();
        assert_eq!(c.body["system"], "Você é útil.");
        assert_eq!(c.body["messages"][0]["role"], "user");
        assert!(c.headers.contains(&("x-api-key", "sk-ant-1".to_string())));

        let c = build_completion(&req(Provider::Gemini), Some("AIza")).unwrap();
        assert!(c.url.ends_with("/models/m-1:generateContent"));
        assert_eq!(c.body["systemInstruction"]["parts"][0]["text"], "Você é útil.");
        assert_eq!(c.body["generationConfig"]["responseMimeType"], "application/json");

        let c = build_completion(&req(Provider::Ollama), None).unwrap();
        assert_eq!(c.url, "http://127.0.0.1:11434/api/chat");
        assert_eq!(c.body["stream"], false);
        assert!(c.headers.is_empty());
    }

    #[test]
    fn refuses_bad_requests() {
        assert!(build_completion(&req(Provider::OpenAi), None).unwrap_err().contains("Conecte"));
        let mut r = req(Provider::Ollama);
        r.model = " ".into();
        assert!(build_completion(&r, None).is_err());
        let mut r = req(Provider::Ollama);
        r.messages[0].content = "x".repeat(MAX_INPUT_CHARS + 1);
        assert!(build_completion(&r, None).unwrap_err().contains("limite"));
        let mut r = req(Provider::Gemini);
        r.model = "../x".into();
        assert!(build_completion(&r, Some("k")).is_err());
    }

    #[test]
    fn parses_each_provider() {
        let openai = json!({ "model": "gpt-x", "choices": [{ "message": { "content": "olá" } }], "usage": { "prompt_tokens": 3, "completion_tokens": 1 } });
        assert_eq!(
            parse_completion(Provider::OpenAi, "m", &openai).unwrap(),
            Completion { text: "olá".into(), model: "gpt-x".into(), input_tokens: Some(3), output_tokens: Some(1) }
        );
        let anthropic = json!({ "content": [{ "type": "text", "text": "a" }, { "type": "text", "text": "b" }], "usage": { "input_tokens": 1, "output_tokens": 2 } });
        assert_eq!(parse_completion(Provider::Anthropic, "m", &anthropic).unwrap().text, "ab");
        let gemini = json!({ "candidates": [{ "content": { "parts": [{ "text": "g" }] } }] });
        assert_eq!(parse_completion(Provider::Gemini, "m", &gemini).unwrap().model, "m");
        let blocked = json!({ "promptFeedback": { "blockReason": "SAFETY" } });
        assert!(parse_completion(Provider::Gemini, "m", &blocked).unwrap_err().contains("recusou"));
        let ollama = json!({ "message": { "content": "l" }, "eval_count": 5 });
        assert_eq!(parse_completion(Provider::Ollama, "m", &ollama).unwrap().output_tokens, Some(5));
    }

    #[test]
    fn errors_say_what_to_do() {
        assert!(http_error(Provider::OpenAi, 401, &Value::Null).contains("chave"));
        assert!(http_error(Provider::OpenRouter, 402, &Value::Null).contains("créditos"));
        let body = json!({ "error": { "message": "model not found" } });
        assert!(http_error(Provider::OpenAi, 404, &body).ends_with("model not found"));
    }

    #[test]
    fn model_lists() {
        let or = json!({ "data": [
            { "id": "meta/llama:free", "name": "Llama", "pricing": { "prompt": "0", "completion": "0" } },
            { "id": "openai/gpt", "name": "GPT", "pricing": { "prompt": "0.000001", "completion": "0.000002" } }
        ] });
        let m = parse_models(Provider::OpenRouter, &or);
        assert_eq!(m.iter().map(|x| x.free).collect::<Vec<_>>(), vec![true, false]);
        let oa = json!({ "data": [{ "id": "gpt-5" }, { "id": "o4-mini" }, { "id": "whisper-1" }, { "id": "gpt-4o-audio" }] });
        assert_eq!(parse_models(Provider::OpenAi, &oa).iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), vec!["gpt-5", "o4-mini"]);
        let ge = json!({ "models": [
            { "name": "models/gemini-x", "displayName": "Gemini X", "supportedGenerationMethods": ["generateContent"] },
            { "name": "models/embed", "supportedGenerationMethods": ["embedContent"] }
        ] });
        assert_eq!(parse_models(Provider::Gemini, &ge)[0].id, "gemini-x");
    }
}
