//! Answers that arrive while the model writes them (the Assistant, 0.9.0).
//! Each provider streams in its own shape: server-sent events for OpenRouter,
//! OpenAI, Anthropic and Gemini, one JSON object per line for Ollama. The
//! decoder turns any of them into text pieces plus the final completion, and
//! knows nothing about the network, so it is tested on recorded shapes.

use std::time::Duration;

use serde_json::{json, Value};

use super::{build_completion, http_error, network_error, Completion, CompletionRequest, HttpCall, Provider};

/// Longest a whole answer may take.
pub const STREAM_TIMEOUT: Duration = Duration::from_secs(600);
/// Longest the provider may stay silent in the middle of an answer.
pub const IDLE: Duration = Duration::from_secs(90);
const TICK: Duration = Duration::from_millis(250);

/// The same request as a plain completion, asking the provider to stream.
pub fn build_stream(req: &CompletionRequest, key: Option<&str>) -> Result<HttpCall, String> {
    let mut call = build_completion(req, key)?;
    match req.provider {
        Provider::OpenRouter => call.body["stream"] = json!(true),
        Provider::OpenAi => {
            call.body["stream"] = json!(true);
            call.body["stream_options"] = json!({ "include_usage": true });
        }
        Provider::Anthropic | Provider::Ollama => call.body["stream"] = json!(true),
        Provider::Gemini => {
            call.url = call.url.replace(":generateContent", ":streamGenerateContent?alt=sse");
        }
    }
    Ok(call)
}

pub fn client() -> Result<reqwest::Client, String> {
    crate::net::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(STREAM_TIMEOUT)
        .build()
        .map_err(|e| format!("não foi possível preparar a conexão: {e}"))
}

#[derive(Debug)]
pub struct Decoder {
    provider: Provider,
    pending: Vec<u8>,
    text: String,
    model: Option<String>,
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    error: Option<String>,
    refused: bool,
}

impl Decoder {
    pub fn new(provider: Provider) -> Self {
        Self { provider, pending: Vec::new(), text: String::new(), model: None, input_tokens: None, output_tokens: None, error: None, refused: false }
    }

    /// Feeds bytes as they arrive; returns the new pieces of text, in order.
    /// Lines are decoded only once complete, so a character split between two
    /// network packets is never broken.
    pub fn push(&mut self, bytes: &[u8]) -> Vec<String> {
        self.pending.extend_from_slice(bytes);
        let mut out = Vec::new();
        while let Some(end) = self.pending.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = self.pending.drain(..=end).collect();
            let line = String::from_utf8_lossy(&line);
            if let Some(piece) = self.line(line.trim_end_matches(['\r', '\n'])) {
                out.push(piece);
            }
        }
        out
    }

    /// What the provider said went wrong in the middle of the stream, if anything.
    pub fn error(&self) -> Option<&str> {
        self.error.as_deref()
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    fn line(&mut self, line: &str) -> Option<String> {
        let payload = if self.provider == Provider::Ollama {
            line.trim()
        } else {
            // Server-sent events: only "data:" lines carry content.
            line.strip_prefix("data:")?.trim()
        };
        if payload.is_empty() || payload == "[DONE]" {
            return None;
        }
        let v: Value = serde_json::from_str(payload).ok()?;
        let piece = self.event(&v);
        let piece = piece.filter(|p| !p.is_empty())?;
        self.text.push_str(&piece);
        Some(piece)
    }

    fn event(&mut self, v: &Value) -> Option<String> {
        let u = |p: &str| v.pointer(p).and_then(Value::as_u64);
        let s = |p: &str| v.pointer(p).and_then(Value::as_str).map(str::to_string);
        if let Some(m) = s("/error/message").or_else(|| s("/error")) {
            self.error = Some(m.chars().take(240).collect());
            return None;
        }
        match self.provider {
            Provider::OpenRouter | Provider::OpenAi => {
                if self.model.is_none() {
                    self.model = s("/model");
                }
                if let Some(n) = u("/usage/prompt_tokens") {
                    self.input_tokens = Some(n);
                }
                if let Some(n) = u("/usage/completion_tokens") {
                    self.output_tokens = Some(n);
                }
                s("/choices/0/delta/content")
            }
            Provider::Anthropic => match v.get("type").and_then(Value::as_str) {
                Some("message_start") => {
                    self.model = s("/message/model");
                    self.input_tokens = u("/message/usage/input_tokens");
                    None
                }
                Some("message_delta") => {
                    self.output_tokens = u("/usage/output_tokens");
                    None
                }
                Some("content_block_delta") => s("/delta/text"),
                _ => None,
            },
            Provider::Gemini => {
                if v.pointer("/promptFeedback/blockReason").is_some() || s("/candidates/0/finishReason").as_deref() == Some("SAFETY") {
                    self.refused = true;
                }
                if let Some(n) = u("/usageMetadata/promptTokenCount") {
                    self.input_tokens = Some(n);
                }
                if let Some(n) = u("/usageMetadata/candidatesTokenCount") {
                    self.output_tokens = Some(n);
                }
                if let Some(m) = s("/modelVersion") {
                    self.model = Some(m);
                }
                let parts = v.pointer("/candidates/0/content/parts").and_then(Value::as_array)?;
                Some(parts.iter().filter_map(|p| p.get("text")?.as_str()).collect::<String>())
            }
            Provider::Ollama => {
                if v.get("done").and_then(Value::as_bool) == Some(true) {
                    self.input_tokens = u("/prompt_eval_count");
                    self.output_tokens = u("/eval_count");
                }
                if self.model.is_none() {
                    self.model = s("/model");
                }
                s("/message/content")
            }
        }
    }

    /// The whole answer. `stopped`: the person stopped it, so a short or empty
    /// answer is what they asked for, not an error.
    pub fn finish(mut self, model: &str, stopped: bool) -> Result<Completion, String> {
        // A last line without its newline.
        if !self.pending.is_empty() {
            let rest = std::mem::take(&mut self.pending);
            let rest = String::from_utf8_lossy(&rest).into_owned();
            self.line(rest.trim_end());
        }
        if !stopped && self.text.trim().is_empty() {
            return Err(match (self.error, self.refused) {
                (Some(e), _) => format!("O provedor interrompeu a resposta: {e}"),
                (None, true) => "O provedor recusou responder a este conteúdo.".into(),
                (None, false) => "O provedor respondeu sem texto. Tente de novo ou escolha outro modelo.".into(),
            });
        }
        if let (Some(e), false) = (&self.error, stopped) {
            // Part of the answer came before the provider gave up: keep it, and say so.
            self.text.push_str(&format!("\n\n_(O provedor interrompeu a resposta: {e})_"));
        }
        Ok(Completion {
            text: self.text,
            model: self.model.unwrap_or_else(|| model.to_string()),
            input_tokens: self.input_tokens,
            output_tokens: self.output_tokens,
        })
    }
}

