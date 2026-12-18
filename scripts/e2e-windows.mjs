// Drives the real IMUNIXX window on Windows through WebView2's DevTools
// port and walks the first-use path where a beta tester saw the app close:
// filling the creator profile, then visiting every module and creating an idea
// and a content item. scripts/e2e-windows.ps1 starts the app and checks that it
// is still running afterwards. Also runs against the browser preview:
//   node scripts/e2e-windows.mjs http://localhost:1420/
import { createRequire } from "node:module";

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

// Second run (ADR 0008): the data folder was renamed to the old CreatorDoc one
// before starting, so IMUNIXX has to bring the profile and the idea back.
if (process.argv[3] === "check-import") {
  await page.getByText("Overview").first().waitFor({ timeout: 30_000 });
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

await page.getByText("Preencher perfil").waitFor({ timeout: 30_000 });

await step("open the profile from the Overview banner", () => page.getByRole("button", { name: "Preencher perfil" }).click());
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

for (const module of ["overview", "ideavault", "calendar", "production", "productivity", "settings"]) {
  await step(`open ${module}`, async () => {
    await page.evaluate((m) => (window.location.hash = `#/${m}`), module);
    await page.waitForTimeout(800);
  });
}
await step("create an idea", async () => {
  await page.evaluate(() => (window.location.hash = "#/ideavault"));
  await page.getByRole("button", { name: /Nova ideia/ }).first().click();
  await page.keyboard.type("Pão de fermentação natural sem segredo");
  await page.keyboard.press("Enter");
  await page.getByText("Pão de fermentação natural sem segredo").first().waitFor({ state: "attached" });
});
await step("create a content item", async () => {
  await page.evaluate(() => (window.location.hash = "#/production"));
  await page.getByRole("button", { name: /Novo conteúdo/ }).first().click();
  await page.keyboard.type("Bolo de cenoura da vovó");
  await page.keyboard.press("Enter");
  await page.getByText("Bolo de cenoura da vovó").first().waitFor({ state: "attached" });
});
await page.waitForTimeout(2000);

console.log(problems.length ? `\nProblems seen in the page:\n${problems.join("\n")}` : "\nNo page errors.");
await browser.close();
process.exit(problems.some((p) => p.startsWith("page error")) ? 1 : 0);
