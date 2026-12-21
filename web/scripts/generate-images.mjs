import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Photos for the seed menu: node scripts/generate-images.mjs (Cloudflare Workers AI, settings in env.local).
const root = fileURLToPath(new URL("../..", import.meta.url));
const env = readFileSync(root + "env.local", "utf8");
const read = (name) => env.match(new RegExp(`^${name}[ \\t]*=[ \\t]*["']?([^"'\\r\\n]+)`, "m"))?.[1].trim();
const [token, account] = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"].map(read);
const model = read("CLOUDFLARE_AI_MODEL") || "@cf/black-forest-labs/flux-1-schnell";
if (!token || !account) throw new Error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in env.local.");

const out = root + "web/public/products";
mkdirSync(out, { recursive: true });

const items = {
  "grilled-chicken": "a plate of glazed grilled chicken pieces with herbs and peppers",
  "beef-burger": "a beef burger with cheese, lettuce and tomato, with a side of fries on a white plate",
  "margherita-pizza": "a whole margherita pizza with tomato, mozzarella and basil leaves",
  "caesar-salad": "a bowl of caesar salad with chicken, croutons and parmesan",
  "french-fries": "a white bowl heaped with golden french fries",
  "chicken-pasta": "a plate of creamy chicken penne pasta",
  "chocolate-cake": "one slice of layered chocolate cake on a white plate",
  "lemonade": "a tall glass of iced lemonade with mint and a lemon half beside it",
  "hot-coffee": "a white cup of hot black coffee with crema on a white saucer",
  "veg-sandwich": "a stack of vegetable club sandwich triangles with cucumber and tomato",
  "garlic-bread": "slices of toasted garlic bread with parsley",
  "ice-cream": "scoops of vanilla and chocolate ice cream with wafer rolls in a bowl",
  "espresso": "a small white espresso cup full of espresso on a saucer",
  "cappuccino": "a white cup of cappuccino with latte art on a saucer",
  "latte": "a tall clear glass of cafe latte with visible layers",
  "tea": "a mug of East African milk tea",
  "sandwich": "a grilled chicken sandwich cut in half on a white plate",
  "croissant": "a golden butter croissant on a white plate",
  "water": "a clear plastic bottle of water with a plain blank label",
};
const style = ". Professional restaurant menu product photograph, three-quarter view, soft studio light, pure white seamless background, subject centred and filling most of the square frame, soft contact shadow, no text, no logos, no watermark.";

/** Workers AI answers with the image itself or with JSON holding it as base64, depending on the model. */
async function generate(prompt) {
  const auth = { authorization: `Bearer ${token}` };
  // The FLUX.2 models take a form, the others JSON.
  let init = { headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ prompt }) };
  if (model.includes("flux-2")) {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", "1024");
    form.append("height", "1024");
    init = { headers: auth, body: form };
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`;
  const res = await fetch(url, { method: "POST", ...init, signal: AbortSignal.timeout(90_000) });
  if (res.headers.get("content-type")?.startsWith("image/")) return Buffer.from(await res.arrayBuffer());
  const body = await res.json();
  if (!body.result?.image) throw new Error(`${res.status} ${JSON.stringify(body.errors ?? body).slice(0, 200)}`);
  return Buffer.from(body.result.image, "base64");
}

async function one([id, subject]) {
  const file = `${out}/${id}.webp`;
  if (existsSync(file)) return console.log("skip", id);
  await sharp(await generate(subject + style)).resize(480, 480).webp({ quality: 82 }).toFile(file);
  console.log("ok", id);
}

console.log("model", model);
const queue = Object.entries(items);
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const item = queue.shift();
    await one(item).catch((e) => console.log("FAIL", item[0], e.message));
  }
}));
