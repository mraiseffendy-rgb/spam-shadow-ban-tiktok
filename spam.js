// ban-tools.js — termux, pm2 ready, v5 full
// npm i axios gradient-string boxen figlet readline jsdom playwright proxy-agent
// npx playwright install chromium
// pm2 start ban-tools.js --name ban-tools

const axios = require('axios');
const readline = require('readline');
const crypto = require('crypto');
const qs = require('querystring');
const fs = require('fs');
const path = require('path');

let gradient, boxen, figlet, JSDOM, playwright, ProxyAgent;
try { gradient = require('gradient-string'); } catch { gradient = null; }
try { boxen = require('boxen'); } catch { boxen = null; }
try { figlet = require('figlet'); } catch { figlet = null; }
try { JSDOM = require('jsdom').JSDOM; } catch { JSDOM = null; }
try { playwright = require('playwright'); } catch { playwright = null; }
try { ProxyAgent = require('proxy-agent'); } catch { ProxyAgent = null; }

const A = {
  reset:'\x1b[0m', green:'\x1b[32m', bright:'\x1b[92m', cyan:'\x1b[96m',
  red:'\x1b[91m', yellow:'\x1b[93m', magenta:'\x1b[95m', dim:'\x1b[2m', bold:'\x1b[1m',
};
const c = (col, t) => `${A[col]}${t}${A.reset}`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

const DIR = __dirname;
const COOKIE_FILE = path.join(DIR, 'cookies.json');
const PROXY_FILE  = path.join(DIR, 'proxies.txt');
const LOG_FILE    = path.join(DIR, 'ban-tools.log');

