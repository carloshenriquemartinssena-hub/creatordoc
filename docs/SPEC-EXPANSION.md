# CreatorDoc — Especificação de expansão e custo zero (fonte da verdade)

> Transcrição fiel e condensada do documento *CreatorDoc — Prompts de expansão,
> inteligência e arquitetura sem custos recorrentes obrigatórios* (15 páginas,
> recebido em 17/12/2026). Complementa `docs/SPEC.md`. **Em conflito sobre custos,
> credenciais, processamento externo ou liberação de recursos, a Parte 2 (§15)
> vence a Parte 1.** O plano de execução está em `docs/EXPANSION-PLAN.md`.

**Objetivo central:** evoluir o CreatorDoc como um sistema operacional pessoal para
criadores, mantendo arquitetura local-first, modular, segura e **sem dependência
obrigatória de serviços pagos operados pelo desenvolvedor**.

---

# Parte 1 — Expansion Master Prompt (inteligência, crescimento e produtividade)

## 1. Papel e instruções críticas
Arquiteto sênior, full-stack, designer de produto e especialista em integrações.
Trabalhar sobre o projeto existente:
- Não reconstruir do zero; não trocar a arquitetura sem motivo técnico documentado.
- Preservar funcionalidades, dados do usuário, estruturas do banco e identidade visual.
- Inspecionar o projeto antes de mudar; reutilizar componentes, serviços e padrões.
- Implementar de forma incremental.
- Nada de integração falsa ou publicação simulada; **nunca** exibir análises,
  tendências, recomendações ou resultados de API fabricados.
- Se a plataforma não fornece o dado, comunicar a limitação com clareza.
- Toda funcionalidade precisa de uma estratégia de implementação realista.
- **Antes de implementar:** avaliação técnica do projeto + plano de implementação.

## 2. Arquitetura do produto
Fluxo pretendido: descobrir oportunidades → identificar temas e formatos emergentes →
gerar ideias → organizar a produção → adaptar para cada plataforma → preparar e
publicar → medir desempenho → analisar produtividade e consistência → usar o
histórico para melhorar recomendações futuras.

**Creator Intelligence Layer** compartilhada, ligando os módulos: perfil do criador;
nicho e subnicho; formatos preferidos; público-alvo; região e idioma; plataformas
conectadas; histórico de desempenho; preferências de recomendação; frescor dos dados
e confiabilidade da fonte. Não duplicar a mesma informação entre módulos.

## 3. Módulo — Trend Radar
Descobrir temas, formatos, hashtags e oportunidades relevantes para cada criador.
- **A. Tendências por plataforma** (YouTube, TikTok, Instagram), com filtros:
  plataforma, nicho, subnicho, região, idioma, período, formato, popularidade ou
  crescimento, relevância para o criador.
- **B. Tendências entre plataformas:** visão unificada; identificar o assunto em
  comum e explicar como adaptar a cada plataforma. Não supor que uma tendência
  performa igual em todo lugar.
- **Cartão de tendência:** tema; categoria; plataformas onde foi detectado; região e
  idioma (quando houver); primeira detecção (se houver); última atualização;
  indicadores de crescimento (quando suportados); hashtags relacionadas; vídeos ou
  posts públicos relacionados; links originais; miniaturas ou prévias disponíveis;
  explicação da relevância; sugestões de adaptação; indicador de confiança.
  Mostrar miniatura e link direto quando possível; **não baixar, redistribuir nem
  incorporar vídeos de terceiros sem autorização**.
- **Trend Opportunity Score** (estimativa do CreatorDoc, não métrica oficial):
  crescimento recente, engajamento, recência, aparições repetidas, presença em várias
  plataformas, relevância para o nicho, compatibilidade com o público, confiabilidade
  do dado. **Não confundir visualizações acumuladas com crescimento atual.** Histórico
  insuficiente → marcar confiança limitada.
- **Fontes e restrições:** priorizar fontes oficiais e dados públicos permitidos
  (TikTok Creative Center, produtos de API aprovados pelo TikTok, YouTube Data API,
  APIs oficiais do Instagram, outros provedores autorizados). Proibido: contornar
  autenticação, raspar conteúdo restrito ou privado, contornar limites de taxa,
  automação de navegador não autorizada, fingir que um endpoint existe, prometer
  acesso completo que a plataforma não dá. Integração que exige aprovação → dizer
  claramente. **Camada de abstração de fontes** para novos provedores autorizados.

