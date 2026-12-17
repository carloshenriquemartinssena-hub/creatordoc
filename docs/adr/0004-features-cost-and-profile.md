# ADR 0004 — Registro de recursos, custo zero e perfil do criador

Status: aceito (expansão, etapa A, 17/12/2026)

## Contexto
A expansão (`docs/SPEC-EXPANSION.md`) traz recursos que dependem de IA, de contas
nas plataformas e, em dois casos, de um serviço do desenvolvedor. O §15 exige:
- classificar cada integração por quem paga;
- desenvolver recursos sem liberá-los ao público;
- explicar ao usuário por que algo está indisponível;
- auditar o custo antes de cada release.

O app já tinha `src/app/modules.ts`, mas ele descreve o **roteiro** de cada módulo
(disponível, em construção, planejado), não o que roda **agora** neste computador.

## Decisões

### 1. Um registro central, separado do roteiro
`src/app/features.ts` lista cada recurso com:
- classe de custo (A local · B pago pelo usuário · C gratuito · D do desenvolvedor);
- `released`;
- requisitos (desktop, provedor de IA, IA externa, conta conectada, chave do usuário);
- serviços externos que contata;
- quem pode ser cobrado;
- a autorização, quando é classe D;
- o que falta para liberar.

`modules.ts` continua cuidando da navegação. Um módulo pode estar "disponível" e ter
recursos `setup_required`.

### 2. Os 7 estados vêm de uma função pura
`availability(def, contexto)` devolve o estado do §15.7 e um motivo em português.
A ordem de avaliação é:
1. não liberado;
2. classe D sem autorização;
3. só no desktop;
4. falha da integração;
5. conta não conectada;
6. chave ausente;
7. IA externa desligada ou ausente;
8. só IA local;
9. disponível.

Cada regra tem teste. Um recurso classe D sem autorização nunca resolve para outro
estado que não `disabled`, mesmo se alguém marcar `released`.

### 3. Liberação no build, não na tela
- `__DEV_FEATURES__` é uma constante definida pelo Vite a partir de
  `CREATORDOC_DEV_FEATURES=1`.
- Nos builds distribuídos ela é `false`: o código que ela protege é removido do
  pacote, e não apenas escondido.
- Comandos Rust de recursos não liberados ficam atrás da cargo feature
  `dev-features`, que o instalador não ativa.
- O CI gera os dois builds:
  - confere que o texto marcador "recursos não liberados ativos" existe no build de
    desenvolvimento;
  - confere que ele não existe no build de produção.
- Liberar um recurso é mudar `released` e publicar uma atualização assinada. Não há
  servidor de ativação nem dependência de um servidor de direitos.

### 4. Auditoria de custo gerada do código
`buildCostAudit` produz `docs/COST-AUDIT.md` a partir do registro e dos manifestos
de dependências (`package.json`, `Cargo.toml`). Um teste falha se o arquivo estiver
desatualizado; `pnpm audit:cost` o regenera. Assim, a auditoria anexada a cada
release descreve exatamente o código que vai junto.

### 5. Classe D autorizada: troca de token no Cloudflare Workers
O responsável pelo produto autorizou, em 17/12/2026, um serviço de troca de token
para o login de um ou dois cliques de Instagram e TikTok. As duas plataformas exigem
o segredo do app nessa troca, e o segredo não pode ficar no app.

Regras do serviço:
- plano gratuito;
- não guarda tokens nem dados;
- não recebe conteúdo do usuário;
- ao atingir o limite diário, recusa em vez de cobrar.

Os dois recursos seguem `released: false` até as revisões da Meta e do TikTok.

### 6. Perfil do criador: uma linha, id fixo
`creator_profiles` (migração 0003) tem uma única linha com id `creator-profile`, e não
um UUIDv7.
- **Por quê:** quando houver sync, dois aparelhos editam a mesma entidade, em vez de
  criarem dois "primeiros perfis" que entrariam em conflito.
- **Listas:** são JSON de textos curtos, validados no repositório. Uma célula
  danificada é lida como vazia, sem quebrar o app.
- **Regras de validação:**
  - no máximo 2 nichos secundários;
  - duplicatas comparadas sem acento e sem diferença de maiúsculas;
  - valores fora das listas oferecidas são recusados;
  - frequência é um inteiro de 0 a 50.
- **"Aprender com meu conteúdo":** fica gravado, desligado por padrão. Não aparece na
  interface até existir conta conectada, para não exibir uma função que ainda não faz
  nada (spec §2).

## Consequências
- Todo recurso novo nasce no registro, com classe e requisitos. O teste do registro
  obriga a documentar:
  - serviços, para classes diferentes de A;
  - cobranças ao usuário, para classe B;
  - custo e autorização, para classe D;
  - requisitos de liberação, para o que não foi liberado.
- Telas de recursos não liberados só podem ser importadas atrás de
  `DEV_FEATURES_BUILD`.
- Settings → "Recursos e custos" mostra ao usuário o que cada recurso liberado usa e
  quem pagaria.
