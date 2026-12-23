// Checks a "Pix copia e cola" (BR Code) the same way the app does
// (src-tauri/src/commands/donation.rs). Prints nothing about the code itself.
const code = process.argv[2] ?? "";
function crc16(s) {
  let crc = 0xffff;
  for (const b of Buffer.from(s, "ascii")) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
const ok =
  /^[\x20-\x7e]{30,512}$/.test(code) &&
  code.startsWith("000201") &&
  code.toLowerCase().includes("br.gov.bcb.pix") &&
  code.slice(0, -4).endsWith("6304") &&
  parseInt(code.slice(-4), 16) === crc16(code.slice(0, -4));
process.exit(ok ? 0 : 1);
