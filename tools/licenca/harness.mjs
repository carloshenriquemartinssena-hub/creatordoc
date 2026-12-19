// Loads the seller's tools (licencas.html and apps-script.gs) in Node, the
// same code that runs in the browser and in Google Apps Script, so tests and
// the Rust fixtures exercise exactly that code.
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
import vm from "node:vm";

const dir = new URL(".", import.meta.url);

/** The page's pure functions: makeKeyPair, makeLicense, licensePayload… */
export function loadPage() {
  const html = readFileSync(new URL("licencas.html", dir), "utf8");
  const core = /<script id="core">([\s\S]*?)<\/script>/.exec(html)[1];
  const ctx = vm.createContext({ TextEncoder, btoa, atob, Uint8Array, JSON, String });
  vm.runInContext(`${core}\n;globalThis.api = { makeKeyPair, makeLicense, licensePayload, b64url, fromB64 };`, ctx);
  return ctx.api;
}

/** The Apps Script, with small stand-ins for Google's services. */
export function loadScript({ props = {}, sheets = {}, mails = [], failMail = false } = {}) {
  const src = readFileSync(new URL("apps-script.gs", dir), "utf8");
  const sheet = (name) => {
    sheets[name] ??= [];
    const rows = sheets[name];
    return {
      getName: () => name,
      appendRow: (r) => rows.push([...r]),
      setFrozenRows: () => {},
      getLastRow: () => rows.length,
      getDataRange: () => ({ getValues: () => rows.map((r) => [...r]) }),
      getRange: (row, col) => ({ setValue: (v) => (rows[row - 1][col - 1] = v) }),
    };
  };
  const shims = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => (sheets[n] ? sheet(n) : null), insertSheet: (n) => sheet(n) }),
    },
    MailApp: {
      sendEmail: (m) => {
        if (failMail) throw new Error("cota diária de e-mails atingida");
        mails.push(m);
      },
    },
    Utilities: {
      newBlob: (s) => ({ getBytes: () => [...Buffer.from(s, "utf8")] }),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_"),
      // Apps Script signs the text as UTF-8 with RSA-SHA256 (PKCS#1 v1.5).
      computeRsaSha256Signature: (value, pem) => [...createSign("RSA-SHA256").update(value, "utf8").sign(pem)],
      formatDate: () => "18/12 10:00",
    },
    Date,
    JSON,
    String,
    Error,
    Array,
  };
  const ctx = vm.createContext(shims);
  vm.runInContext(src, ctx);
  return { ctx, props, sheets, mails };
}
