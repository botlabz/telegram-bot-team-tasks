// AUTO-GENERATED — Telegram bot on Cloudflare Workers (single-file deployment).
// Scaffold head: imports, app, Telegram helpers. Engine code is appended after CONFIG.
import { Hono } from "hono";

const app = new Hono();

const api = (env) => `https://api.telegram.org/bot${env.BOT_TOKEN}`;

const HELP = `🤖 Team Tasks

Create and assign tasks to team members, track status and notify on assignment or completion

Available commands:
/add <text> – Add a task
/done <n> – Mark #n done
/list – List tasks
/delete <n> – Delete #n
/clear – Clear all tasks
/count – Show count
/find <keyword> – Search
/help – Show help

/help – show this message

Tip: just send text to add a task.`;

// ===========================================================================
// Telegram helpers
// ===========================================================================
async function sendMessage(chatId, text, env, extra = {}) {
  return fetch(`${api(env)}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 4096), ...extra }),
  });
}

async function sendChatAction(chatId, action, env) {
  return fetch(`${api(env)}/sendChatAction`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action }),
  });
}

async function sendPhoto(chatId, bytes, caption, env, filename = "image.png") {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new Blob([bytes], { type: "image/png" }), filename);
  if (caption) form.append("caption", caption.slice(0, 1024));
  return fetch(`${api(env)}/sendPhoto`, { method: "POST", body: form });
}

async function sendDocument(chatId, bytes, filename, caption, env) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("document", new Blob([bytes]), filename);
  if (caption) form.append("caption", caption.slice(0, 1024));
  return fetch(`${api(env)}/sendDocument`, { method: "POST", body: form });
}

async function sendLong(chatId, text, env) {
  text = String(text || "");
  const MAX = 4000;
  if (text.length <= MAX) return sendMessage(chatId, text, env);
  let i = 0;
  while (i < text.length) {
    const chunk = text.slice(i, i + MAX);
    await sendMessage(chatId, chunk, env);
    i += MAX;
  }
}

const CONFIG = {
  "name": "Team Tasks",
  "noun": "task",
  "plural": "tasks",
  "plainAdd": true,
  "withDone": true
};

// ===== ENGINE: kv =====
// ENGINE: kv  — KV-backed personal data store (tasks, notes, expenses, habits, ...).
// CONFIG: { noun, plural, plainAdd, withDone, withTimer, withAmount, withStreak }
const KV = (env) => env.BOT_KV;

async function loadItems(env, chatId) {
  if (!KV(env)) return [];
  const v = await KV(env).get("u:" + chatId, "json");
  return Array.isArray(v) ? v : [];
}
async function saveItems(env, chatId, items) {
  if (!KV(env)) return;
  await KV(env).put("u:" + chatId, JSON.stringify(items));
}
function parseAmount(s) {
  const m = String(s).match(/(-?\d+(?:[.,]\d+)?)/);
  return m ? parseFloat(m[1].replace(",", ".")) : null;
}
function nowISO() {
  return new Date().toISOString();
}
function fmtItems(items, opts = {}) {
  if (!items.length) return `No ${CONFIG.plural} yet.`;
  const lines = items.map((it, i) => {
    const mark = it.done ? "✅" : (opts.index ? `${i + 1}.` : "▫️");
    let line = `${mark} ${it.text}`;
    if (CONFIG.withAmount && it.amount != null) line += `  (${it.amount})`;
    if (CONFIG.withStreak && it.streak) line += `  🔥${it.streak}`;
    if (CONFIG.withTimer && it.start) line += `  ⏱ running`;
    return line;
  });
  return `${CONFIG.plural.charAt(0).toUpperCase() + CONFIG.plural.slice(1)}:\n` + lines.join("\n");
}

async function engineHandle(message, env, cmd, args, chatId) {
  if (!KV(env)) {
    await sendMessage(
      chatId,
      "⚠️ Storage (BOT_KV) is not configured.\nCreate a KV namespace and add it to wrangler.toml — see the README.",
      env
    );
    return true;
  }
  const items = await loadItems(env, chatId);
  const id = (items.reduce((m, x) => Math.max(m, x.id || 0), 0) || 0) + 1;

  // Plain-text fallback: add an item.
  if (cmd === null) {
    if (CONFIG.plainAdd && args) {
      const amount = CONFIG.withAmount ? parseAmount(args) : null;
      const text = amount != null ? args.replace(parseAmount(args), "").trim() : args;
      items.push({ id, text, done: false, created: nowISO(), amount });
      await saveItems(env, chatId, items);
      await sendMessage(chatId, `➕ Added ${CONFIG.noun}: ${text}`, env);
      return true;
    }
    await sendMessage(chatId, "Try /help for available commands.", env);
    return true;
  }

  switch (cmd) {
    case "add":
    case "new": {
      if (!args) { await sendMessage(chatId, `Usage: /add <${CONFIG.noun} text>`, env); return true; }
      const amount = CONFIG.withAmount ? parseAmount(args) : null;
      const text = amount != null ? args.replace(String(parseAmount(args)), "").trim() : args;
      items.push({ id, text, done: false, created: nowISO(), amount });
      await saveItems(env, chatId, items);
      await sendMessage(chatId, `➕ Added ${CONFIG.noun} #${id}: ${text}`, env);
      return true;
    }
    case "list": {
      await sendLong(chatId, fmtItems(items), env);
      return true;
    }
    case "done": {
      const n = parseInt(args, 10);
      const it = items.find((x) => x.id === n);
      if (!it) { await sendMessage(chatId, `No ${CONFIG.noun} #${n}.`, env); return true; }
      it.done = true;
      if (CONFIG.withStreak) {
        it.streak = (it.streak || 0) + 1;
        it.last = nowISO();
      }
      await saveItems(env, chatId, items);
      await sendMessage(chatId, `✅ ${CONFIG.noun} #${n} done${CONFIG.withStreak ? ` 🔥${it.streak}` : ""}`, env);
      return true;
    }
    case "delete":
    case "del": {
      const n = parseInt(args, 10);
      const before = items.length;
      const next = items.filter((x) => x.id !== n);
      if (next.length === before) { await sendMessage(chatId, `No ${CONFIG.noun} #${n}.`, env); return true; }
      await saveItems(env, chatId, next);
      await sendMessage(chatId, `🗑 Deleted ${CONFIG.noun} #${n}.`, env);
      return true;
    }
    case "clear": {
      await saveItems(env, chatId, []);
      await sendMessage(chatId, `🧹 Cleared all ${CONFIG.plural}.`, env);
      return true;
    }
    case "count": {
      const open = items.filter((x) => !x.done).length;
      await sendMessage(chatId, `📊 ${items.length} total, ${open} open.`, env);
      return true;
    }
    case "find":
    case "search": {
      if (!args) { await sendMessage(chatId, "Usage: /find <keyword>", env); return true; }
      const q = args.toLowerCase();
      const found = items.filter((x) => x.text.toLowerCase().includes(q));
      await sendLong(chatId, found.length ? fmtItems(found) : `Nothing matches "${args}".`, env);
      return true;
    }
    case "summary":
    case "total": {
      if (CONFIG.withAmount) {
        const sum = items.reduce((s, x) => s + (x.amount || 0), 0);
        await sendMessage(chatId, `💰 Total: ${sum.toFixed(2)} across ${items.length} ${CONFIG.plural}.`, env);
      } else {
        await sendMessage(chatId, fmtItems(items), env);
      }
      return true;
    }
    case "begin": {
      if (!CONFIG.withTimer) return false;
      const it = { id, text: args || "session", done: false, created: nowISO(), start: Date.now() };
      items.push(it);
      await saveItems(env, chatId, items);
      await sendMessage(chatId, `⏱ Started: ${it.text}`, env);
      return true;
    }
    case "end":
    case "stop": {
      if (!CONFIG.withTimer) return false;
      const running = [...items].reverse().find((x) => x.start && !x.end);
      if (!running) { await sendMessage(chatId, "No running timer.", env); return true; }
      running.end = Date.now();
      running.total = Math.round((running.end - running.start) / 1000);
      await saveItems(env, chatId, items);
      const mins = Math.round(running.total / 60);
      await sendMessage(chatId, `⏹ Stopped "${running.text}" — ${mins} min.`, env);
      return true;
    }
    case "status": {
      if (!CONFIG.withTimer) return false;
      const running = items.find((x) => x.start && !x.end);
      if (!running) { await sendMessage(chatId, "No active timer.", env); return true; }
      const mins = Math.round((Date.now() - running.start) / 60000);
      await sendMessage(chatId, `⏱ "${running.text}" running for ${mins} min.`, env);
      return true;
    }
    default:
      return false;
  }
}

