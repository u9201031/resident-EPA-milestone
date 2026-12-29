import fs from 'node:fs';
import path from 'node:path';
import { startServer, launchBrowser, openPage, login } from './harness.js';

const phase = process.argv[2] === 'after' ? 'after' : 'before';
const dir = path.resolve('/opt/cursor/artifacts', phase);
fs.mkdirSync(dir, { recursive: true });

const views = [
  { id: 'login', prep: async () => {} },
  { id: 'vs-epa', prep: async (page) => { await login(page, 'vs', '1234'); } },
  { id: 'vs-milestone', prep: async (page) => { await login(page, 'vs', '1234'); await page.locator('#tabBtnMs').click(); await page.locator('#vsMsPrevNote').waitFor(); } },
  { id: 'vs-history', prep: async (page) => { await login(page, 'vs', '1234'); await page.locator('#tabBtnHistory').click(); await page.locator('#tblVsMsHistWrap').waitFor(); } },
  { id: 'res-self', prep: async (page) => { await login(page, 'res', '1234'); await page.locator('#resSelfBadge').waitFor(); } },
  { id: 'sec-dash', prep: async (page) => { await login(page, 'sec', '8888'); await page.locator('#dashCards').waitFor(); } },
  { id: 'sec-summary', prep: async (page) => { await login(page, 'sec', '8888'); await page.locator('#secTabBtnSummary').click(); await page.locator('#sumMsPeriod').waitFor(); } },
  { id: 'sec-items', prep: async (page) => { await login(page, 'sec', '8888'); await page.locator('#secTabBtnItems').click(); await page.locator('#tblItemMsWrap').waitFor(); } }
];

const widths = [1280, 390];
const server = await startServer();
const browser = await launchBrowser();
try {
  for (const width of widths) {
    for (const view of views) {
      const { page, context } = await openPage(browser, server.url, {
        viewport: { width, height: width === 390 ? 844 : 800 }
      });
      await view.prep(page);
      await page.evaluate(() => {
        document.getElementById('toast')?.classList.remove('show');
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(400);
      const file = path.join(dir, `${width}-${view.id}.png`);
      await page.screenshot({ path: file, fullPage: view.id === 'vs-history' || view.id === 'sec-items' });
      await context.close();
      process.stdout.write(file + '\n');
    }
  }
} finally {
  await browser.close();
  await server.close();
}