## 4. Módulo — Hashtag Intelligence
Recomendar hashtags por publicação e plataforma, **entendendo o conteúdo antes**.
Entradas: título, descrição, roteiro, tema, nicho, subnicho, público, plataforma,
região, idioma, tendência escolhida.
- Categorias: assunto específico; nicho; público; formato; regionais; tendência
  emergente.
- Para cada sugestão: relevância, compatibilidade com a plataforma, tema
  relacionado, fonte, data da última verificação, confiança. **Não inventar
  popularidade nem volume de busca**; sem dado confiável, sem números.
- Recomendações **independentes por plataforma**, respeitando as regras atuais de
  metadados de cada uma (não copiar a mesma lista).
- **Auto Fill** no Publisher: escolher a publicação → analisar → sugestões por
  plataforma → usuário revisa e escolhe → inserir no campo de metadado certo. O
  usuário mantém o controle; **nunca publicar automaticamente** por usar Auto Fill;
  relevância, não quantidade.

## 5. Módulo — Creator Analytics
Entender o desempenho real nas plataformas conectadas, além do total de views:
o que performa melhor, quais temas atraem, quais formatos engajam, quais
plataformas rendem mais, como evolui no tempo, o que testar a seguir.
- **Painel:** views; alcance ou impressões (quando houver); engajamento; curtidas,
  comentários e compartilhamentos; inscritos/seguidores ganhos; retenção (quando
  houver); frequência de publicação; evolução; comparação entre plataformas.
  **Só métricas que a plataforma fornece e autoriza.** Distinguir views, alcance,
  impressões, taxa de engajamento, tempo de exibição e retenção — não são
  intercambiáveis.
- **Comparativos:** por plataforma, tipo, tema, formato, data, período, publicação,
  série ou campanha; 7 dias vs. 7 anteriores, 30 vs. 30, evolução mensal, por
  categoria — sempre com períodos equivalentes e definições compatíveis.
- **Inteligência de desempenho:** padrões (temas com mais views, formatos com melhor
  retenção, o que gera comentários, o que traz seguidores, assuntos em queda,
  diferenças entre plataformas). Baseado em dado real; **não afirmar causalidade
  quando há só correlação**.
- **Recomendações acionáveis** (testar outro gancho, formato mais curto, virar
  série, adaptar para outra plataforma, investigar queda de retenção): cada uma
  explica a evidência; o criador pode descartar ou marcar como útil.

## 6. Módulo — Content Repurposer
Transformar um conteúdo original em versões por plataforma, preservando a ideia e
adaptando apresentação, estrutura e metadados (não duplicar o mesmo vídeo).
- **Entrada:** vídeo, áudio, roteiro ou texto existente; link da publicação (quando
  suportado); título e descrição. Usar arquivos locais sempre que possível; **uma URL
  de plataforma não dá permissão para baixar ou processar o conteúdo**.
- **Modos:** YouTube Shorts (gancho, título curto, descrição, metadados, estrutura,
  hashtags); TikTok (abertura forte, estrutura conversacional, legenda, hashtags,
  sugestões de edição); Instagram Reels (gancho, legenda, hashtags, estrutura visual,
  metadados). Tudo baseado nas especificações atuais das plataformas.
- **Transformações:** ideias-chave do roteiro; ganchos alternativos; introduções;
  títulos e descrições; roteiros mais curtos; cortes e timestamps (quando houver
  transcrição); legendas por plataforma; conceitos de miniatura/capa; série a partir
  de um assunto. Com IA: tudo revisável e editável; **nunca modificar ou publicar o
  arquivo original sem autorização explícita**.
- **Originalidade e qualidade:** preservar a mensagem; nada de afirmações enganosas,
  citações fabricadas ou depoimentos artificiais; evitar conteúdo repetitivo em
  massa; **checklist de qualidade** antes de exportar ou publicar.
- **Integração:** salvar versões como rascunho ligadas ao original; mandar para o
  Production Board, o Content Calendar e o Publisher; exportar texto e metadados;
  validar cada plataforma separadamente (formatos, durações, resoluções, metadados).

## 7. Módulo — Creator Productivity
Organizar o trabalho, entender hábitos de produção e manter um fluxo sustentável,
**sem virar rastreamento de atividade sem sentido**.
- **Painel:** ideias capturadas; roteiros criados; vídeos produzidos; publicações
  concluídas; publicações agendadas; tempo de produção (quando registrado); tarefas
  concluídas e pendentes; consistência; metas atingidas.
