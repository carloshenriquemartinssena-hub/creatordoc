use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use super::*;
use crate::ai::{Message, Role};

fn req(provider: Provider) -> CompletionRequest {
    CompletionRequest {
        provider,
        model: "m-1".into(),
        system: "Você ajuda.".into(),
        messages: vec![Message { role: Role::User, content: "Oi".into() }],
        max_tokens: Some(800),
        temperature: None,
        json: false,
    }
}

fn all(d: &mut Decoder, input: &str) -> Vec<String> {
    d.push(input.as_bytes())
}

#[test]
fn each_provider_is_asked_to_stream() {
    let c = build_stream(&req(Provider::OpenAi), Some("sk-x")).unwrap();
    assert_eq!(c.body["stream"], true);
    assert_eq!(c.body["stream_options"]["include_usage"], true);
    let c = build_stream(&req(Provider::OpenRouter), Some("sk-or-x")).unwrap();
    assert_eq!(c.body["stream"], true);
    let c = build_stream(&req(Provider::Anthropic), Some("sk-ant-x")).unwrap();
    assert_eq!(c.body["stream"], true);
    let c = build_stream(&req(Provider::Ollama), None).unwrap();
    assert_eq!(c.body["stream"], true);
    let c = build_stream(&req(Provider::Gemini), Some("AIza")).unwrap();
    assert!(c.url.ends_with("/models/m-1:streamGenerateContent?alt=sse"), "{}", c.url);
    assert!(build_stream(&req(Provider::OpenAi), None).is_err());
}

#[test]
fn openai_style_pieces_and_usage() {
    let mut d = Decoder::new(Provider::OpenRouter);
    let a = all(&mut d, ": OPENROUTER PROCESSING\n\ndata: {\"model\":\"x/y\",\"choices\":[{\"delta\":{\"role\":\"assistant\",\"content\":\"Olá\"}}]}\n\n");
    // A line split across two packets, with a multi-byte character cut in half.
    let line = "data: {\"choices\":[{\"delta\":{\"content\":\", você\"}}]}\n\n".as_bytes();
    let cut = line.iter().position(|&b| b == 0xC3).unwrap() + 1;
    let mut b = d.push(&line[..cut]);
    assert!(b.is_empty());
    b.extend(d.push(&line[cut..]));
    let c = all(&mut d, "data: {\"choices\":[{\"delta\":{}}],\"usage\":{\"prompt_tokens\":12,\"completion_tokens\":3}}\n\ndata: [DONE]\n\n");
    assert_eq!(a, vec!["Olá"]);
    assert_eq!(b, vec![", você"]);
    assert!(c.is_empty());
    let done = d.finish("pedido", false).unwrap();
    assert_eq!(done.text, "Olá, você");
    assert_eq!(done.model, "x/y");
    assert_eq!((done.input_tokens, done.output_tokens), (Some(12), Some(3)));
}

#[test]
fn anthropic_events() {
    let mut d = Decoder::new(Provider::Anthropic);
    let pieces = all(
        &mut d,
        concat!(
            "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"model\":\"claude-x\",\"usage\":{\"input_tokens\":20}}}\n\n",
            "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n",
            "event: ping\ndata: {\"type\":\"ping\"}\n\n",
            "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"Um \"}}\n\n",
            "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"roteiro\"}}\n\n",
            "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":7}}\n\n",
            "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n",
        ),
    );
    assert_eq!(pieces, vec!["Um ", "roteiro"]);
    let done = d.finish("pedido", false).unwrap();
    assert_eq!((done.text.as_str(), done.model.as_str()), ("Um roteiro", "claude-x"));
    assert_eq!((done.input_tokens, done.output_tokens), (Some(20), Some(7)));
}

#[test]
fn gemini_and_ollama() {
    let mut d = Decoder::new(Provider::Gemini);
    let p = all(
        &mut d,
        "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"Bom \"}]}}],\"modelVersion\":\"gemini-x\"}\r\n\r\ndata: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"dia\"}]},\"finishReason\":\"STOP\"}],\"usageMetadata\":{\"promptTokenCount\":5,\"candidatesTokenCount\":2}}\r\n\r\n",
    );
    assert_eq!(p, vec!["Bom ", "dia"]);
    let done = d.finish("pedido", false).unwrap();
    assert_eq!((done.text.as_str(), done.model.as_str(), done.output_tokens), ("Bom dia", "gemini-x", Some(2)));

    let mut d = Decoder::new(Provider::Ollama);
    let p = all(
        &mut d,
        "{\"model\":\"llama3\",\"message\":{\"role\":\"assistant\",\"content\":\"Oi\"},\"done\":false}\n{\"model\":\"llama3\",\"message\":{\"role\":\"assistant\",\"content\":\"\"},\"done\":true,\"prompt_eval_count\":9,\"eval_count\":1}",
    );
    assert_eq!(p, vec!["Oi"]);
    // The last line had no newline: finish still reads it.
    let done = d.finish("pedido", false).unwrap();
    assert_eq!((done.text.as_str(), done.input_tokens, done.output_tokens), ("Oi", Some(9), Some(1)));
}