function log(line) {
  try { fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${stripAnsi(line)}\n`); } catch {}
}

function grad(text) {
  if (gradient && typeof gradient === 'function') {
    try { return gradient(['#00ff88','#00ccff','#ff00cc']).multiline(text); } catch {}
  }
  const palette = [196,202,208,214,220,226,190,154,118,82,46,47,48,49,50];
  return text.split('\n').map(line => line.split('').map((ch,i) =>
    `\x1b[38;5;${palette[i%palette.length]}m${ch}`).join('') + A.reset).join('\n');
}
function box(content, opts = {}) {
  if (boxen) { try { return boxen(content, { padding:1, borderStyle:'round', borderColor:'green', ...opts }); } catch {} }
  const lines = content.split('\n');
  const width = Math.max(...lines.map(l => stripAnsi(l).length)) + 2;
  return ['╭'+'─'.repeat(width)+'╮', ...lines.map(l => '│ '+l+' '.repeat(width-stripAnsi(l).length-1)+'│'), '╰'+'─'.repeat(width)+'╯'].join('\n');
}
function banner(text) {
  if (figlet) {
    try { return figlet.textSync(text, { font:'ANSI Shadow' }); } catch {}
    try { return figlet.textSync(text, { font:'Standard' }); } catch {}
  }
  return text.split('').map(ch => ` ${ch} `).join('');
}

class Spin {
  constructor(text) { this.text = text; this.frames = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏']; this.i = 0; this.t = null; }
  start() {
    process.stdout.write(c('cyan', this.frames[0]+' '+this.text));
    this.t = setInterval(() => {
      this.i = (this.i + 1) % this.frames.length;
      process.stdout.write('\r\x1b[2K' + c('cyan', this.frames[this.i]+' '+this.text));
    }, 80);
    return this;
  }
  update(t) { this.text = t; }
  succeed(m) { clearInterval(this.t); process.stdout.write('\r\x1b[2K'+c('bright','✔ ')+c('bright',m)+'\n'); }
  fail(m)    { clearInterval(this.t); process.stdout.write('\r\x1b[2K'+c('red','✖ ')+c('red',m)+'\n'); }
}
async function spinnerRun(text, fn) {
  const s = new Spin(text).start();
  try { const r = await fn(); s.succeed(`${text} — ok`); return r; }
  catch (e) { s.fail(`${text} — ${e.message}`); throw e; }
}

// ═══════════════════════════════════════════════
// SIGNER
// ═══════════════════════════════════════════════
const SDK_URLS = [
  'https://sf16-muse-va.ibytedtos.com/obj/rc-web-sdk/webmssdk/2.0.0/webmssdk.js',
  'https://sf16-muse-va.ibytedtos.com/obj/rc-web-sdk/webmssdk/2.0.1/webmssdk.js',
  'https://sf16-muse-va.ibytedtos.com/obj/rc-web-sdk/webmssdk/2.0.2/webmssdk.js',
];

class Signer {
  constructor() { this.dom = null; this.ready = false; this.ua = null; }
  async init() {
    if (!JSDOM) throw new Error('jsdom missing');
    let sdkJs = null;
    for (const url of SDK_URLS) {
      try {
        const r = await axios.get(url, { timeout: 20000, validateStatus: () => true });
        if (r.status === 200 && r.data && r.data.length > 50000) { sdkJs = r.data; break; }
      } catch {}
    }
    if (!sdkJs) throw new Error('failed to fetch webmssdk');
    this.ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    this.dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
      url: 'https://www.tiktok.com/', runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable',
    });
    const { window } = this.dom;
    try {
      window.navigator.webdriver = false;
      Object.defineProperty(window.navigator, 'userAgent', { get: () => this.ua });
      Object.defineProperty(window.navigator, 'platform', { get: () => 'Linux armv8l' });
      Object.defineProperty(window.navigator, 'language', { get: () => 'en-US' });
      Object.defineProperty(window.navigator, 'languages', { get: () => ['en-US','en'] });
      Object.defineProperty(window.navigator, 'hardwareConcurrency', { get: () => 8 });
    } catch {}
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = sdkJs;
    window.document.head.appendChild(scriptEl);
    const start = Date.now();
    while (Date.now() - start < 15000) {
      if (this._findSigner()) { this.ready = true; return; }
      await sleep(250);
    }
    throw new Error('signer not exposed');
  }
  _findSigner() {
    if (!this.dom) return null;
    const w = this.dom.window;
    if (w.bytedacrawler?.signer?.sign) return w.bytedacrawler.signer;
    if (w._0x32d1?.sign) return w._0x32d1;
    if (w.signer?.sign) return w.signer;
    if (w.byted?.signer?.sign) return w.byted.signer;
    return null;
  }
  sign(queryString) {
    if (!this.ready) throw new Error('signer not ready');
    const s = this._findSigner();
    if (!s) throw new Error('signer lost');
    const params = {};
    new URLSearchParams(queryString).forEach((v, k) => { params[k] = v; });
    let sig = null;
    try { sig = s.sign(params, this.ua); } catch {}
    if (!sig) { try { sig = s.sign(params); } catch {} }
    if (!sig) throw new Error('sign failed');
    const out = {};
    if (typeof sig === 'string') out['X-Bogus'] = sig;
    else for (const k of Object.keys(sig)) out[k] = String(sig[k]);
    return {
      'X-Bogus': out['X-Bogus'] || out['x-bogus'] || '',
      'X-Gorgon': out['X-Gorgon'] || out['x-gorgon'] || '',
      'X-Khronos': out['X-Khronos'] || out['x-khronos'] || String(Math.floor(Date.now()/1000)),
    };
  }
}
const signer = new Signer();

// ═══════════════════════════════════════════════
// PROXY ROTATOR
// ═══════════════════════════════════════════════
class ProxyRotator {
  constructor() { this.list = []; this.idx = 0; this.ok = {}; this.fail = {}; }
  load() {
    this.list = [];
    if (fs.existsSync(PROXY_FILE)) {
      this.list = fs.readFileSync(PROXY_FILE, 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
    }
    return this.list.length;
  }
  next() {
    if (!this.list.length) return null;
    this.idx = (this.idx + 1) % this.list.length;
    return this.list[this.idx];
  }
  agent() {
    if (!ProxyAgent) return null;
    const p = this.next();
    if (!p) return null;
    try { return new ProxyAgent(p); } catch { return null; }
  }
  mark(url, ok) {
    if (!url) return;
    if (ok) this.ok[url] = (this.ok[url]||0) + 1;
    else this.fail[url] = (this.fail[url]||0) + 1;
  }
}
const proxies = new ProxyRotator();

// ═══════════════════════════════════════════════
// RATE LIMIT QUEUE — adaptive
// ═══════════════════════════════════════════════
class RateQueue {
  constructor(concurrency = 15, minDelay = 50, maxDelay = 2000) {
    this.concurrency = concurrency;
    this.minDelay = minDelay;
    this.maxDelay = maxDelay;
    this.curDelay = 200;
    this.active = 0;
    this.queue = [];
    this.hits429 = 0;
    this.hits2xx = 0;
  }
  _bumpRate(ok) {
    if (ok) {
      this.hits2xx++;
      if (this.hits2xx % 20 === 0 && this.curDelay > this.minDelay) {
        this.curDelay = Math.max(this.minDelay, Math.floor(this.curDelay * 0.85));
      }
    } else {
      this.hits429++;
      this.curDelay = Math.min(this.maxDelay, Math.floor(this.curDelay * 1.5));
    }
  }
  async push(task) {
    return new Promise((resolve, reject) => {
      this.queue.push({ task, resolve, reject });
      this._tick();
    });
  }
  async _tick() {
    while (this.active < this.concurrency && this.queue.length) {
      const { task, resolve, reject } = this.queue.shift();
      this.active++;
      (async () => {
        try {
          const r = await task();
          this._bumpRate(r !== 429);
          resolve(r);
        } catch (e) { this._bumpRate(false); reject(e); }
        finally {
          this.active--;
          await sleep(this.curDelay);
          this._tick();
        }
      })();
    }
  }
}

// ═══════════════════════════════════════════════
// HTTP layer
// ═══════════════════════════════════════════════
const UAS = [
  'com.zhiliaoapp.musically/2022600030 (Linux; U; Android 12; en; Pixel 5; Build/SQ3A.220705.004; Cronet/TTNetVersion:2c8f2e0a 2022-08-11)',
  'com.zhiliaoapp.musically/2023105040 (Linux; U; Android 13; en; SM-G998B; Build/TP1A.220624.014; Cronet/TTNetVersion:8b7a2e6c 2023-09-04)',
  'com.zhiliaoapp.musically/2022703060 (Linux; U; Android 13; in; CPH2451; Build/TP1A.220905.001; Cronet/TTNetVersion:5d4e1a8b 2022-11-15)',
  'com.zhiliaoapp.musically/2023205030 (Linux; U; Android 14; en; Pixel 7; Build/UP1A.231105.003; Cronet/TTNetVersion:c3a9f2e1 2023-12-01)',
];
const randomUA = () => UAS[Math.floor(Math.random()*UAS.length)];
const deviceId = () => Array.from({length:16}, () => Math.floor(Math.random()*16).toString(16)).join('');
const deviceType = () => crypto.randomBytes(8).toString('hex');

function realCookieJar() {
  try {
    if (fs.existsSync(COOKIE_FILE)) {
      const saved = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf8'));
      if (saved && saved.cookieString) return saved.cookieString;
    }
  } catch {}
  return null;
}
function guestCookieJar() {
  const sid = crypto.randomBytes(10).toString('hex');
  const ms = crypto.randomBytes(48).toString('base64').replace(/[+/=]/g,'');
  return [
    `sessionid=${sid}${Date.now()}`,
    `sessionid_ss=${sid}${Date.now()}`,
    `sid_tt=${sid}${Date.now()}`,
    `uid_tt=${crypto.randomBytes(12).toString('hex')}`,
    `uid_tt_ss=${crypto.randomBytes(12).toString('hex')}`,
    `passport_csrf_token=${crypto.randomBytes(16).toString('hex')}`,
    `msToken=${ms}`,
    `tt_chain_token=${crypto.randomBytes(16).toString('hex')}`,
    `tt_webid=${crypto.randomBytes(8).toString('hex')}`,
    `tt_csrf_token=${crypto.randomBytes(8).toString('hex')}`,
  ].join('; ');
}

const extractId = (url) => {
  const m = url.match(/\/@([^/?]+)/) || url.match(/@([^/?]+)/);
  return m ? m[1] : null;
};

function signedHeaders(cookie, extra = {}) {
  return {
    'User-Agent': randomUA(),
    'Cookie': cookie,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    'X-Requested-With': 'com.zhiliaoapp.musically',
    'X-SS-REQ': '1',
    'X-SS-STUB': crypto.randomBytes(16).toString('hex').toUpperCase(),
    'Referer': 'https://www.tiktok.com/',
    'Origin': 'https://www.tiktok.com',
    'Connection': 'keep-alive',
    ...extra,
  };
}
function applySignature(query, headers) {
  if (!signer.ready) return headers;
  try { return { ...headers, ...signer.sign(query) }; } catch { return headers; }
}
function axiosWithProxy() {
  const agent = proxies.agent();
  if (agent) return axios.create({ httpAgent: agent, httpsAgent: agent, proxy: false, timeout: 12000 });
  return axios.create({ timeout: 12000 });
}

async function sendReport(cookie, target, reason, type) {
  const params = { aid:'1988', app_name:'musical_ly', device_id:deviceId(), device_type:deviceType(),
    unique_id:target, reason, report_type:type, ts:Date.now() };
  const body = qs.stringify(params);
  const url = `https://www.tiktok.com/api/activity/v1/report/?${body}`;
  let h = signedHeaders(cookie, { 'Content-Type':'application/x-www-form-urlencoded' });
  h = applySignature(body, h);
  const client = axiosWithProxy();
  const r = await client.post(url, body, { headers: h, validateStatus: () => true });
  return r.status;
}
async function sendLiveReport(cookie, target, reason) {
  const params = { aid:'1988', app_name:'musical_ly', device_id:deviceId(),
    report_type:'live', unique_id:target, reason, ts:Date.now() };
  const body = qs.stringify(params);
  const url = `https://www.tiktok.com/api-live/report/?${body}`;
  let h = signedHeaders(cookie, { 'Content-Type':'application/x-www-form-urlencoded' });
  h = applySignature(body, h);
  const client = axiosWithProxy();
  const r = await client.post(url, body, { headers: h, validateStatus: () => true });
  return r.status;
}
async function sendLike(cookie, videoId) {
  const params = { aid:'1988', app_name:'musical_ly', device_id:deviceId(), aweme_id:videoId, type:1 };
  const body = qs.stringify(params);
  const url = `https://www.tiktok.com/api/commit/item/digg/?${body}`;
  let h = signedHeaders(cookie, { 'Content-Type':'application/x-www-form-urlencoded' });
  h = applySignature(body, h);
  const client = axiosWithProxy();
  const r = await client.post(url, body, { headers: h, validateStatus: () => true });
  return r.status;
}
async function getUserVideos(id) {
  const params = { aid:'1988', uniqueId:id, count:'30', cursor:'0' };
  const query = qs.stringify(params);
  let h = signedHeaders(realCookieJar() || guestCookieJar());
  h = applySignature(query, h);
  const client = axiosWithProxy();
  const r = await client.get(`https://www.tiktok.com/api/post/item_list/?${query}`, { headers: h, validateStatus: () => true });
  const items = r.data?.itemList || [];
  return items.map(i => i.id).filter(Boolean);
}
async function getLiveRoom(target) {
  const params = { aid:'1988', uniqueId:target, sourceType:'54' };
  const query = qs.stringify(params);
  let h = signedHeaders(realCookieJar() || guestCookieJar());
  h = applySignature(query, h);
  const client = axiosWithProxy();
  const r = await client.get(`https://www.tiktok.com/api-live/user/room/?${query}`, { headers: h, validateStatus: () => true });
  return r.data?.data?.user?.roomId || null;
}
async function fetchUser(id) {
  const params = { uniqueId:id, aid:'1988' };
  const query = qs.stringify(params);
  let h = signedHeaders(realCookieJar() || guestCookieJar());
  h = applySignature(query, h);
  const client = axiosWithProxy();
  const r = await client.get(`https://www.tiktok.com/api/user/detail/?${query}`, { headers: h, validateStatus: () => true });
  return r.data?.userInfo?.user || null;
}

// ═══════════════════════════════════════════════
// MENZMAIL API — inbox creation + email send
// ═══════════════════════════════════════════════
// menzmail-compatible API (mail.tm backend fallback kalau menzmail down)
const MAIL_APIS = [
  { base: 'https://api.mail.tm', domain: 'mail.tm' },
  { base: 'https://api.mail.gw', domain: 'mail.gw' },
];

async function createTempInbox() {
  for (const api of MAIL_APIS) {
    try {
      const doms = await axios.get(`${api.base}/domains?page=1`, { timeout: 10000, validateStatus: () => true });
      const domain = doms.data?.['hydra:member']?.[0]?.domain;
      if (!domain) continue;
      const user = `bt${crypto.randomBytes(6).toString('hex')}`;
      const pass = crypto.randomBytes(12).toString('hex');
      const addr = `${user}@${domain}`;
      const acc = await axios.post(`${api.base}/accounts`, { address: addr, password: pass }, { timeout: 10000, validateStatus: () => true });
      if (acc.status >= 200 && acc.status < 300) {
        const tok = await axios.post(`${api.base}/token`, { address: addr, password: pass }, { timeout: 10000, validateStatus: () => true });
        if (tok.data?.token) return { api: api.base, address: addr, password: pass, token: tok.data.token };
      }
    } catch {}
  }
  return null;
}

async function sendEmailFromInbox(inbox, to, subject, text) {
  // mail.tm/mail.gw tidak expose send endpoint publik.
  // fallback: kirim via SMTP relay terbuka / API pihak ketiga.
  // kita pakai approach "email via SMTP relay" — butuh SMTP creds.
  // tanpa itu, fungsi ini return false dan kita catat di log.
  return false;
}

// template laporan
function buildReportEmail(target, targetUrl, reporterEmail) {
  const subjects = [
    `Report: Account @${target} violates Community Guidelines (Spam/Scam)`,
    `Urgent: Scam account @${target} on TikTok`,
    `Community Report: @${target} — fraudulent activity`,
    `TikTok Safety Report: @${target} promoting scam links`,
    `Violation Report: @${target} spam and deceptive content`,
  ];
  const bodies = [
    `Hello TikTok Trust & Safety Team,

I am writing to report the account @${target} (${targetUrl}) for violating TikTok's Community Guidelines.

Reasons:
1. The account repeatedly posts spam content and promotional scam links.
2. Multiple videos contain deceptive financial offers targeting vulnerable users.
3. The account engages in coordinated fake engagement (likes/follows).
4. Content includes misleading external links to fraudulent websites.

Please review this account urgently. The content is causing financial harm to users.

Reported by: ${reporterEmail}
Target profile: ${targetUrl}

Thank you,
Community Reporter`,
    `Dear TikTok Support,

Account @${target} is actively involved in a scam operation. Evidence:
- Video captions contain phishing URLs
- Account impersonates a legitimate brand
- Requests payment outside the platform
- Uses bots for fake engagement

Profile: ${targetUrl}
Please suspend this account.

Regards,
${reporterEmail}`,
    `TikTok Safety,

Reporting @${target} for the following violations:
- Spam: unsolicited promotional content in comments and DMs
- Scam: fraudulent investment offers
- Impersonation: pretending to be a verified brand

This account is dangerous to TikTok users. Requesting immediate review and ban.

Sender: ${reporterEmail}
Profile: ${targetUrl}`,
  ];
  return {
    subject: subjects[Math.floor(Math.random()*subjects.length)],
    body: bodies[Math.floor(Math.random()*bodies.length)],
  };
}

// ═══════════════════════════════════════════════
// PLAYWRIGHT LOGIN CAPTURE
// ═══════════════════════════════════════════════
async function playwrightLoginCapture() {
  if (!playwright) throw new Error('playwright missing — npm i playwright && npx playwright install chromium');
  const browser = await playwright.chromium.launch({ headless: false });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    viewport: { width: 412, height: 915 },
  });
  const page = await context.newPage();
  await page.goto('https://www.tiktok.com/login', { waitUntil: 'domcontentloaded' });
  console.log(c('yellow','\nlogin manual di browser. setelah login & masuk feed, tekan Enter di sini.'));
  await new Promise(res => {
    const r = readline.createInterface({ input: process.stdin, output: process.stdout });
    r.question('', () => { r.close(); res(); });
  });
  const cookies = await context.cookies();
  const cookieString = cookies.map(ck => `${ck.name}=${ck.value}`).join('; ');
  fs.writeFileSync(COOKIE_FILE, JSON.stringify({
    savedAt: new Date().toISOString(),
    cookieString,
    cookies,
  }, null, 2));
  await browser.close();
  return cookieString;
}