- **Registro de atividades** (manual ou automático, dentro do CreatorDoc): ideia,
  roteiro, gravação, edição, miniatura, preparação, publicação, reaproveitamento.
  Automático **só dentro do CreatorDoc**, salvo integração autorizada; nada de
  monitoramento invasivo.
- **Metas** (ex.: 3 vídeos/semana, 10 roteiros/mês, 5 sessões de edição, constância
  em plataformas escolhidas, desenvolver uma série) com progresso e histórico.
- **Heatmap de produtividade:** estender o heatmap existente (ideias, sessões de
  produção, conteúdos concluídos, publicações, distribuição), com filtro por tipo e
  período. **Não premiar quantidade:** muitas ideias sem nada concluído não é
  produtividade.
- **Insights de fluxo:** muitas ideias paradas; gargalo na produção; queda na
  frequência; muito tempo numa etapa. Baseados em dados registrados, **sem linguagem
  de julgamento** nem diagnósticos sem base.

## 8. Perfil do criador compartilhado
Usado por todos os módulos novos: nicho principal; até dois nichos secundários;
descrição do público; idioma; região; plataformas preferidas; formatos preferidos;
objetivos de conteúdo; frequência de publicação; temas a evitar; estilo de
comunicação. Editável a qualquer momento.
**Learn From My Content** (opcional, onde houver suporte): analisar dados autorizados
das contas conectadas — pedir permissões adequadas e explicar o que é analisado;
poder desligar; não acessar mensagens privadas; não coletar dados pessoais
desnecessários; não usar credenciais fora dos fluxos autorizados.

## 9. Segurança, privacidade e conformidade (obrigatório)
- **Autenticação:** OAuth oficial com escopos mínimos; tokens no armazenamento
  seguro do sistema; nunca senha em texto puro; **nunca expor tokens no frontend**;
  expiração e renovação; desconectar e revogar; apagar credenciais ao desconectar.
- **APIs:** só oficiais e provedores autorizados; respeitar limites, permissões,
  propriedade e direitos autorais; políticas atuais; retry com backoff; tratar cota
  esgotada, permissão revogada e endpoint indisponível; lógica isolada por plataforma.
  Proibido: raspagem não autorizada, contas falsas, engajamento automatizado, likes
  ou views artificiais, coleta não autorizada de seguidores, contornar restrições,
  evadir detecção, baixar mídia protegida.
- **Dados:** dados pessoais locais por padrão; criptografar o que for sensível;
  não subir conteúdo a servidor central sem necessidade; mídia temporária só quando
  exigida por integração autorizada, apagada depois; políticas claras de retenção,
  exportação e exclusão; não registrar segredos nem conteúdo privado em log.
- **IA:** sugestões de IA identificáveis como sugestões; nunca apresentadas como dado
  verificado. Distinguir dado oficial da plataforma, informação pública, dado de
  terceiro, cálculo do CreatorDoc e sugestão de IA.

## 10. Experiência e design
Manter a identidade visual; módulos como partes de um mesmo app profissional:
navegação consistente, layouts responsivos, hierarquia clara, estados vazios, de
carregamento e de erro úteis, controles acessíveis, busca e filtros, **atribuição de
fonte e indicador de "atualizado em"**, tooltips para métricas complexas, onboarding.
Sem painéis poluídos nem gráficos decorativos; priorizar o que leva a decisões.

## 11. Requisitos técnicos
Preservar React, TypeScript, Tailwind, Tauri 2, Rust e SQLite. Serviços modulares.
Estrutura sugerida (adaptar à existente, sem duplicar): `creator-profile/`,
`trend-radar/`, `hashtag-intelligence/`, `creator-analytics/`, `content-repurposer/`,
`creator-productivity/`, `platform-integrations/`, `creator-intelligence/`, `shared/`.
- **Banco:** migrações novas; entidades possíveis: `creator_profiles`,
  `trend_observations`, `trend_sources`, `hashtag_recommendations`,
  `analytics_snapshots`, `content_performance`, `repurposed_content`,
  `productivity_events`, `productivity_goals`, `recommendation_feedback`. Índices,
  relações e timestamps; nada destrutivo; preservar dados.
- **Confiabilidade:** validação; tratamento de erro; log sem dado sensível; testes
  automatizados e de migração; testes de integração com respostas de API simuladas;
  estados claros de falha de API; comportamento offline. **Dado simulado só em
  ambiente de desenvolvimento e teste, claramente identificado.**