// ===========================================================================
// Message dispatcher
// ===========================================================================
async function handleMessage(message, env) {
  const chatId = message?.chat?.id;
  if (!chatId) return;

  // Non-text messages (photos, documents, voice, etc.) go to the engine if it wants them.
  if (!message.text) {
    if (typeof engineHandleMedia === "function") {
      const ok = await engineHandleMedia(message, env, chatId);
      if (!ok) await sendMessage(chatId, "Send /start to begin, or use /help.", env);
    } else {
      await sendMessage(chatId, "Send /start to begin, or use /help.", env);
    }
    return;
  }

  const text = message.text;
  const m = text.match(/^\/([a-zA-Z0-9_]+)(?:@\S+)?\s*([\s\S]*)$/);

  if (!m) {
    // Plain text message.
    const handled = await engineHandle(message, env, null, text.trim(), chatId);
    if (!handled) await sendMessage(chatId, "Try /help for available commands.", env);
    return;
  }

  const cmd = m[1].toLowerCase();
  const args = m[2].trim();

  if (cmd === "start" || cmd === "help") {
    await sendMessage(chatId, HELP, env);
    return;
  }

  const handled = await engineHandle(message, env, cmd, args, chatId);
  if (!handled) await sendMessage(chatId, `Unknown command "/${cmd}". Try /help.`, env);
}

// Engine may register additional routes (redirects, votes, ...).
if (typeof engineRoutes === "function") engineRoutes(app);

app.get("/", (c) =>
  c.json({ name: CONFIG.name, status: "ok", runtime: "Cloudflare Workers" })
);

// Register the Telegram webhook. Visit /register (or /register?url=https://.../webhook).
app.get("/register", async (c) => {
  const url = new URL(c.req.url);
  const target = url.searchParams.get("url") || `${url.origin}/webhook`;
  const res = await fetch(`${api(c.env)}/setWebhook?url=${encodeURIComponent(target)}`);
  const json = await res.json();
  return c.json(json);
});

app.post("/webhook", async (c) => {
  try {
    const update = await c.req.json();
    if (update.message) await handleMessage(update.message, c.env);
    if (update.edited_message) await handleMessage(update.edited_message, c.env);
    if (update.callback_query && typeof engineHandleCallback === "function") {
      await engineHandleCallback(update.callback_query, c.env);
    }
  } catch (e) {
    console.error("webhook error", e);
  }
  return c.text("OK");
});

// Cron handler (only does work if the engine defines engineScheduled).
export async function scheduled(event, env, ctx) {
  if (typeof engineScheduled === "function") {
    try {
      await engineScheduled(env, event);
    } catch (e) {
      console.error("scheduled error", e);
    }
  }
}

export default app;
