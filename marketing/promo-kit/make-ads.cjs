// 광고 배너(ads.html)를 PNG 로 저장한다. 사용: node make-ads.cjs   → img/*.png
const fs = require("fs"), os = require("os"), path = require("path"), { spawn } = require("child_process"), { pathToFileURL } = require("url"), WS = require("ws");
const SIZES = { "early-1080": [1080, 1080], "early-story-1080x1920": [1080, 1920], "early-thumb-1200x630": [1200, 630], "early-discord-960x540": [960, 540], "insta-free-mc-1080": [1080, 1080], "insta-shield-1080": [1080, 1080], "mc-thumbnail-1200x630": [1200, 630], "discord-banner-960x540": [960, 540], "shorts-cover-1080x1920": [1080, 1920] };
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(fs.existsSync);
const port = 9700 + Math.floor(Math.random() * 200), prof = fs.mkdtempSync(path.join(os.tmpdir(), "ads-")), sleep = (t) => new Promise((r) => setTimeout(r, t));
const p = spawn(exe, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "about:blank"], { stdio: "ignore" });
(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(250); } }
  for (const [name, [width, height]] of Object.entries(SIZES)) {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json(), w = new WS(t.webSocketDebuggerUrl);
    await new Promise((r) => w.on("open", r));
    let id = 0; const wait = {}; w.on("message", (m) => { m = JSON.parse(m); if (m.id) wait[m.id](m.result); });
    const c = (method, params = {}) => new Promise((r) => { wait[++id] = r; w.send(JSON.stringify({ id, method, params })); });
    await c("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await c("Page.navigate", { url: pathToFileURL(path.join(__dirname, "ads.html")).href + "#" + name });
    await sleep(600);
    await c("Runtime.evaluate", { expression: "Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())])", awaitPromise: true });
    await sleep(500); // 크기가 바뀌는 중에 찍히면 그림이 깨진다
    const r = await c("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(__dirname, "img", name + ".png"), Buffer.from(r.data, "base64")); console.log("saved", name); w.close();
  }
  p.kill(); process.exit();
})();
