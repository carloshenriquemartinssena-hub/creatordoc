# CreatorDoc — Especificação mestre (fonte da verdade)

> Transcrição fiel e condensada do documento *CreatorDoc — Master Development Prompt*
> (21 páginas). Todo trabalho no projeto parte daqui. Quando houver dúvida, este
> arquivo vence qualquer suposição.

**Nome:** CreatorDoc · **Tagline:** Your Personal Content Operating System.

## 1. Visão do produto

Ambiente centralizado onde criadores organizam ideias, planejam publicações,
acompanham consistência, gerenciam materiais e, no futuro, publicam em várias redes.

- Funciona de forma independente, **sem assinatura mensal** para as funções locais.
- Modelo comercial: pagamento único; licença permanente das funções adquiridas;
  novidades via atualizações; serviços externos opcionais só quando houver custo
  operacional; **nenhuma conta CreatorDoc obrigatória** para usar o núcleo local.
- Público: YouTubers, streamers, criadores de TikTok e Instagram, produtores
  independentes, quem trabalha com várias redes.
- Plataforma inicial: Windows 10 e 11. Futuras: Android e iOS.
- **Facebook fora do escopo inicial.**

## 2. Regras fundamentais (obrigatórias)

1. Não criar funcionalidades falsas para preencher a interface.
2. Não usar dados fictícios como se fossem dados reais do usuário.
3. Não simular publicação em redes sociais.
4. Não usar automação de navegador para contornar APIs oficiais.
5. Não armazenar senhas de redes sociais em texto aberto.
6. Não enviar dados privados para servidores sem necessidade e autorização.
7. Toda funcionalidade tem tratamento de erros.
8. As funções locais funcionam sem internet.
9. O usuário pode exportar seus dados.
10. Projeto modular, preparado para atualizações.
11. Nenhuma dependência paga ou serviço externo sem documentar custos.
12. Não destruir funcionalidades existentes ao implementar novos módulos.

Antes de desenvolver: analisar o ambiente e arquivos, identificar dependências,
problemas de arquitetura, propor estrutura, criar plano e preservar código funcional.
Não reiniciar o projeto sem necessidade.

## 3. Arquitetura técnica

- **Frontend:** React, TypeScript, Tailwind CSS, componentes reutilizáveis, responsivo.
- **Desktop:** Tauri 2, Rust para operações nativas, Windows 10/11.
- **Persistência:** SQLite, banco independente por instalação, migrações
  versionadas, backup e restauração.
- **Sincronização:** Local-First; camada independente; Google Drive ou OneDrive à
  escolha do usuário; sincronizar *alterações* (nunca copiar o SQLite aberto);
  registros de alterações, versões e resolução de conflitos; investigar Automerge.
- **Segurança:** Windows Credential Manager (ou equivalente); tokens OAuth
  protegidos; nunca registrar tokens em logs; separar dados locais, credenciais e
  dados sincronizados; criptografia de dados sensíveis em trânsito; permissões mínimas.
- **Sem nuvem própria obrigatória** para dados pessoais. Cada instalação mantém
  seus dados localmente. Sincronização externa é opcional.
- Verificar a compatibilidade real de bibliotecas com Tauri 2 e Windows antes de usar.

## 4. Identidade visual e experiência

Software profissional, **não** um painel genérico gerado por IA.
Referências: Linear, Notion, GitHub, Raycast, Arc.

- Direção: minimalismo tecnológico, tema escuro inicial, tipografia limpa,
  espaçamento consistente, hierarquia clara, animações discretas, feedback imediato,
  ícones consistentes, painéis sem excesso de informação.
- **Não usar:** gradientes exagerados, cards desnecessários, vidro em tudo, botões
  enormes, layouts genéricos de dashboard, informações fictícias.
- Intuitivo até para quem nunca usou ferramentas profissionais.
- **Sidebar:** Overview, IdeaVault, Content Calendar, Production Board, Publisher,
  Carousel Studio, Asset Manager, Goals & Analytics, Settings. Deve distinguir
  módulos disponíveis, em desenvolvimento e futuros, sem apresentar módulos
  indisponíveis como operacionais.

## 5. Overview

- **Contribution Heatmap** (inspirado no GitHub): últimos 365 dias, dias ativos e
  sem atividade, frequência de criação e de publicação, evolução semanal e mensal.
  Quatro tipos de contribuição: ideia criada, conteúdo em produção, conteúdo
  publicado, conteúdo distribuído. Clicar num dia mostra as atividades dele.
- **Statistics:** conteúdos produzidos, publicados, ideias registradas, dias ativos,
  sequência atual, melhor sequência histórica.
