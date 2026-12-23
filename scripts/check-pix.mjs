// Checks a "Pix copia e cola" (BR Code) the same way the app does
// (src-tauri/src/commands/donation.rs). On failure it says which part is wrong,
// never the code itself. Exit 0: valid.
const raw = process.argv[2] ?? "";
const code = raw.replace(/[\r\n]/g, "").trim().replace(/^["'“”]+|["'“”]+$/g, "").trim();
function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
const fail = (why) => {
  console.log(`motivo: ${why} (tamanho: ${[...code].length} caracteres)`);
  process.exit(1);
};
if (!code.startsWith("000201")) fail("não começa com 000201: parece uma chave Pix, não o código Pix copia e cola");
if (!code.toLowerCase().includes("br.gov.bcb.pix")) fail("não tem br.gov.bcb.pix");
if (!/6304[0-9A-Fa-f]{4}$/.test(code)) fail("não termina com o campo 6304 seguido de 4 caracteres");
const body = code.slice(0, -4);
const want = parseInt(code.slice(-4), 16);
const utf8 = crc16(Buffer.from(body, "utf8"));
const latin1 = crc16(Buffer.from(body, "latin1"));
if (want !== utf8 && want !== latin1) fail("o código de verificação do fim não confere com o resto (código incompleto ou alterado)");
process.exit(0);