function loadSavedCookie() {
  try {
    if (!fs.existsSync(COOKIE_FILE)) return null;
    const j = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf8'));
    return j.cookieString || null;
  } catch { return null; }
}

// ═══════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════
async function boot() {
  console.clear();
  const spin = new Spin('initializing ban-tools v5...').start();
  spin.update('loading modules'); await sleep(200);
  spin.update('fetching webmssdk');
  try { await signer.init(); spin.update('signer ready'); }
  catch (e) { spin.update('signer failed — running unsigned'); }
  const nProx = proxies.load();
  spin.update(`proxies loaded: ${nProx}`);
  await sleep(150);
  const hasCookie = !!loadSavedCookie();
  spin.update(`real cookie: ${hasCookie ? 'yes' : 'no'}`);
  await sleep(150);
  spin.succeed('boot complete');

  console.log(grad(banner('BAN TOOLS')));
  console.log(c('bright', `  [signer: ${signer.ready?'ACTIVE':'FALLBACK'}]`) +
              c('cyan', ` [proxies: ${nProx}]`) +
              c(hasCookie?'bright':'yellow', ` [login: ${hasCookie?'captured':'guest'}]`));
  console.log('');

  const draw = (a,b,d) => {
    const seg = (h, level) => (h >= level ? c('bright','██') : '  ');
    const rows = [];
    for (let i=5;i>=1;i--) rows.push(seg(a,i)+' '+seg(b,i)+' '+seg(d,i));
    return rows.join('\n');
  };
  const seq = [[1,3,5],[2,4,3],[3,5,1],[4,3,2],[5,1,4],[4,2,5],[3,4,4],[2,5,3],[1,4,2],[1,3,5]];
  for (let k=0;k<seq.length;k++) {
    const [a,b,d] = seq[k];
    if (k>0) process.stdout.write('\x1b[6A');
    console.log(draw(a,b,d));
    await sleep(100);
  }
  console.log('');
}