- **Quick actions:** nova ideia, novo conteúdo, registrar atividade, abrir
  calendário, criar publicação.
- **Recent activity:** últimas atividades reais.
- **Goals:** metas semanais e mensais configuráveis.
- Todos os indicadores calculados a partir dos dados locais reais.

## 6. IdeaVault

Criar, editar, excluir, categorizar, tags, observações, referências, séries de
conteúdo, favoritos, busca por palavra-chave, filtro por categoria, converter ideia
em conteúdo planejado.
Campos: título, descrição, categoria, tags, referências, criação, última
modificação, status.
Status: Nova · Em análise · Aprovada · Transformada em conteúdo · Arquivada.
Interface simples, busca rápida, organização eficiente.

## 7. Content Calendar

Visualizações mensal, semanal, diária e lista.
Campos: título, descrição, plataforma, data, horário, status, arquivo associado,
observações.
Status: Ideia · Planejado · Em produção · Em revisão · Agendado · Publicado · Cancelado.
Criar pelo calendário, arrastar entre datas, edição rápida, filtrar por plataforma,
consultar publicações anteriores. Fuso horário local; timestamps consistentes.

## 8. Production Board (Kanban)

Colunas: Backlog · Ideias aprovadas · Roteirização · Gravação · Edição · Revisão ·
Pronto para publicar · Publicado.
Arrastar cartões, editar, subtarefas, observações, prioridade, arquivos, prazos,
uma ou várias plataformas. **Cada cartão tem histórico de alterações.**

## 9. Publisher (módulo central do futuro)

Plataformas: YouTube, TikTok, Instagram. **Apenas APIs oficiais. Nada de
publicação fictícia.** Camada de adaptadores independentes por plataforma, cada um
com: autenticação, renovação de tokens, consulta de contas, validação de arquivos,
preparação de metadados, envio, consulta de status, tratamento de erros, registro.

- **Preparar:** arquivo, título, descrição, hashtags, plataformas, metadados por
  plataforma.
- **Agendar:** cada plataforma com data, horário, fuso e status próprios.
- **Publicar agora:** em massa, individual, híbrido (algumas agora, outras
  agendadas). **Falha no TikTok não impede YouTube/Instagram** — fila independente
  por destino.
- Status: Rascunho · Agendado · Aguardando envio · Enviando · Publicado · Falhou ·
  Requer autorização · Requer ação do usuário.
- **Validação:** formato, tamanho, duração, proporção, permissões, campos
  obrigatórios, limites da plataforma.
- Não prometer publicação direta onde a API não permite. Primeiro estrutura e
  fluxos de preparação. Publicação real só com integração implementada,
  credenciais configuradas, permissões aprovadas e testes feitos. Se a plataforma
  exigir aprovação, oferecer alternativa clara (rascunho / concluir no app oficial).

## 10. Connected Accounts

Fluxo: escolher plataforma → Conectar → página oficial de autorização → usuário
autoriza → app recebe OAuth e registra a conta. Nunca pedir senha. Várias contas
quando a API permitir. Mostrar: nome, plataforma, estado da conexão, data da
última autorização, permissões, estado de publicação, reconectar, desconectar.
Permissões mínimas. Não afirmar disponibilidade antes das aprovações.

## 11. Carousel Studio

Instagram e TikTok (Facebook fora). Criar carrossel; adicionar, excluir, duplicar e
reordenar slides; imagens, textos, fontes, cores, fundos; visualizar slides;
salvar/duplicar projetos; exportar imagens; preparar publicação. Editor com
preview em tempo real; modelos reutilizáveis. **Arquitetura própria, separada do
Publisher**; projeto pode virar publicação depois. Primeira versão simples —
priorizar organização dos slides, imagens, texto, redimensionamento, exportação.

## 12. Asset Manager

Vídeos, imagens, thumbnails, áudios, logos, documentos, referências. Importar,
visualizar, pesquisar, categorizar, tags, associar a conteúdos, identificar
arquivos ausentes, exibir tamanho e formato. Não duplicar arquivos; preferir
referências aos originais; pasta gerenciada opcional escolhida pelo usuário.

## 13. Sync Center (Google Drive / OneDrive)

Escolher: Google Drive, OneDrive ou nenhuma. Fluxo: provedor → autorizar → pasta →
ativar. Trabalha com alterações locais e remotas, versões, identificação de
dispositivos, conflitos, última sincronização, pendências, recuperação após
interrupções. **Nunca sincronizar o SQLite aberto.** Camada própria. Offline-first.
Tela de status: provedor, última sincronização, pendências, estado, dispositivos,
erros, "sincronizar agora". Sem banco central do CreatorDoc.

