// Writes the Rust test fixtures (src-tauri/src/license/fixtures/) with the
// same code as the seller's tools. Run: node tools/licenca/make-fixtures.mjs
// The test private keys are thrown away: the fixtures only need the public half.
import { writeFileSync } from "node:fs";
import { loadPage, loadScript } from "./harness.mjs";

const subtle = globalThis.crypto.subtle;
const out = new URL("../../src-tauri/src/license/fixtures/", import.meta.url);
const page = loadPage();
const test = await page.makeKeyPair(subtle);
const other = await page.makeKeyPair(subtle);

const fromPage = await page.makeLicense(subtle, test.privateB64, { name: "Maria Teste", email: "maria@example.com", order: "", platform: "manual", issuedAt: 1766000000000 });
const { ctx } = loadScript({ props: { CHAVE_PRIVADA: test.privateB64 } });
const fromScript = ctx.gerarChave_(ctx.chavePrivada_(), { name: "João da Silva", email: "joao@example.com", order: "HP123456789", platform: "hotmart", issuedAt: 1766000000000 });
const otherSigner = await page.makeLicense(subtle, other.privateB64, { name: "Falso", email: "f@example.com", order: "", platform: "manual", issuedAt: 1 });

writeFileSync(new URL("test-public-key.txt", out), test.publicB64 + "\n");
writeFileSync(new URL("key-from-page.txt", out), fromPage + "\n");
writeFileSync(new URL("key-from-apps-script.txt", out), fromScript + "\n");
writeFileSync(new URL("key-other-signer.txt", out), otherSigner + "\n");
console.log("fixtures written");