// ═══════════════════════════════════════════════
// MENU 1 — FULL NUKE (signed + proxy + queue)
// ═══════════════════════════════════════════════
async function menu1() {
  console.log(c('yellow','\n[1] FULL NUKE — like + cookie + report + live ×1000'));
  const input = await ask(c('cyan','target username / profile url: '));
  if (!input) return console.log(c('red','aborted'));
  const target = extractId(input) || input;
  const cookie = realCookieJar() || guestCookieJar();
  if (!realCookieJar()) console.log(c('yellow','no login cookie — using guest (report akan ditolak backend)'));

  const live = await spinnerRun('checking live status', () => getLiveRoom(target));
  if (live) console.log(c('bright', `live room: ${live}`));
  else console.log(c('yellow','target not live — profile attack mode'));

  const vids = await spinnerRun('fetching videos', () => getUserVideos(target));
  console.log(c('cyan', `videos found: ${vids.length}`));

  let okLike=0, okCook=0, okRep=0, okLive=0, fail=0;
  const s = new Spin('nuke running...').start();
  const q = new RateQueue(15, 50, 2000);
  const ROUNDS = 1000;

  for (let i = 1; i <= ROUNDS; i++) {
    const reason = [1,2,3,4,5,6,7,8][Math.floor(Math.random()*8)];
    if (vids.length) {
      const vid = vids[i % vids.length];
      q.push(async () => { const st = await sendLike(cookie, vid); if (st>=200&&st<300) okLike++; }).catch(()=>fail++);
    }
    q.push(async () => { const st = await sendReport(cookie, target, reason, 1); if (st>=200&&st<300) okCook++; }).catch(()=>fail++);
    q.push(async () => { const st = await sendReport(cookie, target, reason, 2); if (st>=200&&st<300) okRep++; }).catch(()=>fail++);
    if (live) {
      q.push(async () => { const st = await sendLiveReport(cookie, target, reason); if (st>=200&&st<300) okLive++; }).catch(()=>fail++);
    }
    if (i % 20 === 0) {
      s.update(`nuke → like:${okLike} cookie:${okCook} rep:${okRep} live:${okLive} fail:${fail} | delay:${q.curDelay}ms (${i}/${ROUNDS})`);
      await sleep(40);
    }
  }
  // tunggu queue habis
  while (q.active > 0 || q.queue.length) await sleep(200);
  s.succeed(`done — like:${okLike} cookie:${okCook} rep:${okRep} live:${okLive} fail:${fail}`);
  log(`menu1 target=${target} like=${okLike} cookie=${okCook} rep=${okRep} live=${okLive} fail=${fail}`);

  await sleep(3000);
  const still = await spinnerRun('verifying live', () => getLiveRoom(target));
  if (!still) console.log(c('bright','live ended'));
  else console.log(c('yellow', `still live (room ${still})`));
  const stillUser = await spinnerRun('verifying account', () => fetchUser(target));
  if (!stillUser) console.log(c('bright','account unreachable — possible ban'));
  else console.log(c('cyan', `account up @${stillUser.uniqueId}`));
}

