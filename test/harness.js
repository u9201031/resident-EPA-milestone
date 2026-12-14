import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { makeFixture } from './fixture.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const STUB = `
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  function matches(row, eqs) {
    return eqs.every(([k, v]) => row[k] === v);
  }
  function execute(table, state) {
    window.__WRITES__.push({ table, op: state.op });
    if ((window.__FAIL_TABLES__ || []).includes(table) && state.op === 'select') {
      return { data: null, error: { message: 'forced read failure', code: 'TEST' } };
    }
    const db = window.__DB__;
    if (!db[table]) return { data: null, error: { message: 'unknown table', code: 'TEST' } };
    if (window.__EMPTY_WRITES__ && state.op !== 'select') {
      return { data: [], error: null };
    }
    if (state.op === 'select') {
      const rows = db[table].filter(r => matches(r, state.eqs));
      return { data: clone(rows), error: null };
    }
    if (state.op === 'insert') {
      const row = clone(state.payload);
      db[table].push(row);
      return { data: [clone(row)], error: null };
    }
    if (state.op === 'update') {
      const hit = db[table].filter(r => matches(r, state.eqs));
      hit.forEach(r => Object.assign(r, clone(state.payload)));
      return { data: clone(hit), error: null };
    }
    if (state.op === 'upsert') {
      const row = clone(state.payload);
      const idx = db[table].findIndex(r => r.id && r.id === row.id);
      if (idx >= 0) db[table][idx] = { ...db[table][idx], ...row };
      else db[table].push(row);
      const saved = db[table][idx >= 0 ? idx : db[table].length - 1];
      return { data: [clone(saved)], error: null };
    }
    if (state.op === 'delete') {
      const hit = db[table].filter(r => matches(r, state.eqs));
      db[table] = db[table].filter(r => !matches(r, state.eqs));
      return { data: clone(hit), error: null };
    }
    return { data: null, error: { message: 'unknown op', code: 'TEST' } };
  }
  function from(table) {
    const state = { op: 'select', payload: null, eqs: [] };
    const api = {
      select() { return api; },
      order() { return api; },
      eq(k, v) { state.eqs.push([k, v]); return api; },
      insert(row) { state.op = 'insert'; state.payload = row; return api; },
      update(row) { state.op = 'update'; state.payload = row; return api; },
      upsert(row) { state.op = 'upsert'; state.payload = row; return api; },
      delete() { state.op = 'delete'; return api; },
      then(onOk, onErr) {
        const run = () => execute(table, state);
        const wait = (state.op !== 'select' && window.__HOLD_WRITES) ? window.__HOLD_WRITES : Promise.resolve();
        return wait.then(run).then(onOk, onErr);
      }
    };
    return api;
  }
  window.supabase = {
    createClient() {
      return {
        from,
        channel() {
          return {
            on() { return this; },
            subscribe(cb) { if (typeof cb === 'function') cb('SUBSCRIBED'); return this; }
          };
        }
      };
    }
  };
})();
`;

export function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const rel = (url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)).replace(/^\/+/, '');
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const ext = path.extname(file);
    const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.js' ? 'text/javascript' : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((done, reject) => server.close((err) => err ? reject(err) : done()))
      });
    });
  });
}

export async function launchBrowser() {
  return chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
}

export async function openPage(browser, url, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 800 },
    locale: 'zh-TW'
  });
  const leaks = [];
  await context.addInitScript(({ db, failTables, emptyWrites }) => {
    window.__DB__ = db;
    window.__FAIL_TABLES__ = failTables;
    window.__EMPTY_WRITES__ = emptyWrites;
    window.__WRITES__ = [];
    window.__HOLD_WRITES = null;
  }, {
    db: opts.db || makeFixture(),
    failTables: opts.failTables || [],
    emptyWrites: !!opts.emptyWrites
  });
  await context.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: STUB
  }));
  await context.route('**://*.supabase.co/**', (route) => {
    leaks.push(route.request().url().split('?')[0]);
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('dialog', (d) => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => {
    const t = document.getElementById('syncText')?.textContent || '';
    return t.includes('雲端已同步') || t.includes('連線異常');
  });
  return { page, context, leaks };
}

export async function login(page, role, pin) {
  await page.locator(`.role-pill[data-role="${role}"]`).click();
  await page.locator('#loginPinInput').fill(pin);
  await page.getByRole('button', { name: '登入系統' }).click();
  const view = role === 'vs' ? '#vsView' : role === 'res' ? '#resView' : '#secView';
  await page.locator(view).waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.getElementById('toast')?.classList.contains('show'));
  await page.waitForFunction(() => !document.getElementById('toast')?.classList.contains('show'));
}

export async function shot(page, file) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: file, fullPage: false });
}
