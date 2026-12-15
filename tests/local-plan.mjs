import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { name, pitch, idea, discarded, step, todo, reference, script } from './lighthouse.mjs';
import { verifyPlan, writeReport } from './verify-plan.mjs';

// The server reads these on import. Never use a developer's database or project folder.
const root = await mkdtemp(join(tmpdir(), 'slop-local-'));
process.env.SLOP_DATA_DIR = join(root, 'data');
process.env.SLOP_PROJECTS_DIR = join(root, 'games');
const output = resolve(process.env.PLAYTEST_DIR || 'test-results/local-plan');
await mkdir(output, { recursive: true });
console.log('Playtest artifacts:', output);

const { createApp } = await import('../server/src/http/app.ts');
const { store } = await import('../server/src/state/store.ts');
const { content } = await import('../server/src/content/loader.ts');
const questions = new Map(Object.values(content.questions).flat().map(q => [q.id, q.text]));
const errors = [];
const blocked = [];
const transcript = [];
const library = new Map();

async function localOnly(route) {
  const request = route.request();
  const { origin, pathname } = new URL(request.url());
  if (origin === base) {
    // Discovery is allowed to fail offline. Never pass it through to installed tools.
    if (request.method() === 'GET' && ['/api/integrations', '/api/codex/models'].includes(pathname)) {
      blocked.push(pathname);
      return route.fulfill({ json: pathname === '/api/integrations' ? [] : { models: [], recommended: {} } });
    }
    const path = pathname.replace(/^\/api\/projects\/[^/]+\//, '/');
    const method = request.method();
    if (method === 'GET' && (!pathname.startsWith('/api/') || ['/api/meta', '/api/state', '/api/events',
      '/advice', '/docs', '/docs/file', '/handoff', '/export'].includes(path))) return route.continue();
    if (method === 'PUT' && path === '/api/settings' && request.postDataJSON().projectsFolder === process.env.SLOP_PROJECTS_DIR) {
      return route.continue();
    }
    if (method === 'PATCH' && path === '/plan') return route.continue();
    if (method === 'POST' && ['/references', '/interview/start', '/interview/answers', '/interview/next',
      '/interview/finish'].includes(path)) return route.continue();
    if (method === 'POST' && pathname === '/api/projects') {
      const project = request.postDataJSON();
      if (project.assistant === 'local' && project.engine === 'none') return route.continue();
    }
  }
  errors.push('Unexpected request: ' + request.method() + ' ' + request.url());
  return route.abort();
}

const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const button = (parent, name) => parent.getByRole('button', { name, exact: true });
const snap = (page, file) => page.screenshot({ path: join(output, file + '.png'), animations: 'disabled' });

async function createProject(page, quick = false) {
  await page.goto(base);
  await page.getByRole('link', { name: 'New project' }).click();
  await page.getByPlaceholder('Untitled game').fill(quick ? 'Репетиция' : name);
  for (const choice of ['No AI', 'No engine']) {
    assert.equal(await button(page, choice).getAttribute('aria-pressed'), 'true');
  }
  await page.getByLabel('Game idea').fill(quick ? idea : pitch);
  if (!quick) {
    await page.locator('input[type=file]').setInputFiles({
      name: 'palette.txt', mimeType: 'text/plain', buffer: Buffer.from(reference),
    });
    await page.locator('.project-options summary').click();
    await page.getByRole('combobox').selectOption('ru');
    await page.screenshot({ path: join(output, '01-new.png'), fullPage: true });
  }
  await button(page, 'Create project').click();

  const tour = page.getByRole('dialog');
  for (const action of ['Start tutorial', 'Next', 'Next', 'Next', 'Open Reception']) {
    await button(tour, action).click();
  }
  await button(page, 'Start interview').click();
}

async function interview(page) {
  const progress = page.getByRole('progressbar', { name: 'Interview position' });
  const choices = page.getByRole('group', { name: 'Suggested answers' });
  const input = id => page.getByRole('textbox', { name: questions.get(id), exact: true });
  for (const [index, [id, option, answer = '']] of script.entries()) {
    const field = input(id);
    await field.waitFor();
    const number = Number(await progress.getAttribute('aria-valuenow'));
    const total = Number(await progress.getAttribute('aria-valuemax'));
    assert.ok(number > 0 && number <= total, id);
    if (index < 9) assert.deepEqual([number, total], [index + 1, 9], id);
    if (index === 0) assert.equal(await field.inputValue(), pitch);

    if (id === 'mechanics-0') {
      await field.fill(discarded);
      await button(page, 'Next').click();
      await input('mechanics-8').waitFor();
      await button(page, 'Previous').click();
      assert.equal(await field.inputValue(), discarded);
    }
    if (option) {
      await button(choices, option).click();
      assert.equal(await button(choices, option).getAttribute('aria-pressed'), 'true');
    }
    if (answer) await field.fill(answer);
    if (id === 'art-2') {
      await page.reload();
      assert.equal(await field.inputValue(), answer, 'Reload should restore the unsent draft');
    }
    const question = await page.locator('.question-prompt h2').innerText();
    assert.equal(question, questions.get(id));
    const section = await page.locator('.assistant-step span').first().innerText();
    const hint = await page.locator('.question-prompt p').allTextContents();
    const options = await choices.getByRole('button').allInnerTexts();
    const value = [option, answer].filter(Boolean).join(' — ');
    transcript.push({ id, question, section, options, value, hint: hint.join(' ') });
    if (['core-7', 'art-0', 'mechanics-8', 'scope-6'].includes(id)) await snap(page, id);
    if (index === script.length - 1) assert.equal(number, total);
    await button(page, index === 8 || index === script.length - 1 ? 'Save plan' : 'Next').click();
    if (index === 8) {
      await page.getByRole('heading', { name: 'Your plan is ready' }).waitFor();
      const sheet = page.getByRole('region', { name: 'First playable brief' });
      assert.deepEqual(await sheet.locator('dd').allTextContents(), transcript.map(q => q.value));
      await snap(page, '01-brief');
      await button(page, 'Export ZIP').click();
      const quick = await exportZip(page, 'brief');
      const gdd = new TextDecoder().decode(quick['docs/01-gdd.md']);
      const overview = new TextDecoder().decode(quick['START-HERE.md']);
      for (const { value } of transcript) assert.ok(gdd.includes(value) && overview.includes(value), value);
      assert.ok(new TextDecoder().decode(quick['docs/06-art-bible.md']).includes(script[2][2]));
      await button(page, 'Back').click();
      await button(page, 'Add details').click();
    }
  }
  await page.getByRole('heading', { name: 'Your plan is ready' }).waitFor();
  await snap(page, '02-ready');
  await page.getByText('Review answers', { exact: true }).click();
  assert.deepEqual(await page.locator('.past .soft').allTextContents(), transcript.map(q => q.value));
  console.log('Reviewed', transcript.length, 'answers');
}

async function reviewLibrary(page) {
  await button(page, 'View files').click();
  const index = page.getByRole('navigation', { name: 'Markdown files' });
  const reader = page.getByRole('region', { name: 'File reader' });
  for (const { title, path } of content.templates.filter(t => t.required)) {
    await index.getByRole('button', { name: title + ' To review', exact: true }).click();
    await reader.getByText(path, { exact: true }).waitFor();
    await reader.getByText(idea, { exact: true }).waitFor();
    if (path === 'docs/01-gdd.md') await snap(page, '02-library');
    await button(reader, 'Show source').click();
    library.set(path, await reader.locator('pre').textContent());
  }
}

async function checklist(page) {
  const open = async item => {
    await button(page, 'Open studio menu').click();
    await button(page.getByRole('dialog', { name: 'Studio menu' }), item).click();
  };
  await open('Game plan');
  await page.getByLabel('New checklist item').fill(step);
  await button(page, 'Add').click();
  const check = page.getByRole('checkbox', { name: step });
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/plan') && r.request().method() === 'PATCH' && r.ok()),
    check.check(),
  ]);
  await page.getByLabel('New checklist item').fill(todo);
  await button(page, 'Add').click();
  const pending = page.getByRole('checkbox', { name: todo });
  await pending.waitFor();
  await page.reload();
  await check.waitFor();
  assert.ok(await check.isChecked());
  assert.ok(!await pending.isChecked());
  await snap(page, '03-checklist');
  await open('Reception');
}