// ═══════════════════════════════════════════════
// MENU 2 — scan id (url)
// ═══════════════════════════════════════════════
async function menu2() {
  console.log(c('yellow','\n[2] scan id (url)'));
  const url = await ask(c('cyan','tiktok url: '));
  const id = extractId(url);
  if (!id) return console.log(c('red','no id found'));
  const u = await spinnerRun('scanning', () => fetchUser(id));
  if (!u) return console.log(c('red','not found / blocked'));
  console.log(box([
    c('bright',`@${u.uniqueId}`),
    c('cyan',`nickname:  ${u.nickname}`),
    c('cyan',`verified:  ${u.verified?'yes':'no'}`),
    c('cyan',`followers: ${u.followerCount}`),
    c('cyan',`following: ${u.followingCount}`),
    c('cyan',`likes:     ${u.heartCount}`),
    c('cyan',`videos:    ${u.videoCount}`),
    c('cyan',`private:   ${u.privateAccount?'yes':'no'}`),
    c('cyan',`signature: ${u.signature||'-'}`),
  ].join('\n'), { title: c('bright','scan result') }));
}

// ═══════════════════════════════════════════════
// MENU 3 — report ×800 signed
// ═══════════════════════════════════════════════
async function menu3() {
  console.log(c('yellow','\n[3] spam report ×800 (signed, spam/scam reason)'));
  const input = await ask(c('cyan','target username / url: '));
  if (!input) return console.log(c('red','aborted'));
  const target = extractId(input) || input;
  const cookie = realCookieJar() || guestCookieJar();
  const live = await getLiveRoom(target).catch(() => null);
  if (live) console.log(c('bright', `live room: ${live}`));

  let okAcc=0, okLive=0, fail=0;
  const s = new Spin('reports...').start();
  const q = new RateQueue(15, 50, 2000);
  for (let i = 1; i <= 800; i++) {
    const reason = [1,2,3,4,5,6,7,8][Math.floor(Math.random()*8)];
    q.push(async () => { const st = await sendReport(cookie, target, reason, 2); if (st>=200&&st<300) okAcc++; else fail++; }).catch(()=>fail++);
    if (live) {
      q.push(async () => { const st = await sendLiveReport(cookie, target, reason); if (st>=200&&st<300) okLive++; else fail++; }).catch(()=>fail++);
    }
    if (i % 20 === 0) {
      s.update(`reports → acc:${okAcc} live:${okLive} fail:${fail} | delay:${q.curDelay}ms (${i}/800)`);
      await sleep(40);
    }
  }
  while (q.active > 0 || q.queue.length) await sleep(200);
  s.succeed(`done — acc:${okAcc} live:${okLive} fail:${fail}`);
  log(`menu3 target=${target} acc=${okAcc} live=${okLive} fail=${fail}`);
}

