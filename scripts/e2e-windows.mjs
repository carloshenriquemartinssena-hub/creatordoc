// Drives the real IMUNIXX window on Windows through WebView2's DevTools
// port and walks the first-use path where a beta tester saw the app close:
// filling the creator profile, then visiting every module, creating an idea,
// a content item and a series, reviewing it in Creator Preflight and keeping an
// AI key in the Windows vault. scripts/e2e-windows.ps1 starts the app and checks that it
// is still running afterwards. Also runs against the browser preview:
//   node scripts/e2e-windows.mjs http://localhost:1420/
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/` : import.meta.url);
const { chromium } = require(process.env.PW_DIR ? "playwright-core" : "playwright");

const target = process.argv[2] ?? "http://127.0.0.1:9222";
const preview = target.startsWith("http://localhost:1420");
const browser = preview ? await chromium.launch() : await chromium.connectOverCDP(target);
const page = preview
  ? await (await browser.newContext({ viewport: { width: 1360, height: 860 } })).newPage()
  : browser.contexts()[0].pages()[0];
if (preview) await page.goto(target);

const problems = [];
page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") problems.push(`console error: ${m.text()}`);
});

const step = async (name, fn) => {
  process.stdout.write(`- ${name}… `);
  await fn();
  await page.waitForTimeout(400);
  console.log("ok");
};

// First start shows the usage policy (0.2.0); a second run already accepted it.
const acceptPolicy = async () => {
  const agree = page.getByRole("button", { name: "Entendi e concordo" });
  try {
    await agree.waitFor({ timeout: 8_000 });
    await agree.click();
  } catch {
    /* already accepted */
  }
};

// Second run (ADR 0008): the data folder was renamed to the old CreatorDoc one
// before starting, so IMUNIXX has to bring the profile and the idea back.
if (process.argv[3] === "check-import") {
  await page.getByText("Bora criar?").first().waitFor({ timeout: 30_000 });
  const status = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("app_status"));
  console.log(`legacyDataImported: ${status.legacyDataImported}, data: ${status.database.dataDir}`);
  await step("the idea created under the old name is there", async () => {
    await page.evaluate(() => (window.location.hash = "#/ideavault"));
    await page.getByText("Pão de fermentação natural sem segredo").first().waitFor({ state: "attached" });
  });
  await step("the profile came too", async () => {
    await page.evaluate(() => (window.location.hash = "#/settings/profile"));
    const niche = page.getByPlaceholder("Ex.: tecnologia acessível, culinária vegana");
    await niche.waitFor();
    await page.waitForTimeout(800);
    if ((await niche.inputValue()) !== "Culinária caseira") throw new Error("profile not imported");
  });
  await browser.close();
  process.exit(status.legacyDataImported && !problems.some((p) => p.startsWith("page error")) ? 0 : 1);
}

await page.getByText("Bora criar?").first().waitFor({ timeout: 30_000 });
await step("accept the usage policy", acceptPolicy);
const profileStep = page.getByRole("button", { name: /^Preencher o perfil/ });
await profileStep.waitFor({ timeout: 30_000 });

await step("open the profile from the first steps", () => profileStep.click());
await step("main niche", async () => {
  await page.getByPlaceholder("Ex.: tecnologia acessível, culinária vegana").fill("Culinária caseira");
  await page.keyboard.press("Tab");
});
await step("secondary niches", async () => {
  const f = page.locator('input[aria-label="Nichos secundários"]');
  await f.fill("Marmitas");
  await f.press("Enter");
  await f.fill("Economia na cozinha");
  await f.press("Enter");
});
await step("audience", async () => {
  await page.getByPlaceholder(/iniciantes em programação/).fill("Quem cozinha no dia a dia e quer receitas simples");
  await page.keyboard.press("Tab");
});
await step("language and region", async () => {
  const choose = async (trigger, option) => {
    await page.getByRole("button", { name: trigger }).click();
    await page.getByRole("button", { name: option, exact: true }).click();
    await page.waitForTimeout(600);
  };
  await choose(/^Idioma:/, "Português (Portugal)");
  await choose(/^Idioma:/, "Português (Brasil)");
  await choose(/^Região:/, "Portugal");
  await choose(/^Região:/, "Brasil");
});
for (const group of ["Plataformas", "Formatos preferidos", "Objetivos"]) {
  await step(`chips: ${group}`, async () => {
    const chips = page.getByRole("group", { name: group }).getByRole("button");
    await chips.nth(0).click();
    await chips.nth(1).click();
    await chips.nth(1).click(); // toggling off works too
    await chips.nth(2).click();
  });
}
await step("frequency", async () => {
  await page.locator("#profile-freq").fill("3");
  await page.keyboard.press("Tab");
});
await step("topics to avoid", async () => {
  const f = page.locator('input[aria-label="Temas a evitar"]');
  await f.fill("política");
  await f.press("Enter");
});
await step("communication style", async () => {
  await page.getByPlaceholder(/descontraído, direto/).fill("Descontraído e direto");
  await page.keyboard.press("Tab");
});

for (const module of ["today", "overview", "ideavault", "strategy", "strategy/gaps", "calendar", "production", "preflight", "experiments", "productivity", "settings", "settings/ai", "store", "community"]) {
  await step(`open ${module}`, async () => {
    await page.evaluate((m) => (window.location.hash = `#/${m}`), module);
    await page.waitForTimeout(800);
  });
}
await step("create an idea", async () => {
  await page.evaluate(() => (window.location.hash = "#/ideavault"));
  await page.getByRole("button", { name: /Nova ideia/ }).first().click();
  const title = page.getByLabel("Título da ideia");
  await title.fill("Pão de fermentação natural sem segredo");
  await title.press("Enter");
  await page.getByText("Pão de fermentação natural sem segredo").first().waitFor({ state: "attached" });
});
await step("create a content item", async () => {
  await page.evaluate(() => (window.location.hash = "#/production"));
  await page.getByRole("button", { name: /Novo conteúdo/ }).first().click();
  // Typing waits for the field: the dialog can take a moment on a slow runner.
  const title = page.getByLabel("Título do conteúdo");
  await title.fill("Bolo de cenoura da vovó");
  await title.press("Enter");
  await page.getByText("Bolo de cenoura da vovó").first().waitFor({ state: "attached" });
});
await step("review the content item in Creator Preflight", async () => {
  await page.evaluate(() => (window.location.hash = "#/preflight"));
  await page.getByRole("button", { name: "Nova revisão" }).first().click();
  await page.getByRole("list", { name: "Conteúdos e ideias" }).getByRole("button", { name: /Bolo de cenoura/ }).click();
  await page.getByRole("button", { name: "Avaliar", exact: true }).click();
  await page.getByText("Abertura analisada").or(page.getByText(/Avaliação 1/)).first().waitFor({ timeout: 15_000 });
});
await step("create a series", async () => {
  await page.evaluate(() => (window.location.hash = "#/strategy"));
  await page.getByRole("button", { name: /Nova série/ }).first().click();
  await page.getByPlaceholder("Ex.: Pão em 5 dias").fill("Pães da semana");
  await page.getByRole("button", { name: "Criar série" }).click();
  await page.getByText("Pães da semana").first().waitFor({ state: "attached" });
});

