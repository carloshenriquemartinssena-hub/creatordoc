# ADR 0018 — Assistente (conversa com a IA dentro do app)

**Status:** aceito (22/12/2026), pedido do responsável pelo produto para a 0.9.0:
"um campo como o ChatGPT, dentro do aplicativo, conforme as informações estiverem lá".

## Contexto
- As ações de IA (ADR 0009) já usam a IA que o usuário conectou (OpenRouter,
  Ollama, OpenAI, Anthropic, Gemini), com chave no cofre e rede só no Rust.
- Uma conversa precisa de respostas que aparecem enquanto são escritas, de
  histórico e de acesso ao que está no app, sem quebrar as regras: nada de IA em
  segundo plano, mostrar o que sai antes de enviar, nada muda sem o usuário.

## Decisão
- **Streaming no Rust** (`src-tauri/src/ai/stream.rs`): o mesmo pedido dos provedores
  com `stream: true` (SSE do OpenAI/OpenRouter/Anthropic/Gemini, NDJSON do Ollama).
  Comando `ai_chat_stream` emite `ai:stream` {id, text} por pedaço e devolve a
  resposta inteira; `ai_chat_stop` interrompe e guarda o que já veio. Limites de
  entrada e saída iguais aos das outras ações.
- **Conversas** (`migrations/0009_assistant.sql`): `assistant_threads` e
  `assistant_messages`, sincronizáveis, com exclusão lógica (apagar tem desfazer).
  Cada mensagem guarda provedor, modelo, o resumo do que foi junto e as ações já
  aplicadas.
- **O que vai junto** (`src/services/assistant/context.ts`): o usuário escolhe as
  fontes (perfil, conteúdos, ideias, agenda e um "conteúdo em foco" inteiro). Há
  limites (60 conteúdos, 60 ideias, 30 dias de agenda, 40 mil caracteres de
  conversa). A linha "vai enviar" e o "ver tudo" mostram cada parte antes; a primeira
  vez por provedor pede consentimento (o mesmo diálogo das outras ações).
- **Ações sugeridas** (`src/services/assistant/actions.ts`): a IA escreve blocos
  ```imunixx com `nova_ideia`, `novo_conteudo`, `editar_conteudo` ou `editar_ideia`.
  Itens são citados por referência curta (`c:`/`i:` + 8 dígitos do id) e só são
  aplicados se a referência apontar para um único item vivo. A tela mostra antes e
  depois; nada é aplicado sem o toque do usuário e nada pode ser apagado por essa via.
- **Markdown** próprio e mínimo, sem HTML vindo da resposta.
- **Celular:** não há cofre de IA no Android; as conversas sincronizadas podem ser
  lidas, e a tela explica que enviar é no computador.

## Consequências
- Custo zero para o desenvolvedor: classe A (Ollama) ou B (provedor do usuário).
- Conectar a IA por MCP (pedido do responsável) fica para depois, quando houver um
  jeito seguro e local de expor as ferramentas do app.