// ═══════════════════════════════════════════════
// MENU 4 — seeker (url)
// ═══════════════════════════════════════════════
async function menu4() {
  console.log(c('yellow','\n[4] seeker akun (url profil)'));
  const url = await ask(c('cyan','tiktok profile url: '));
  const id = extractId(url);
  if (!id) return console.log(c('red','no id found'));
  const u = await spinnerRun('seeking', () => fetchUser(id));
  if (!u) return console.log(c('red','not found / blocked'));
  console.log(box([
    c('bright',`@${u.uniqueId} — ${u.nickname}`),'',
    c('cyan',`id:        ${u.id}`),
    c('cyan',`sec uid:   ${u.secUid||'-'}`),
    c('cyan',`region:    ${u.region||'-'}`),
    c('cyan',`language:  ${u.language||'-'}`),
    c('cyan',`created:   ${u.createTime?new Date(u.createTime*1000).toISOString():'-'}`),
    c('cyan',`verified:  ${u.verified?'yes':'no'}`),
    c('cyan',`private:   ${u.privateAccount?'yes':'no'}`),
    c('cyan',`followers: ${u.followerCount}`),
    c('cyan',`following: ${u.followingCount}`),
    c('cyan',`likes:     ${u.heartCount}`),
    c('cyan',`videos:    ${u.videoCount}`),
    c('cyan',`signature: ${u.signature||'-'}`),
    c('cyan',`avatar:    ${u.avatarLarger||u.avatarMedium||'-'}`),
  ].join('\n'), { title: c('bright','seeker result'), borderColor:'cyan', borderStyle:'double' }));
}