## 12. Fases (não implementar tudo de uma vez)
- **A — Fundação:** inspecionar arquitetura e módulos; desenhar o Perfil do Criador;
  abstrações de integração; migrações; fronteiras de segurança.
- **B — Creator Productivity:** painel, metas, registro de atividades, heatmap,
  insights de fluxo.
- **C — Creator Analytics:** métricas das contas conectadas, snapshots históricos,
  comparação entre plataformas, desempenho por conteúdo, recomendações acionáveis.
- **D — Trend Radar:** fontes autorizadas iniciais, descoberta por plataforma,
  comparação entre plataformas, score, atribuição de fonte.
- **E — Hashtag Intelligence:** análise do conteúdo, sugestões por plataforma,
  categorias, Auto Fill no Publisher.
- **F — Content Repurposer:** entrada, análise de roteiro, adaptações, rascunhos,
  integração com Board e Publisher.
- **G — Qualidade e segurança:** testes ponta a ponta, verificação de permissões,
  revisão de conformidade de API, integridade do banco, desempenho, documentação.

## 13. Regras de desenvolvimento
Antes de codar: inspecionar o repositório, ler a documentação, entender o banco,
identificar componentes, integrações e convenções de design, documentar riscos e
dependências. Durante: incrementos pequenos e verificáveis; não quebrar módulos nem
mudar comportamento em silêncio; evitar dependências desnecessárias; testar cada
módulo antes de seguir. Quando a API não oferece algo: explicar a limitação,
identificar alternativas autorizadas, implementar só o suportado, marcar o
indisponível, **sem gambiarra falsa**. Ao fim de cada fase: funcionalidades, arquivos
criados/alterados, mudanças no banco, APIs e permissões exigidas, testes, limitações
conhecidas, pendências.

## 14. Objetivo final
Sistema operacional completo para criadores: descobrir oportunidades, entender o
nicho, identificar tendências, achar hashtags relevantes, gerar e adaptar conteúdo,
organizar a produção, publicar por integrações autorizadas, medir resultados reais,
entender a produtividade, melhorar a estratégia com evidência.
**Não otimizar pelo número de funcionalidades; otimizar pela qualidade das decisões
e do fluxo do criador.** Começar auditando o projeto e apresentando o plano técnico.

---

# Parte 2 — Arquitetura de custo operacional zero e IA do próprio usuário

> Tem prioridade sempre que uma implementação puder criar custo recorrente para o
> desenvolvedor ou exigir infraestrutura paga dele.

## 15. Regra de negócio central
**Zero custo operacional recorrente obrigatório para o desenvolvedor.** O
desenvolvedor não paga uso de API de IA, inferência, processamento de IA, bases pagas
de tendências ou hashtags, processamento de mídia na nuvem, armazenamento central de
conteúdo, consumo externo por usuário nem assinaturas de terceiros necessárias ao
núcleo. Prioridade: execução local, credenciais do próprio usuário, integrações
opcionais e provedores configuráveis. **Uma funcionalidade que exige serviço pago
nunca cria obrigação financeira silenciosa para o desenvolvedor.**

### 15.1 AI Provider Manager (IA do próprio usuário)
Cada usuário configura seu provedor com suas credenciais; o desenvolvedor não fornece
nem paga chaves. Suporte a: modelos locais; APIs compatíveis com OpenAI; integrações
compatíveis com Anthropic; Google AI; outros por adaptadores independentes; endpoints
personalizados quando técnica e seguramente viável. **Não supor formato único:
adaptadores independentes.** Cada configuração: nome, endpoint, método de
autenticação, chave do usuário (quando houver), modelos disponíveis, modelo
escolhido, status da conexão, uso (se o provedor informar). O usuário pode
adicionar, testar a conexão, escolher modelo, trocar, desativar, remover
credenciais e usar modelos locais sem chamadas externas.

### 15.2 Transparência de custo de IA
Antes de usar um provedor externo, explicar: provedor e modelo escolhidos; que o
provedor pode cobrar do usuário; que o desenvolvedor não paga esse uso; que o
processamento externo pode transmitir o conteúdo do usuário ao provedor. Nunca
iniciar requisição paga sem configuração explícita; não prometer que é grátis só
porque há camada gratuita; **nenhum consumo de IA oculto em segundo plano**; quando
possível, estimar o custo antes (sempre rotulado como estimativa); permitir desligar
a IA externa por completo.

