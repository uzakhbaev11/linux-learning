// Выполнить команды в Linux сайта (без браузера) — для отладки модулей.
// Запуск (из site/):  node image/run-in-vm.mjs файл-с-командами
// Каждая строка файла выполняется в терминале student; строка «#AGENT cmd» уходит скрытому помощнику.
import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { V86 } from "v86";
import { syncCourse, coursePath } from "../src/course-sync.js";

const SITE = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "..");
const ROOT = path.join(SITE, "..");
const CONFIG = JSON.parse(fs.readFileSync(path.join(SITE, "image/v86-config.json"), "utf8"));

// Файлы курса — те же, что сайт собирает через import.meta.glob
function listCourse() {
  const files = ["lab/lab"];
  for (const f of fs.readdirSync(path.join(ROOT, "lib"))) if (f.endsWith(".sh")) files.push(`lib/${f}`);
  for (const d of fs.readdirSync(path.join(ROOT, "modules"))) {
    for (const f of fs.readdirSync(path.join(ROOT, "modules", d))) files.push(`modules/${d}/${f}`);
  }
  return files.map((p) => ({ path: coursePath(p), data: new Uint8Array(fs.readFileSync(path.join(ROOT, p))) }));
}

const emulator = new V86({
  wasm_path: path.join(SITE, "node_modules/v86/build/v86.wasm"),
  bios: { url: path.join(SITE, "public/v86/bios/seabios.bin") },
  vga_bios: { url: path.join(SITE, "public/v86/bios/vgabios.bin") },
  filesystem: { baseurl: path.join(SITE, "public/images/rootfs-flat"), basefs: path.join(SITE, "public/images/fs.json") },
  initial_state: { url: path.join(SITE, "public/images/state.bin.zst") },
  autostart: true,
  bzimage_initrd_from_filesystem: true,
  ...CONFIG,
});

// ---------- Скрытый помощник (ttyS1) ----------
let agentBuf = [], agentLines = [], agentWaiter = null;
emulator.add_listener("serial1-output-byte", (b) => {
  if (b === 0x11 || b === 0x13) return; // XON/XOFF
  if (b !== 10) return void agentBuf.push(b);
  const line = Buffer.from(agentBuf).toString("utf8").replace(/\r$/, "");
  agentBuf = [];
  if (line === "@@END") { const l = agentLines; agentLines = []; agentWaiter?.(l); agentWaiter = null; }
  else if (line !== "@@READY") agentLines.push(line);
});
const agent = (cmd, timeout = 60000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("Таймаут помощника: " + cmd)), timeout);
  agentWaiter = (l) => { clearTimeout(t); resolve(l); };
  emulator.serial_send_bytes(1, new TextEncoder().encode(cmd + "\n"));
});

// ---------- Терминал пользователя (ttyS0) ----------
let out = [];
emulator.add_listener("serial0-output-byte", (b) => out.push(b));
let n = 0;
async function shell(cmd, timeoutMs = 120000) {
  const marker = `__DONE_${++n}__`;
  out = [];
  emulator.serial_send_bytes(0, new TextEncoder().encode(`${cmd}; echo "${marker.slice(0, 4)}""${marker.slice(4)}"\n`));
  const start = Date.now();
  const text = () => Buffer.from(out).toString("utf8");
  while (!/__DONE_\d+__\r?\n/.test(text()) || !text().includes(marker)) {
    if (Date.now() - start > timeoutMs) throw new Error(`Таймаут: ${cmd}\n${text()}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  return text();
}

emulator.add_listener("emulator-started", async () => {
  try {
    await new Promise((r) => setTimeout(r, 500));
    await shell("stty -echo cols 200; export PS1=''");
    await syncCourse(agent, listCourse());
    for (const cmd of fs.readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean)) {
      if (cmd.startsWith("#AGENT ")) { console.log("$ [agent] " + cmd.slice(7)); console.log((await agent(cmd.slice(7))).join("\n")); continue; }
      const t = Date.now();
      const o = await shell(cmd, 300000);
      console.log(`$ ${cmd}   (${Date.now() - t} мс)\n` + o.replace(/__DONE_\d+__\r?\n?/, "").replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trimEnd());
    }
  } catch (e) { console.error("ERR", e.message); }
  process.exit(0);
});