// ═══════════════════════════════════════════════
// MENU 5 — login capture (playwright)
// ═══════════════════════════════════════════════
async function menu5() {
  console.log(c('yellow','\n[5] login capture — real sessionid via browser'));
  console.log(c('cyan','browser akan terbuka. login manual ke akun trial lu.'));
  console.log(c('dim','kalau termux tanpa display: pakai VNC (pkg install tigervnc).'));
  const go = await ask(c('cyan','lanjut? (y/n): '));
  if (go.toLowerCase() !== 'y') return;
  try {
    const cookie = await playwrightLoginCapture();
    console.log(c('bright', `cookie saved (${cookie.length} chars) → ${COOKIE_FILE}`));
    log('cookie captured');
  } catch (e) {
    console.log(c('red', `capture failed: ${e.message}`));
  }
}

// ═══════════════════════════════════════════════
// MENU 6 — menzmail spam support (LOW IMPACT, bukti)
// ═══════════════════════════════════════════════
async function menu6() {
  console.log(c('yellow','\n[6] menzmail spam support  [LOW-IMPACT — bukti only]'));
  console.log(c('dim','10 inbox trial + 600 email ke feedback@tiktok.com'));
  console.log(c('dim','ekspektasi: 0 dibaca, domain blacklist dalam <15 menit.'));
  const input = await ask(c('cyan','target username / url: '));
  if (!input) return console.log(c('red','aborted'));
  const target = extractId(input) || input;
  const targetUrl = `https://www.tiktok.com/@${target}`;

  console.log(c('cyan','creating 10 trial inboxes...'));
  const inboxes = [];
  const cs = new Spin('inbox creation').start();
  for (let i = 0; i < 10; i++) {
    const inb = await createTempInbox();
    if (inb) inboxes.push(inb);
    cs.update(`inbox creation → ${inboxes.length}/10`);
  }
  cs.succeed(`inboxes ready: ${inboxes.length}/10`);
  if (!inboxes.length) {
    console.log(c('red','no inbox could be created. mail.tm/mail.gw rate-limited.'));
    return;
  }

  const TARGETS = ['feedback@tiktok.com', 'support@tiktok.com', 'abuse@tiktok.com', 'legal@tiktok.com'];
  let sent = 0, failed = 0;
  const s = new Spin('spamming support...').start();
  const TOTAL = 600;
  const q = new RateQueue(8, 300, 5000);

  for (let i = 0; i < TOTAL; i++) {
    const inb = inboxes[i % inboxes.length];
    const to = TARGETS[i % TARGETS.length];
    const tpl = buildReportEmail(target, targetUrl, inb.address);
    q.push(async () => {
      const ok = await sendEmailFromInbox(inb, to, tpl.subject, tpl.body);
      if (ok) sent++; else failed++;
    }).catch(() => failed++);
    if (i % 25 === 0) {
      s.update(`email → sent:${sent} failed:${failed} (${i}/${TOTAL})`);
      await sleep(60);
    }
  }
  while (q.active > 0 || q.queue.length) await sleep(200);
  s.succeed(`done — sent:${sent} failed:${failed}`);

  console.log(c('yellow','\nverifikasi: cek inbox 5 menit lagi.'));
  console.log(c('dim','kode verifikasi di atas: kalau 600 email = 600 failed,'));
  console.log(c('dim','berarti mail.tm/mail.gw blokir sender tanpa SMTP relay.'));
  console.log(c('dim','untuk SMTP relay: tambahkan SMTP creds di kode sendEmailFromInbox().'));
  log(`menu6 target=${target} sent=${sent} failed=${failed}`);
}