### 15.3 Prioridade da IA local
Preferir inferência local (Ollama, endpoints locais compatíveis com OpenAI, outros
runtimes). Sem servidor do desenvolvedor. Informar requisitos de hardware, tamanho
do modelo, memória, desempenho esperado e armazenamento. **Não baixar modelos grandes
sem consentimento**; o usuário escolhe instalar ou usar.

### 15.4 Segurança de credenciais (obrigatório)
Nunca chave do desenvolvedor no código nem credenciais privadas no app; **nunca chave
do usuário em campo de texto do SQLite** — Windows Credential Manager ou cofre
equivalente (e equivalente no mobile); nunca em logs; nunca enviada a servidor do
desenvolvedor nem a serviços não relacionados; apagar ao remover o provedor. Se o
provedor exige segredo só de backend ou fluxo no servidor: **não expor o segredo no
app e não criar um proxy do desenvolvedor só para fazer a integração parecer
funcionar**.

### 15.5 Firewall de custo do desenvolvedor
Antes de cada integração externa, classificar:
- **A.** Totalmente local.
- **B.** Serviço externo pago diretamente pelo usuário.
- **C.** Serviço externo com acesso gratuito realmente utilizável.
- **D.** Exige infraestrutura do desenvolvedor ou gasto recorrente dele.

**Classe D não pode ser ativada em produção sem autorização futura explícita.** Nada
de nuvem obrigatória para o que funciona localmente. Se um terceiro mudar preço ou
termos, a integração falha com segurança e clareza, sem gerar custo inesperado.

### 15.6 Desenvolvimento sem ativação pública
Feature flags centralizadas. Começam restritos: Trend Radar avançado; provedores
pagos de tendências; Hashtag Intelligence avançado com dado pago externo; Content
Repurposer na nuvem; IA dependente de consumo de API do desenvolvedor; outras
integrações com gasto recorrente do desenvolvedor. Código, interface, banco e
abstrações podem ser desenvolvidos e testados, mas **ficam inacessíveis aos usuários
até uma atualização futura autorizar a liberação**:
- não aparecem na navegação normal; não executam por chamadas internas diretas;
- não parecem funcionar com dado falso; não iniciam requisições externas; não
  consomem serviços pagos;
- acesso de desenvolvimento/teste separado do de produção; identificadores explícitos
  de recurso; dependências e requisitos de liberação documentados.
A liberação vem por **atualização assinada do app** com flags aplicadas localmente —
**sem servidor de ativação remota obrigatório** nem dependência permanente de um
servidor central de direitos; liberar um recurso sem exigir assinatura.

### 15.7 Estados de disponibilidade
`AVAILABLE` (funcional e liberado) · `DISABLED` (implementado, indisponível) ·
`SETUP_REQUIRED` (disponível, requer configuração) · `LOCAL_ONLY` (só processamento
local) · `EXTERNAL_PROVIDER_REQUIRED` (requer provedor externo configurado pelo
usuário) · `TEMPORARILY_UNAVAILABLE` (integração indisponível) ·
`AUTHORIZATION_REQUIRED` (requer autorização da plataforma ou provedor). Nunca
confundir; a interface explica por que algo está indisponível.

### 15.8 Dados e processamento local-first
Locais por padrão: perfil, ideias, roteiros, calendário, produção, histórico de
produtividade, snapshots de analytics, metadados de conteúdo, preferências,
metadados de configuração de provedores. Só sai do computador quando o usuário ativa
explicitamente um recurso que exige; antes de IA externa, explicar o que será
transmitido; **nunca enviar o banco inteiro quando só um trecho é necessário**.

### 15.9 Auditoria de custo antes de cada release
Relatório técnico: serviços do desenvolvedor; dependências de terceiros; exigências de
preço de API; hospedagem; armazenamento; autenticação; custos potenciais por uso; se
algum recurso pode gerar cobrança ao desenvolvedor; se pode gerar cobrança ao
usuário; quais recursos seguem desativados. **Nenhum release introduz despesa
recorrente obrigatória do desenvolvedor sem autorização explícita.**

**Princípio final:** o CreatorDoc continua um produto utilizável localmente. IA
externa e integrações pagas são ferramentas opcionais do usuário, configuradas por
ele, e não custos ocultos do desenvolvedor.

## Nota de implementação
Aplicar as duas partes juntas; em conflito, as regras de custo zero e IA do usuário
vencem em custos, credenciais, processamento externo e liberação. Não desativar
funcionalidade local útil só porque existe um provedor pago opcional: implementar o
caminho local ou configurado pelo usuário onde for viável.