async function exportZip(page, label, handoff = false) {
  const choice = button(page, handoff ? 'Agent handoff' : 'Plan only');
  if (handoff) await choice.click();
  assert.equal(await choice.getAttribute('aria-pressed'), 'true');
  const preview = page.getByLabel('Handoff preview');
  await page.waitForFunction(() => document.querySelector('[aria-label="Handoff preview"]')?.value.startsWith('# '));
  if (label === 'plan') await snap(page, '04-export');
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Download ZIP').click()]);
  assert.match(download.suggestedFilename(), handoff ? /-handoff\.zip$/ : /-plan\.zip$/);
  const zip = join(output, label + '.zip');
  await download.saveAs(zip);
  const files = unzipSync(await readFile(zip));
  assert.equal(new TextDecoder().decode(files[handoff ? 'HANDOFF.md' : 'START-HERE.md']), await preview.inputValue());
  return files;
}

async function finishEarly(page) {
  await createProject(page, true);
  await button(page, 'Next').click();
  await page.getByRole('heading', { name: questions.get('core-7') }).waitFor();
  await button(page, 'Skip').click();
  await page.getByRole('heading', { name: questions.get('art-0') }).waitFor();
  await button(page, 'Skip').click();
  const firstAction = script.find(([id]) => id === 'core-1')[2];
  await page.getByRole('textbox', { name: questions.get('core-1') }).fill(firstAction);
  await button(page, 'Finish early').click();
  await button(page, 'Export ZIP').waitFor();
  await page.getByRole('heading', { name: 'Draft saved' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Decide / }).count(), 6);
  await snap(page, '05-early');
  await button(page, 'Export ZIP').click();
  const compact = await exportZip(page, 'early-plan');
  const files = await exportZip(page, 'early', true);
  const brief = new TextDecoder().decode(files['HANDOFF.md']);
  const open = brief.split('## Open questions')[1].split('## Team')[0];
  assert.ok(open.includes(questions.get('core-7')), 'Skipped genre should be an open question');
  assert.ok(brief.includes(questions.get('core-1') + ' ' + firstAction));
  for (const [id] of script.slice(0, 9)) {
    if (['core-0', 'core-1', 'art-0'].includes(id)) continue;
    assert.ok(open.includes(questions.get(id)) && new TextDecoder().decode(compact['START-HERE.md']).includes(questions.get(id)), id);
  }
  assert.ok(!brief.includes(name) && !brief.includes('palette.txt'), 'Project data leaked into second ZIP');
  assert.ok(files['docs/12-qa-plan.md']?.length);
  await button(page, 'Back').click();
  await button(page, 'Decide Genre').click();
  await page.getByRole('heading', { name: questions.get('core-7') }).waitFor();
  await button(page, 'Puzzle').click();
  await button(page, 'Next').click();
  await page.getByRole('textbox', { name: questions.get('art-0') }).fill('PSX horror');
  await button(page, 'Next').click();
  assert.equal(await page.getByRole('textbox', { name: questions.get('core-1') }).inputValue(), firstAction);
  await button(page, 'Finish early').click();
  await page.getByRole('region', { name: 'First playable brief' }).getByText('PSX horror').waitFor();
  await page.getByLabel('Optional topic').selectOption({ label: 'Audio' });
  await button(page, 'Add details').click();
  await page.getByRole('heading', { name: questions.get('audio-0') }).waitFor();
  await page.reload();
  await button(page, 'Silence').click();
  await button(page, 'Next').click();
  await page.getByRole('heading', { name: 'Draft saved' }).waitFor();
  await page.getByText('Review answers', { exact: true }).click();
  assert.ok((await page.locator('.past .soft').allTextContents()).includes('Silence'));
  return { open, qa: new TextDecoder().decode(files['docs/12-qa-plan.md']) };
}

async function freshPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.context().route('**/*', localOnly);
  return page;
}

let browser, page;
try {
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch(executablePath ? { executablePath }
    : existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' });
  page = await freshPage(browser);
  await createProject(page);
  await interview(page);
  await reviewLibrary(page);
  await checklist(page);
  await button(page, 'Export ZIP').click();
  const compact = await exportZip(page, 'plan');
  const files = await exportZip(page, 'handoff', true);
  const project = store.state.projects.find(p => p.name === name);
  await verifyPlan({ files, compact, project, library, questions, transcript });
  await page.close();
  page = await freshPage(browser);
  const early = await finishEarly(page);
  assert.deepEqual(errors, []);
  assert.equal(store.state.tasks.length, 0);
  const findings = await writeReport({ files, compact, library, transcript, blocked, early, output });
  console.log('PASS: brief, full interview, library, checklist, early finish and five ZIP downloads');
  for (const finding of findings) console.warn('REVIEW:', finding);
  if (process.argv.includes('--strict') && findings.length) process.exitCode = 1;
} catch (error) {
  console.error(errors, 'Last answer:', transcript.at(-1)?.id);
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(-900));
    await snap(page, 'failure');
  }
  throw error;
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
  await store.flush();
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
