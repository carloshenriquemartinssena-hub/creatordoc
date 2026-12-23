# Doações (Apoie o IMUNIXX)

Quem gosta do IMUNIXX pode doar qualquer valor por Pix. O dinheiro vai direto do
banco da pessoa para a conta do responsável pelo produto: não há servidor, taxa de
intermediário nem dado de pagamento no app (custo classe A).

## Como o código entra no app
1. No app do banco, gere um **QR Code Pix estático sem valor** e copie o
   **"Pix copia e cola"**.
2. No GitHub (repositório `creatordoc`): Settings → Secrets and variables →
   Actions → aba **Variables** → `IMUNIXX_PIX_CODE` com o código colado.
   (Um segredo com o mesmo nome também é aceito.)
3. Na próxima versão, o workflow `release.yml` confere o código (passo
   "Pix code for donations", sem mostrar o código) e o embute no núcleo Rust
   (`option_env!` em `src-tauri/src/commands/donation.rs`).

O núcleo só mostra o código se ele for um BR Code válido (começa com `000201`,
tem `br.gov.bcb.pix` e o CRC16 do fim confere). O QR Code é desenhado no próprio
aparelho (crate `qrcode`). Sem código válido, o botão "Apoie o IMUNIXX" do menu
lateral fica oculto.

Para trocar a conta: gere outro código no banco, atualize a variável e lance uma
nova versão.