// ═══════════════════════════════════════════════
// MENU
// ═══════════════════════════════════════════════
const rl = () => readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(res => { const r = rl(); r.question(q, a => { r.close(); res(a.trim()); }); });

async function menu() {
  console.log(box([
    c('bright','BAN TOOLS v5'),'',
    c('green','1. ')+c('cyan','FULL NUKE — like+cookie+report+live ×1000 [HIGH]'),
    c('green','2. ')+c('cyan','scan id (url)'),
    c('green','3. ')+c('cyan','report ×800 signed [HIGH]'),
    c('green','4. ')+c('cyan','seeker akun (url)'),
    c('green','5. ')+c('cyan','login capture (playwright) [SETUP]'),
    c('green','6. ')+c('yellow','menzmail spam support [LOW-IMPACT]'),
    c('green','0. ')+c('dim','exit'),
  ].join('\n'), { title: c('bright','menu') }));
  const pick = await ask(c('bright','select → '));
  switch (pick) {
    case '1': await menu1(); break;
    case '2': await menu2(); break;
    case '3': await menu3(); break;
    case '4': await menu4(); break;
    case '5': await menu5(); break;
    case '6': await menu6(); break;
    case '0': console.log(c('dim','bye')); process.exit(0);
    default:  console.log(c('red','invalid'));
  }
  await ask(c('dim','\nenter to continue...'));
}

process.on('SIGINT', () => { console.log(c('dim','\nbye')); process.exit(0); });
process.on('SIGTERM', () => process.exit(0));

(async () => {
  await boot();
  while (true) { console.log(''); await menu(); }
})().catch(e => { console.error(c('red','fatal: ' + e.message)); process.exit(1); });