#[test]
fn errors_and_refusals_say_so() {
    let mut d = Decoder::new(Provider::OpenRouter);
    all(&mut d, "data: {\"error\":{\"message\":\"Rate limit exceeded\",\"code\":429}}\n\n");
    assert_eq!(d.finish("m", false).unwrap_err(), "O provedor interrompeu a resposta: Rate limit exceeded");

    let mut d = Decoder::new(Provider::OpenAi);
    all(&mut d, "data: {\"choices\":[{\"delta\":{\"content\":\"Começo\"}}]}\n\ndata: {\"error\":{\"message\":\"overloaded\"}}\n\n");
    let done = d.finish("m", false).unwrap();
    assert!(done.text.starts_with("Começo\n\n_(O provedor interrompeu a resposta: overloaded)_"), "{}", done.text);

    let mut d = Decoder::new(Provider::Gemini);
    all(&mut d, "data: {\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}\n\n");
    assert_eq!(d.finish("m", false).unwrap_err(), "O provedor recusou responder a este conteúdo.");

    // Stopped before any text: not an error, just an empty answer.
    let d = Decoder::new(Provider::Anthropic);
    assert_eq!(d.finish("m", true).unwrap().text, "");
}

/// A one-shot HTTP server that answers with `head` and then each of `parts`,
/// pausing between them, and keeps the connection open for `linger` at the end.
async fn server(status: &'static str, parts: Vec<&'static str>, pause_ms: u64, linger_ms: u64) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let (mut sock, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 16 * 1024];
        let _ = sock.read(&mut buf).await;
        let head = format!("HTTP/1.1 {status}\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n");
        sock.write_all(head.as_bytes()).await.unwrap();
        for p in parts {
            let chunk = format!("{:x}\r\n{p}\r\n", p.len());
            if sock.write_all(chunk.as_bytes()).await.is_err() {
                return;
            }
            let _ = sock.flush().await;
            tokio::time::sleep(Duration::from_millis(pause_ms)).await;
        }
        tokio::time::sleep(Duration::from_millis(linger_ms)).await;
        let _ = sock.write_all(b"0\r\n\r\n").await;
    });
    format!("http://{addr}/v1/chat/completions")
}

fn call(url: String) -> HttpCall {
    HttpCall { url, headers: vec![("Authorization", "Bearer sk-x".into())], body: json!({ "stream": true }) }
}

#[tokio::test(flavor = "current_thread")]
async fn pieces_arrive_while_the_answer_is_written() {
    let url = server(
        "200 OK",
        vec![
            "data: {\"choices\":[{\"delta\":{\"content\":\"Três \"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"ideias\"}}]}\n\ndata: [DONE]\n\n",
        ],
        30,
        0,
    )
    .await;
    let client = crate::net::builder().build().unwrap();
    let mut seen = Vec::new();
    let done = run_call(&client, call(url), Provider::OpenAi, "m", &|| false, &mut |p| seen.push(p.to_string())).await.unwrap();
    assert_eq!(seen, vec!["Três ", "ideias"]);
    assert_eq!(done.text, "Três ideias");
}

#[tokio::test(flavor = "current_thread")]
async fn stop_keeps_what_was_written() {
    // The provider writes one piece and then goes quiet for a long time.
    let url = server("200 OK", vec!["data: {\"choices\":[{\"delta\":{\"content\":\"Parcial\"}}]}\n\n"], 0, 5_000).await;
    let client = crate::net::builder().build().unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let started = std::time::Instant::now();
    let done = run_call(&client, call(url), Provider::OpenAi, "m", &|| flag.load(Ordering::SeqCst), &mut |_| {
        stop.store(true, Ordering::SeqCst);
    })
    .await
    .unwrap();
    assert_eq!(done.text, "Parcial");
    assert!(started.elapsed() < Duration::from_secs(3), "stop took {:?}", started.elapsed());
}

#[tokio::test(flavor = "current_thread")]
async fn http_errors_are_explained() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let (mut sock, _) = listener.accept().await.unwrap();
        let mut buf = vec![0u8; 16 * 1024];
        let _ = sock.read(&mut buf).await;
        let body = "{\"error\":{\"message\":\"no credits\"}}";
        let res = format!("HTTP/1.1 402 Payment Required\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        sock.write_all(res.as_bytes()).await.unwrap();
    });
    let client = crate::net::builder().build().unwrap();
    let err = run_call(&client, call(format!("http://{addr}/x")), Provider::OpenRouter, "m", &|| false, &mut |_| {}).await.unwrap_err();
    assert!(err.starts_with("Sem créditos no provedor"), "{err}");
}