## 14. Backup e restauração

Backup manual e automático, exportar dados (JSON e CSV), restaurar, verificar
integridade, data do último backup. O usuário controla seus dados.

## 15. Configurações

Aparência · Conta e licença · Plataformas conectadas · Sincronização · Backup ·
Notificações · Armazenamento · Privacidade · Sobre. Preparado para licenças
permanentes e atualizações; sem cobrança complexa na v1 sem especificação separada.

## 16. Atualizações

Verificar, baixar e instalar com segurança; notificar novidades; migrações de banco;
compatibilidade entre versões. **Nunca apagar dados do usuário. Backup automático
antes de migrações importantes.** Changelog após atualizar. Nada de instalação
silenciosa sem autorização.

## 17. Notificações locais

Conteúdo próximo do horário, atrasado, falha de publicação, sync concluída/falhou,
backup necessário, atualização disponível. Configuráveis; nada desnecessário.

## 18. Modelo de dados

SQLite organizado e versionado. Entidades iniciais: ideas, content_items,
content_platforms, activities, goals, tasks, task_subtasks, assets, asset_tags,
tags, references, calendar_events, publication_jobs, connected_accounts,
sync_devices, sync_changes, sync_metadata, backups, user_settings, app_migrations.
Relacionamentos, índices e restrições adequados. Tokens sensíveis nunca em tabelas
comuns sem proteção. **UUIDs** para ids sincronizáveis. Toda entidade sincronizável
tem metadados de versão e modificação.

## 19. Estrutura de código

`src/` → app, components, layouts, modules (overview, ideavault, calendar,
production, publisher, carousel, assets, analytics, settings, sync), services,
hooks, types, utils. `src-tauri/src/` → commands, database, security,
integrations, sync, notifications, updater. Interfaces bem definidas entre
frontend e backend; sem arquivos gigantes; sem duplicação; tipagem forte;
decisões arquiteturais documentadas.

## 20. Testes e qualidade

Persistência, criação/edição de ideias, exclusão, calendário, mudança de status,
heatmap, backup/restauração, migrações, sincronização, conflitos, validação de
arquivos, filas independentes. Também: inicialização sem internet, encerramento
inesperado, recuperação, arquivos ausentes, banco corrompido, falhas de
autorização. **Nada é declarado pronto sem testes compatíveis.**

## 21. Estratégia de entrega (fases)

- **Fase 1 — MVP para testes (prioridade máxima):** app Windows, interface
  profissional, sidebar, Overview, heatmap, IdeaVault, Content Calendar, Production
  Board, SQLite local, backup/restauração, configurações básicas.
  *Critério:* instalar, abrir, criar ideias, planejar conteúdos, acompanhar
  produção, fechar e reabrir com dados intactos.
- **Fase 2 — Workflow:** Asset Manager, Goals, Templates, Notificações, Sync
  Center, Google Drive, OneDrive, resolução de conflitos.
- **Fase 3 — Social Publisher:** OAuth, APIs YouTube/TikTok/Instagram, preparação,
  publicação imediata e em massa, agendamento independente, status e recuperação.
  Só habilitar o que as plataformas autorizarem.
- **Fase 4 — Carousel Studio:** editor, modelos, exportação, preview, integração
  com Publisher.
- **Fase 5 — Mobile:** Android e iOS — IdeaVault, calendário, heatmap, metas,
  sync, acompanhamento de publicações, notificações.

## 22. Critérios de aceite do primeiro lançamento

1. Instalador Windows funciona. 2. Abre sem erros. 3. Criar e editar ideias.
4. Criar conteúdos. 5. Calendário funciona. 6. Kanban funciona. 7. Heatmap reflete
atividades reais. 8. Dados persistem após reiniciar. 9. Backup criado e restaurado.
10. Nenhum botão promete funcionalidade inexistente. 11. Nenhum erro crítico
conhecido. 12. Documentação de instalação e uso.
Integrações sociais **não** são necessárias para essa versão de testes.

## 23. Como trabalhar

Atuar como engenheiro responsável pelo produto; nada de mudanças aleatórias.
Antes de cada fase: analisar estado, listar arquivos, riscos, tarefas → implementar
→ testar → corrigir → documentar. Ao fim de cada fase: concluído, pendente, testes,
problemas, próximos passos. Decisão técnica indefinida → apresentar opções e
recomendar. Não travar por dúvidas pequenas.

**Objetivo final:** produto comercial real, estável, modular e expansível — o
ambiente central de organização, produção e distribuição de um criador. Prioridade
absoluta: qualidade, confiabilidade, facilidade de uso e independência dos dados.
