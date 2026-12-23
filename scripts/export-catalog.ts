// Writes the Store catalog the admin page reads (feed/catalog.json in the
// public releases repository). Run after changing src/services/store.ts:
//   npx tsx scripts/export-catalog.ts ../creatordoc-releases-main/feed/catalog.json
import { writeFileSync } from "node:fs";
import { STORE_CATEGORIES, STORE_ITEMS } from "../src/services/store";

const out = process.argv[2];
if (!out) throw new Error("diga onde salvar: npx tsx scripts/export-catalog.ts <arquivo>");
writeFileSync(
  out,
  JSON.stringify(
    {
      categories: STORE_CATEGORIES.map(({ id, label }) => ({ id, label })),
      items: STORE_ITEMS.map(({ id, category, title, description, priceCents }) => ({ id, category, title, description, priceCents })),
    },
    null,
    1,
  ) + "\n",
);
console.log(`${STORE_ITEMS.length} recursos → ${out}`);
