# ADR 0007 — Microsoft Store

Status: aceito (17/12/2026, aprovado pelo responsável pelo produto)

## Contexto
O instalador baixado do GitHub não tem assinatura de código. Por isso, o
Windows mostra o aviso do SmartScreen ("O Windows protegeu o computador").
Comparamos três caminhos:
- **Certificado OV**: centenas de dólares por ano. O aviso continua até o
  arquivo juntar reputação.
- **Azure Artifact Signing**: mensalidade. Para pessoa física, hoje só nos EUA
  e no Canadá. O aviso também continua no começo.
- **Microsoft Store**: registro gratuito para desenvolvedor individual (desde
  09/2025). A Microsoft assina o pacote MSIX depois da certificação, e não
  há aviso.

Só a Loja tira o aviso de imediato, e sem custo (classe C).

## Decisões
1. **Publicar na Microsoft Store como MSIX.** O pacote usa o mesmo executável
   do instalador NSIS. O MSIX vai sem assinatura, porque a Loja assina.
   - `src-tauri/store/AppxManifest.xml`: modelo do manifesto. Aplicativo
     desktop de confiança total (`runFullTrust`).
   - `src-tauri/store/identity.json`: nome, editor e nome de exibição, copiados
     do Partner Center. Não são segredos.
   - `scripts/build-msix.ps1`: monta o pacote. A versão vem de
     `tauri.conf.json` com o quarto número 0, que a Loja reserva.
2. **Os dados da cópia da Loja ficam em `LocalState` do pacote**
   (`src-tauri/src/distribution.rs`). O Windows redireciona escritas em AppData
   de apps empacotados para uma pasta que o Explorer não enxerga no caminho
   original. Assim, "Mostrar na pasta" abriria uma pasta vazia. `LocalState` é
   um caminho real.
   - Desinstalar o app da Loja apaga essa pasta. A exportação e os backups
     manuais continuam sendo o caminho para guardar os dados fora do app.
3. **A cópia da Loja não se atualiza sozinha.** É regra da Loja: quem entrega a
   versão nova é a Store. O app pergunta ao núcleo como foi instalado
   (`app_status.distribution`), esconde o atualizador interno e explica isso
   em Settings → Atualizações.
4. **O GitHub continua como alternativa.** Ele mantém o instalador e o
   atualizador próprio (ADR 0006).
5. **Teste no CI.** Todo push testa o pacote: o job Windows assina uma cópia de
   teste com certificado descartável, instala, abre o app e confere três
   coisas:
   - o processo continua vivo;
   - o banco foi criado em `LocalState`;
   - o log diz "store install".
6. **Log de falhas.** Builds de release abortam em panic e não têm console.
   Um hook grava o panic no arquivo de log antes de fechar, para que o
   usuário possa enviá-lo.

## Consequências
- Cada versão gera também o artefato `creatordoc-microsoft-store` no
  `release.yml`, depois que a identidade for preenchida. O envio ao Partner
  Center é manual (docs/STORE.md).
- Usuários da Loja e do GitHub têm pastas de dados diferentes. Para migrar
  entre as duas cópias, use exportação e importação de backup.