// Optional, real-window product captures. This runs only after the profile,
// idea, content, review and series above were created through the UI.
const captureDir = process.env.IMUNIXX_CAPTURE_DIR;
if (captureDir) {
  await mkdir(captureDir, { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const screens = [
    ["01-inicio.png", "today"],
    ["02-ideias.png", "ideavault"],
    ["03-producao.png", "production"],
    ["04-preflight.png", "preflight"],
    ["05-estrategia.png", "strategy"],
  ];
  for (const [filename, route] of screens) {
    await step(`capture ${filename}`, async () => {
      await page.evaluate((path) => (window.location.hash = `#/${path}`), route);
      await page.waitForTimeout(1_000);
      await page.screenshot({ path: join(captureDir, filename), animations: "disabled" });
    });
  }
}

if (!preview) {
  // AI connections (0.2.0): the Windows credential vault keeps a key and
  // forgets it again; nothing is sent anywhere.
  await step("AI key round trip in the Windows vault", async () => {
    const result = await page.evaluate(async () => {
      const call = window.__TAURI_INTERNALS__.invoke;
      const before = await call("ai_status");
      await call("ai_save_key", { provider: "openai", key: "sk-e2e-" + "x".repeat(40) });
      const saved = await call("ai_status");
      await call("ai_remove_key", { provider: "openai" });
      const after = await call("ai_status");
      const ollama = await call("ai_ollama_status");
      return { before, saved, after, ollama };
    });
    console.log(JSON.stringify(result));
    if (result.before.vaultError || !result.saved.connected.openai || result.after.connected.openai) throw new Error("vault round trip failed");
  });
  // License (0.3.0): a new install is in its 15-day trial, the counter is in
  // the sidebar, and a key that was not signed by the seller is refused.
  await step("free trial running, forged key refused", async () => {
    const result = await page.evaluate(async () => {
      const call = window.__TAURI_INTERNALS__.invoke;
      const status = await call("license_status", { recheckStore: false });
      let refused = null;
      try {
        await call("license_activate", { key: "IMX1.eyJ2IjoxfQ.AAAA" });
      } catch (e) {
        refused = e;
      }
      return { status, refused, now: Date.now() };
    });
    console.log(JSON.stringify(result));
    const s = result.status;
    const days = (s.trialEndsAt - result.now) / 86_400_000;
    if (s.state !== "trial" || s.channel !== "direct" || days < 14.9 || days > 15.01) throw new Error("trial not running");
    if (!result.refused) throw new Error("forged key accepted");
    await page.getByText("Teste grátis ·").first().waitFor();
  });
}
await page.waitForTimeout(2000);

console.log(problems.length ? `\nProblems seen in the page:\n${problems.join("\n")}` : "\nNo page errors.");
await browser.close();
process.exit(problems.some((p) => p.startsWith("page error")) ? 1 : 0);