/// Sends a streaming request and hands each piece of text to `on_piece` as it
/// arrives. `stop` is checked between pieces; a stopped answer keeps what
/// was already written.
pub async fn run(
    client: &reqwest::Client,
    req: &CompletionRequest,
    key: Option<&str>,
    stop: &(dyn Fn() -> bool + Sync),
    on_piece: &mut (dyn FnMut(&str) + Send),
) -> Result<Completion, String> {
    let call = build_stream(req, key)?;
    run_call(client, call, req.provider, req.model.trim(), stop, on_piece).await
}

async fn run_call(
    client: &reqwest::Client,
    call: HttpCall,
    provider: Provider,
    model: &str,
    stop: &(dyn Fn() -> bool + Sync),
    on_piece: &mut (dyn FnMut(&str) + Send),
) -> Result<Completion, String> {
    let mut rb = client.post(&call.url).json(&call.body);
    for (k, v) in &call.headers {
        rb = rb.header(*k, v);
    }
    let mut res = rb.send().await.map_err(network_error)?;
    let status = res.status().as_u16();
    log::info!("ai stream: provider={} status={status}", provider.id());
    if !(200..300).contains(&status) {
        let body = res.json::<Value>().await.unwrap_or(Value::Null);
        return Err(http_error(provider, status, &body));
    }
    let mut decoder = Decoder::new(provider);
    let mut stopped = false;
    let mut silent = Duration::ZERO;
    loop {
        if stop() {
            stopped = true;
            break;
        }
        // Short waits, so a stop is noticed even while the provider is quiet.
        let next = match tokio::time::timeout(TICK, res.chunk()).await {
            Err(_) => {
                silent += TICK;
                if silent >= IDLE {
                    return Err("O provedor parou de responder no meio da resposta. Tente de novo.".into());
                }
                continue;
            }
            Ok(r) => r.map_err(network_error)?,
        };
        silent = Duration::ZERO;
        let Some(bytes) = next else { break };
        for piece in decoder.push(&bytes) {
            on_piece(&piece);
        }
        if decoder.error().is_some() && decoder.text().is_empty() {
            break;
        }
    }
    decoder.finish(model, stopped)
}

#[cfg(test)]
mod tests;
