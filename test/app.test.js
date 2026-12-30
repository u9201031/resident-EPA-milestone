import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launchBrowser, openPage, login } from './harness.js';

describe('EPA and Milestone app', { timeout: 180000 }, () => {
  let server;
  let browser;

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
  });

  after(async () => {
    await browser?.close();
    await server?.close();
  });

  async function session(opts) {
    return openPage(browser, server.url, opts);
  }

  it('logs in by role and rejects a wrong PIN', async () => {
    const { page, context, leaks } = await session();
    await page.locator('.role-pill[data-role="vs"]').click();
    await page.locator('#loginPinInput').fill('0000');
    await page.getByRole('button', { name: '登入系統' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('密碼錯誤'));
    assert.equal(await page.locator('#vsView').isVisible(), false);

    await login(page, 'vs', '1234');
    assert.match(await page.locator('#vsWelcome').innerText(), /測試主治/);
    assert.equal(leaks.length, 0);
    await context.close();
  });

  it('shows the earlier EPA score as the previous reference', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#epaDate').fill('2026-12-15');
    await page.locator('#epaDate').blur();
    const note = await page.locator('#epaPrevNote').innerText();
    assert.match(note, /2026\/12\/01/);
    assert.match(note, /Lv\.4/);
    assert.doesNotMatch(note, /2026\/11\/01/);
    await context.close();
  });

  it('lists Milestone records with resident and status filters plus modify and delete', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    const ms = page.locator('#tblVsMsHistWrap');
    await ms.waitFor();
    const visible = (name) => ms.locator('button:visible', { hasText: name });
    assert.equal(await visible('刪除').count(), 5);
    assert.equal(await visible('修改').count(), 4);
    assert.equal(await visible('繼續填寫').count(), 1);
    assert.match(await page.locator('#vsMsHistCount').innerText(), /草稿 1/);

    await page.locator('#msHistRes').selectOption('R02');
    assert.equal(await visible('繼續填寫').count(), 1);
    assert.equal(await visible('修改').count(), 0);
    assert.equal(await visible('刪除').count(), 1);
    assert.match(await ms.innerText(), /測試住院乙/);
    assert.doesNotMatch(await ms.innerText(), /測試住院(?!乙)/);

    await page.locator('#msHistRes').selectOption('');
    await page.locator('#msHistStatus').selectOption('submitted');
    assert.equal(await visible('修改').count(), 4);
    assert.equal(await visible('繼續填寫').count(), 0);
    assert.equal(await visible('刪除').count(), 4);

    const epa = page.locator('#tblVsHistWrap');
    assert.ok(await epa.locator('button:visible', { hasText: '刪除' }).count() > 0);

    await page.locator('#msHistStatus').selectOption('draft');
    await visible('繼續填寫').click();
    assert.match(await page.locator('#vsMsStatusBadge').innerText(), /草稿中 2026-12/);
    assert.equal(await page.locator('#vsTabMs').isVisible(), true);
    await context.close();
  });

  it('uses the latest in-month Milestone when the date filter excludes a later month', async () => {
    const { page, context } = await session();
    await login(page, 'sec', '8888');
    await page.locator('#secTabBtnItems').click();

    const m01 = () => page.locator('#tblItemMsWrap tbody tr').filter({
      has: page.locator('td b', { hasText: /^M01$/ })
    });
    const countOf = async () => (await m01().locator('td').nth(3).innerText()).trim();
    const modeOf = async () => (await m01().locator('td').nth(4).innerText()).trim();

    assert.equal(await countOf(), '2');
    assert.match(await modeOf(), /2、5|5、2/);
    assert.match(await page.locator('#itemMsNote').innerText(), /2026 下半年/);
    assert.doesNotMatch(await page.locator('#itemMsNote').innerText(), /2026-07/);

    await page.locator('#fFrom').fill('2026-11-01');
    await page.locator('#fTo').fill('2026-11-30');
    await page.locator('#fTo').dispatchEvent('change');
    assert.equal(await countOf(), '1');
    assert.match(await modeOf(), /2/);
    assert.match(await page.locator('#itemMsNote').innerText(), /2026-11/);

    await page.locator('#fFrom').fill('');
    await page.locator('#fTo').fill('');
    await page.locator('#fRes').selectOption('R02');
    await page.locator('#fStatus').selectOption('all');
    assert.equal(await countOf(), '1');
    assert.match(await modeOf(), /3/);
    await context.close();
  });

  it('does not seed self scores when that read fails', async () => {
    const { page, context } = await session({ failTables: ['milestone_self_evaluations'] });
    const inserts = await page.evaluate(() => window.__WRITES__.filter(w => w.table === 'milestone_self_evaluations' && w.op === 'insert'));
    assert.deepEqual(inserts, []);
    assert.match(await page.locator('#syncText').innerText(), /連線異常/);
    assert.match(await page.locator('#toast').innerText(), /連線失敗/);
    await context.close();
  });

  it('does not change the PIN when the password update writes zero rows', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#btnOpenPwd').click();
    await page.locator('#oldPinInput').fill('1234');
    await page.locator('#newPinInput').fill('5678');
    await page.locator('#confirmPinInput').fill('5678');
    await page.evaluate(() => { window.__EMPTY_WRITES__ = true; });
    await page.getByRole('button', { name: '儲存新密碼' }).click();
    await page.waitForFunction(() => /密碼/.test(document.getElementById('toast').textContent));
    assert.match(await page.locator('#toast').innerText(), /密碼未更新/);
    await page.locator('#pwdModal').getByRole('button', { name: '取消' }).click();
    await page.locator('#btnLogout').click();
    await login(page, 'vs', '1234');
    assert.match(await page.locator('#vsWelcome').innerText(), /測試主治/);
    await context.close();
  });

  it('keeps the staff row when a delete writes zero rows', async () => {
    const { page, context } = await session();
    await login(page, 'sec', '8888');
    await page.locator('#secTabBtnStaff').click();
    await page.evaluate(() => { window.__EMPTY_WRITES__ = true; });
    const row = page.locator('#secStaffListBody tr', { hasText: '測試住院乙' });
    await row.getByRole('button', { name: '刪除' }).click();
    await page.waitForFunction(() => /刪除/.test(document.getElementById('toast').textContent));
    assert.match(await page.locator('#toast').innerText(), /刪除未生效/);
    assert.equal(await page.locator('#secStaffListBody tr', { hasText: '測試住院乙' }).count(), 1);
    await context.close();
  });

  it('does not add a staff row when the insert writes zero rows', async () => {
    const { page, context } = await session();
    await login(page, 'sec', '8888');
    await page.locator('#secTabBtnStaff').click();
    await page.locator('#newStaffName').fill('不該出現的人');
    await page.evaluate(() => { window.__EMPTY_WRITES__ = true; });
    await page.getByRole('button', { name: '新增人員至雲端名單' }).click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('#toast').innerText(), /新增未生效/);
    assert.equal(await page.locator('#secStaffListBody', { hasText: '不該出現的人' }).count(), 0);
    await context.close();
  });

  it('reports an EPA save that writes zero rows and leaves the new record out of history', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#epaDate').fill('2026-08-08');
    await page.evaluate(() => { window.__EMPTY_WRITES__ = true; });
    await page.getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => /儲存/.test(document.getElementById('toast').textContent));
    assert.match(await page.locator('#toast').innerText(), /儲存未生效/);
    await page.locator('#tabBtnHistory').click();
    const dates = await page.locator('#tblVsHistWrap').innerText();
    assert.doesNotMatch(dates, /2026-08-08/);
    assert.match(dates, /2026-12-01/);
    await context.close();
  });

  it('applies a refresh that arrived during a slow save after the save finishes', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.evaluate(() => {
      window.__HOLD_WRITES = new Promise((resolve) => { window.__releaseWrites = resolve; });
    });
    await page.getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => (document.querySelector('[data-save-status]')?.textContent || '').includes('儲存中'));
    await page.evaluate(() => {
      window.__DB__.epa_evaluations.push({
        id: 'EPA_REMOTE',
        attending_id: 'VS01',
        resident_id: 'R02',
        hospital: '嘉義長庚紀念醫院',
        eval_date: '2026-10-10',
        procedure_id: 'OTHER',
        other_proc: '延遲刷新標記',
        scores: { overall: 3, dims: {} },
        feedback_good: '',
        feedback_improve: '',
        sat_trainee: 8,
        sat_teacher: 8,
        time_eval: 15,
        time_fb: 5,
        status: 'submitted',
        updated_at: '2026-10-10T01:00:00.000Z'
      });
      return autoRefresh();
    });
    await page.waitForTimeout(1700);
    await page.evaluate(() => window.__releaseWrites());
    await page.waitForTimeout(800);
    assert.match(await page.locator('#tblVsHistWrap').innerText(), /延遲刷新標記/);
    await context.close();
  });

  it('offers EPA 未評 on overall and dimensions, and keeps it out of the average', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    assert.equal(await page.locator('#epaOverallScale .entrust-card', { hasText: '未評' }).count(), 1);
    assert.equal(await page.locator('#epaDimensionsList .eval-row').first().locator('button', { hasText: '未評' }).count(), 1);
    assert.equal((await page.locator('#epaDimAvg').innerText()).trim(), '3.00');

    await page.locator('#epaOverallScale .entrust-card', { hasText: '未評' }).click();
    await page.locator('#epaDimensionsList .eval-row').first().locator('button', { hasText: '未評' }).click();
    assert.equal((await page.locator('#epaDimAvg').innerText()).trim(), '3.00');

    const dimButtons = page.locator('#epaDimensionsList .eval-row button', { hasText: '未評' });
    const dimCount = await dimButtons.count();
    for (let i = 0; i < dimCount; i++) await dimButtons.nth(i).click();
    assert.equal((await page.locator('#epaDimAvg').innerText()).trim(), '-');

    await page.locator('#epaDate').fill('2026-08-18');
    await page.getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已儲存 EPA 草稿'));
    const saved = await page.evaluate(() => window.__DB__.epa_evaluations.find(e => e.eval_date === '2026-08-18'));
    assert.equal(saved.scores.overall, '未評');
    assert.equal(saved.scores.dims.mk, '未評');
    assert.equal(saved.scores.dims.prof, '未評');

    await page.locator('#tabBtnHistory').click();
    const hist = await page.locator('#tblVsHistWrap').innerText();
    assert.match(hist, /2026-08-18/);
    assert.match(hist, /未評/);
    await context.close();
  });

  it('keeps EPA 未評 out of mode statistics and shows it in secretary details', async () => {
    const { page, context } = await session();
    await login(page, 'sec', '8888');
    const dash = await page.locator('#dashCards').innerText();
    assert.match(dash, /未評 1 筆不列入/);
    assert.match(await page.locator('#dashDist').innerText(), /未評/);
    assert.doesNotMatch(await page.locator('#dashDist').innerText(), /Lv\.0/);

    await page.locator('#secTabBtnSummary').click();
    await page.locator('#secResSelect').selectOption('R01');
    const epa02 = page.locator('#tblSumEpaWrap tbody tr').filter({ hasText: '腦室腹腔分流術' });
    assert.equal((await epa02.locator('td').nth(1).innerText()).trim(), '3');
    assert.equal((await epa02.locator('td').nth(2).innerText()).trim(), '1');
    assert.match(await epa02.innerText(), /2、4|4、2/);
    assert.match(await page.locator('#tblSumDetWrap').innerText(), /未評/);
    assert.match(await page.locator('#tblSumDetWrap').innerText(), /2026-10-15/);

    await page.locator('#secTabBtnItems').click();
    const itemEpa02 = page.locator('#tblItemEpaWrap tbody tr').filter({ hasText: '腦室腹腔分流術' });
    assert.equal((await itemEpa02.locator('td').nth(1).innerText()).trim(), '3');
    assert.equal((await itemEpa02.locator('td').nth(2).innerText()).trim(), '1');
    await context.close();
  });

  it('lets an attending modify a submitted Milestone date record and refresh the list', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    const row = page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-12-20' });
    await row.getByRole('button', { name: '修改' }).click();
    assert.match(await page.locator('#vsMsStatusBadge').innerText(), /已送出 2026-12/);
    assert.equal(await page.locator('#vsMsDate').inputValue(), '2026-12');
    assert.equal(await page.locator('#vsMsDate').getAttribute('type'), 'month');
    const m01 = page.locator('#vsMsContainer .ms-item', { hasText: 'M01' });
    await m01.locator('button.scale-btn', { hasText: 'IV' }).click();
    await page.locator('#vsTabMs').getByRole('button', { name: '正式送出' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('Milestone 評核已送出'));
    const saved = await page.evaluate(() => window.__DB__.milestone_evaluations.find(m => m.id === 'MS_DEC'));
    assert.equal(saved.scores.M01, 4);
    assert.equal(saved.eval_date, '2026-12-20');
    assert.equal(saved.status, 'submitted');
    await page.locator('#tabBtnHistory').click();
    assert.match(await page.locator('#tblVsMsHistWrap').innerText(), /2026-12/);
    assert.match(await page.locator('#tblVsMsHistWrap').innerText(), /原 2026-12-20/);
    await context.close();
  });

  it('asks before deleting a Milestone date record and refreshes history afterwards', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    const row = page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-11-20' });
    await row.getByRole('button', { name: '刪除' }).click();
    await page.locator('#msDelModal').waitFor({ state: 'visible' });
    assert.match(await page.locator('#msDelModal').innerText(), /2026-11/);
    assert.match(await page.locator('#msDelModal').innerText(), /測試住院/);
    await page.locator('#msDelModal').getByRole('button', { name: '取消' }).click();
    assert.equal(await page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-11-20' }).count(), 1);

    await row.getByRole('button', { name: '刪除' }).click();
    await page.locator('#msDelConfirmBtn').click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已刪除 Milestone'));
    assert.equal(await page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-11-20' }).count(), 0);
    const left = await page.evaluate(() => window.__DB__.milestone_evaluations.some(m => m.id === 'MS_NOV'));
    assert.equal(left, false);
    await context.close();
  });

  it('keeps a Milestone date record when delete writes zero rows', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    await page.evaluate(() => { window.__EMPTY_WRITES__ = true; });
    const row = page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-12-20' });
    await row.getByRole('button', { name: '刪除' }).click();
    await page.locator('#msDelConfirmBtn').click();
    await page.waitForFunction(() => /刪除/.test(document.getElementById('toast').textContent));
    assert.match(await page.locator('#toast').innerText(), /刪除未生效/);
    assert.equal(await page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-12-20' }).count(), 1);
    const kept = await page.evaluate(() => window.__DB__.milestone_evaluations.some(m => m.id === 'MS_DEC'));
    assert.equal(kept, true);
    await context.close();
  });

  it('saves an EPA draft when the write returns the new row', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#epaDate').fill('2026-08-08');
    await page.getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已儲存 EPA 草稿'));
    await page.locator('#tabBtnHistory').click();
    assert.match(await page.locator('#tblVsHistWrap').innerText(), /2026-08-08/);
    await context.close();
  });

  it('changes the PIN when the update returns the row', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#btnOpenPwd').click();
    await page.locator('#oldPinInput').fill('1234');
    await page.locator('#newPinInput').fill('5678');
    await page.locator('#confirmPinInput').fill('5678');
    await page.getByRole('button', { name: '儲存新密碼' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('密碼已成功修改'));
    await page.locator('#btnLogout').click();
    await page.locator('.role-pill[data-role="vs"]').click();
    await page.locator('#loginPinInput').fill('1234');
    await page.getByRole('button', { name: '登入系統' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('密碼錯誤'));
    await login(page, 'vs', '5678');
    assert.match(await page.locator('#vsWelcome').innerText(), /測試主治/);
    await context.close();
  });

  it('shows paper EPA satisfaction labels with 1-10 choices and saves the selected scores', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    const form = await page.locator('#vsTabEpa').innerText();
    assert.match(form, /學員對評估的滿意度/);
    assert.match(form, /教師對評估的滿意度/);
    assert.doesNotMatch(form, /評核者對學員滿意度/);
    assert.doesNotMatch(form, /教學互動滿意度/);
    assert.equal(await page.locator('#epaSatTraineeScale button').count(), 10);
    assert.equal(await page.locator('#epaSatTeacherScale button').count(), 10);
    assert.equal(await page.locator('#epaSatTraineeScale button.selected').count(), 0);

    await page.locator('#epaSatTraineeScale button[data-score="7"]').click();
    await page.locator('#epaSatTeacherScale button[data-score="10"]').click();
    await page.locator('#epaDate').fill('2026-08-21');
    await page.getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已儲存 EPA 草稿'));
    const saved = await page.evaluate(() => window.__DB__.epa_evaluations.find(e => e.eval_date === '2026-08-21'));
    assert.equal(saved.sat_trainee, 7);
    assert.equal(saved.sat_teacher, 10);

    await page.locator('#tabBtnHistory').click();
    const hist = await page.locator('#tblVsHistWrap').innerText();
    assert.match(hist, /學員對評估的滿意度/);
    assert.match(hist, /教師對評估的滿意度/);
    const row = page.locator('#tblVsHistWrap tbody tr', { hasText: '2026-08-21' });
    assert.match(await row.innerText(), /7/);
    assert.match(await row.innerText(), /10/);
    await row.getByRole('button', { name: '編輯' }).click();
    assert.equal(await page.locator('#epaSatTraineeScale button.selected').innerText(), '7');
    assert.equal(await page.locator('#epaSatTeacherScale button.selected').innerText(), '10');
    await context.close();
  });

  it('loads legacy EPA satisfaction values and shows them in secretary details', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    const draft = page.locator('#tblVsHistWrap tbody tr', { hasText: '2026-12-05' });
    assert.match(await draft.innerText(), /9/);
    await draft.getByRole('button', { name: '編輯' }).click();
    assert.equal(await page.locator('#epaSatTraineeScale button.selected').innerText(), '9');
    assert.equal(await page.locator('#epaSatTeacherScale button.selected').count(), 0);
    await context.close();

    const sec = await session();
    await login(sec.page, 'sec', '8888');
    await sec.page.locator('#secTabBtnSummary').click();
    await sec.page.locator('#secResSelect').selectOption('R01');
    const detail = await sec.page.locator('#tblSumDetWrap').innerText();
    assert.match(detail, /學員對評估的滿意度/);
    assert.match(detail, /教師對評估的滿意度/);
    assert.doesNotMatch(detail, /評核者對學員滿意度/);
    assert.doesNotMatch(detail, /教學互動滿意度/);
    await sec.context.close();
  });

  it('keeps same-month legacy Milestone rows and counts the latest one for the monthly mode', async () => {
    const { page, context } = await session();
    await login(page, 'vs', '1234');
    await page.locator('#tabBtnHistory').click();
    const hist = await page.locator('#tblVsMsHistWrap').innerText();
    assert.match(hist, /評核月份/);
    assert.match(hist, /原 2026-12-05/);
    assert.match(hist, /原 2026-12-20/);
    assert.equal(await page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-12-05' }).count(), 1);
    assert.equal(await page.locator('#tblVsMsHistWrap tbody tr', { hasText: '原 2026-12-20' }).count(), 1);

    await page.locator('#tabBtnMs').click();
    assert.equal(await page.locator('#vsMsDate').getAttribute('type'), 'month');
    await page.locator('#vsResidentSelect').selectOption('R01');
    await page.locator('#vsMsVersion').selectOption('__new__');
    await page.locator('#vsMsDate').fill('2026-09');
    await page.locator('#vsTabMs').getByRole('button', { name: '儲存草稿' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已儲存 Milestone 草稿'));
    const created = await page.evaluate(() => window.__DB__.milestone_evaluations.find(m => m.resident_id === 'R01' && String(m.eval_date).startsWith('2026-09')));
    assert.equal(created.eval_date, '2026-09-01');
    const kept = await page.evaluate(() => window.__DB__.milestone_evaluations.filter(m => m.id === 'MS_DEC' || m.id === 'MS_DEC_EARLY').length);
    assert.equal(kept, 2);
    await context.close();

    const sec = await session();
    await login(sec.page, 'sec', '8888');
    await sec.page.locator('#secTabBtnItems').click();
    const m01 = sec.page.locator('#tblItemMsWrap tbody tr').filter({ has: sec.page.locator('td b', { hasText: /^M01$/ }) });
    assert.equal((await m01.locator('td').nth(3).innerText()).trim(), '2');
    assert.match(await m01.locator('td').nth(4).innerText(), /2、5|5、2/);
    await sec.page.locator('#secTabBtnSummary').click();
    await sec.page.locator('#secResSelect').selectOption('R01');
    const versions = await sec.page.locator('#tblMsVerWrap').innerText();
    assert.match(versions, /評核月份/);
    assert.match(versions, /2026-12/);
    assert.match(versions, /原 2026-12-05/);
    assert.match(versions, /原 2026-12-20/);
    await sec.context.close();
  });

  it('lets a resident save self Milestone by month and still open the old full-date record', async () => {
    const { page, context } = await session();
    await login(page, 'res', '1234');
    assert.equal(await page.locator('#resSelfDate').getAttribute('type'), 'month');
    assert.equal(await page.locator('#resSelfDate').inputValue(), '2026-07');
    assert.match(await page.locator('#resSelfBadge').innerText(), /2026-07/);
    await page.locator('#resSelfVersion').selectOption('__new__');
    await page.locator('#resSelfDate').fill('2026-08');
    await page.locator('#resView').getByRole('button', { name: '儲存自評草稿' }).click();
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('已儲存自評草稿'));
    const saved = await page.evaluate(() => window.__DB__.milestone_self_evaluations.find(s => s.resident_id === 'R01' && String(s.eval_date).startsWith('2026-08')));
    assert.equal(saved.eval_date, '2026-08-01');
    const old = await page.evaluate(() => window.__DB__.milestone_self_evaluations.find(s => s.resident_id === 'R01' && s.eval_date === '2025-12-30'));
    assert.equal(old.status, 'submitted');
    await context.close();
  });

  it('exports one yearly Milestone mode CSV with separate half-year columns', async () => {
    const { page, context } = await session();
    await login(page, 'sec', '8888');
    assert.equal(await page.getByRole('button', { name: '全部月份' }).count(), 0);
    assert.match(await page.locator('#btnExportMsModeTop').innerText(), /2026 年/);

    await page.locator('#secTabBtnSummary').click();
    await page.locator('#secResSelect').selectOption('R01');
    await page.locator('#sumMsPeriod').waitFor();
    assert.equal(await page.locator('#sumMsPeriod').inputValue(), '2026-H2');
    assert.match(await page.locator('#sumMsTitle').innerText(), /2026 下半年（8–12 月）/);
    const h2 = await page.locator('#tblSumMsWrap tbody tr').filter({ hasText: 'M01' }).innerText();
    assert.match(h2, /2、5|5、2/);
    assert.doesNotMatch(h2, /Lv\.4/);
    assert.match(await page.locator('#sumCards').innerText(), /本期尚無自評，不跨期沿用/);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnExportMsMode').click()
    ]);
    assert.match(download.suggestedFilename(), /Milestone_Mode_2026_/);
    assert.doesNotMatch(download.suggestedFilename(), /上半年|下半年/);
    const csv = await download.createReadStream().then(stream => new Promise((resolve, reject) => {
      const chunks = [];
      stream.on('data', c => chunks.push(c));
      stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      stream.on('error', reject);
    }));
    const parse = (line) => [...line.matchAll(/"([^"]*)"/g)].map(m => m[1]);
    const lines = csv.replace(/^\uFEFF/, '').trim().split(/\n/);
    const headers = parse(lines[0]);
    const col = (name) => headers.indexOf(name);
    assert.ok(col('上半年（1–7 月）眾數') >= 0);
    assert.ok(col('下半年（8–12 月）眾數') >= 0);
    assert.ok(col('上半年住院醫師自評') >= 0);
    assert.ok(col('下半年住院醫師自評') >= 0);
    assert.ok(col('上半年採計月份') >= 0);
    assert.ok(col('下半年採計月份') >= 0);
    const m01 = lines.slice(1).map(parse).filter(row => row[col('項目代碼')] === 'M01' && row[col('住院醫師')] === '測試住院');
    assert.equal(m01.length, 1);
    const row = m01[0];
    assert.equal(row[col('年度')], '2026');
    assert.equal(row[col('上半年（1–7 月）眾數')], '4');
    assert.match(row[col('下半年（8–12 月）眾數')], /^(2、5|5、2)$/);
    assert.equal(row[col('上半年採計月份')], '2026-07');
    assert.equal(row[col('下半年採計月份')], '2026-11～2026-12（共 2 個月）');
    assert.equal(row[col('上半年住院醫師自評')], '1');
    assert.equal(row[col('上半年自評月份')], '2026-07');
    assert.equal(row[col('下半年住院醫師自評')], '-');
    assert.equal(row[col('下半年自評月份')], '');

    await page.locator('#sumMsPeriod').selectOption('2026-H1');
    assert.match(await page.locator('#sumMsTitle').innerText(), /2026 上半年（1–7 月）/);
    const h1 = await page.locator('#tblSumMsWrap tbody tr').filter({ hasText: 'M01' }).innerText();
    assert.match(h1, /4/);
    assert.doesNotMatch(h1, /2、5|5、2/);
    assert.match(await page.locator('#btnExportMsMode').innerText(), /2026 年上下半年/);
    await context.close();
  });
});
