import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { name, pitch, idea, discarded, step, todo, reference, script } from './lighthouse.mjs';

const sections = {
  'docs/00-vision.md': ['core-3', 'core-6', 'scope-0', 'scope-6'],
  'docs/01-gdd.md': script.slice(1).map(([id]) => id),
  'docs/02-mechanics.md': ['core-10', 'mechanics-8', 'mechanics-1', 'mechanics-7', 'controls-1'],
  'docs/06-art-bible.md': ['story-4', 'art-0', 'art-2', 'art-6', 'audio-0', 'audio-1'],
  'docs/11-technical-spec.md': ['tech-0', 'tech-2', 'controls-1', 'tech-1', 'art-5'],
  'docs/12-qa-plan.md': ['scope-4', 'scope-0', 'scope-5', 'tech-2'],
  'docs/15-roadmap.md': ['scope-4', 'scope-0', 'scope-5', 'scope-1', 'scope-6'],
};

function text(files, path) {
  assert.ok(files[path]?.length, 'Missing or empty file ' + path);
  return new TextDecoder('utf-8', { fatal: true }).decode(files[path]);
}

export async function verifyPlan({ files, compact, project, library, questions, transcript }) {
  assert.equal(project.assistant, 'local');
  assert.equal(project.engine, 'none');
  assert.equal(project.docLanguage, 'ru');
  assert.equal(new Set(transcript.map(q => q.section)).size, 10);
  assert.equal(library.size, Object.keys(sections).length);
  const interview = text(files, 'interview.md');
  const handoff = text(files, 'HANDOFF.md');
  assert.match(text(files, 'START-HERE.md'), /HANDOFF\.md/);
  assert.match(text(files, 'AGENTS.md'), /Russian/);
  assert.match(handoff, /No engine selected/);
  assert.doesNotMatch(interview, /Unanswered|Left to the team/);
  const byId = new Map(transcript.map(q => [q.id, q]));
  for (const [id, option, answer] of script) {
    const { question, value } = byId.get(id);
    const block = interview.split('\n' + question + '\n')[1]?.split('\n### ')[0];
    assert.ok(block && (!option || block.includes(option)) && (!answer || block.includes(answer)), 'interview.md ' + id);
    assert.ok(handoff.includes(question + ' ' + value), 'HANDOFF.md ' + id);
  }
  for (const hidden of ['mechanics-9', 'mechanics-10', 'mechanics-11', 'story-0', 'art-3', 'story-2', 'art-4', 'mechanics-2']) {
    assert.ok(!interview.includes(questions.get(hidden)) && !handoff.includes(questions.get(hidden)), hidden);
  }

  for (const [path, ids] of Object.entries(sections)) {
    const md = text(files, path);
    assert.equal(md, library.get(path), 'Library vs ZIP ' + path);
    assert.ok(md.startsWith('# ' + name) && md.includes(idea), path);
    assert.doesNotMatch(md, /Undecided|\{\{name\}\}|undefined|\uFFFD/);
    for (const id of ids) {
      const { question, value } = byId.get(id);
      assert.ok(md.includes('## ' + question + '\n\n' + value), path + ' ' + id);
    }
  }

  const ref = Object.keys(files).find(key => /^docs\/references\/[^/]+-palette\.txt$/.test(key));
  assert.ok(ref, 'Missing uploaded reference');
  const common = [...library.keys(), 'interview.md', 'CHECKLIST.md', 'docs/references/references.md', ref];
  assert.deepEqual(Object.keys(compact).sort(), [...common, 'START-HERE.md'].sort());
  for (const path of common) assert.deepEqual(compact[path], files[path], path);
  assert.ok(text(compact, 'START-HERE.md').includes(idea));
  assert.ok(text(files, 'CHECKLIST.md').includes('- [x] ' + step));
  assert.ok(text(files, 'CHECKLIST.md').includes('- [ ] ' + todo));
  const qa = text(files, 'docs/12-qa-plan.md');
  assert.match(qa, /Last action/);
  assert.match(qa, /Missed goal/);
  assert.match(qa, /Expected result/);
  assert.ok(qa.includes(byId.get('mechanics-7').value));
  assert.ok(text(files, 'docs/15-roadmap.md').includes('## Deferred features'));
  assert.equal(text(files, ref), reference);
  assert.ok(text(files, 'docs/references/references.md').includes(basename(ref)));
  assert.ok(text(files, 'docs/06-art-bible.md').includes('references/' + basename(ref)));
  assert.ok(interview.includes(ref) && handoff.includes(ref));
  for (const path of [...library.keys(), 'interview.md', 'prompts/global-prompt.md', ref]) {
    const disk = await readFile(join(project.folder, path), 'utf8');
    assert.equal(text(files, path), disk, 'Project folder vs ZIP ' + path);
  }
  for (const path of Object.keys(files).filter(p => p.endsWith('.md'))) {
    const md = text(files, path);
    assert.ok(!md.includes(project.folder) && !md.includes(discarded), 'Unexpected private path or old answer in ' + path);
  }
  console.log('Verified', library.size, 'Markdown files against the reader and disk, plus all answers and the reference');
}

// Editorial checks are reported separately from broken UI or lost answers.
// --strict turns the current quality backlog into a failing acceptance test.
export async function writeReport({ files, compact, library, transcript, blocked, early, output }) {
  const paths = Object.keys(files);
  const read = path => text(files, path);
  const handoff = read('HANDOFF.md');
  const qa = read('docs/12-qa-plan.md');
  const templates = [...handoff.matchAll(/^- (docs\/.+?\.md) — empty/gm)].map(m => m[1]);
  const stale = ['HANDOFF.md', 'prompts/global-prompt.md', 'interview.md'].filter(path => read(path).includes(pitch));
  const all = paths.filter(p => p.endsWith('.md')).map(read).join('\n');
  const findings = [];
  if (stale.length) findings.push('Исходные четыре буя за 15 ходов остались в ' + stale.join(', ') + '. В GDD уже три буя за 12 ходов.');
  const missing = [step, todo].filter(item => !all.includes(item));
  if (missing.length) findings.push('В Markdown отсутствуют пункты Game plan — ' + missing.map(s => '«' + s + '»').join(', ') + '.');
  if (qa.includes('лучший результат') && read('docs/15-roadmap.md').includes('сохранение рекордов')) {
    findings.push('В QA попала проверка рекордов, отложенных за пределы прототипа.');
  }
  const missingScope = transcript.filter(q => ['mechanics-7', 'scope-0', 'scope-5'].includes(q.id) && !early.open.includes(q.question));
  if (missingScope.length) {
    findings.push('В открытых вопросах пропущены ' +
      missingScope.map(q => '«' + q.question + '»').join(', ') + '.');
  }
  if (blocked.length) findings.push('Обнаружены запросы к интеграциям — ' + blocked.join(', '));
  const copies = [...library.keys(), 'START-HERE.md', 'CHECKLIST.md', 'HANDOFF.md', 'interview.md', 'prompts/global-prompt.md'];
  const report = [
    '# Плейтест «Свет маяка»', '',
    'Режим No AI и No engine. Браузер блокирует подключения к инструментам. Ответы заданы сценарием.',
    '', '## Результат', '',
    '- Восемь решений и описание стиля дают [краткий план](brief.zip). Всего с девятью дополнительными разделами — ' + transcript.length + '.',
    '- Проверены возврат, изменение ответа и восстановление черновика. Предпросмотры совпали с файлами в пяти выгрузках.',
    '- ' + library.size + ' документов совпали в библиотеке, папке проекта и обоих форматах ZIP.',
    '- В [компактном архиве](plan.zip) файлов — ' + Object.keys(compact).length + '. Есть референс и чек-лист с сохранёнными отметками.',
    '- ' + paths.length + ' файлов в полном архиве, из них ' + paths.filter(p => p.startsWith('.agents/')).length + ' в .agents/.',
    '- Пустых шаблонов по данным HANDOFF.md — ' + templates.length + '.',
    '- Перехвачено фоновых запросов — ' + blocked.length + '. Задачи не запускались.',
    '', '## Замечания', '', ...(findings.length ? findings.map(s => '- ' + s) : ['Проверки качества пройдены.']),
    '', '## Документы полного проекта', '',
    ...copies.map(path =>
      '- [' + path + '](' + basename(path) + ')'),
    '', '## Быстрое завершение', '',
    'Сохранены идея и первое действие, жанр пропущен. Приложение показало черновик. Проверен возврат к пропущенному жанру. Ниже открытые вопросы из второго HANDOFF.md.',
    '', early.open.trim(), '', '### QA после двух ответов', '', '~~~md', early.qa.split('## Asset review')[0].trim(), '~~~',
    '', '## Полное интервью', '',
  ];
  for (const { section, question, hint, options, value } of transcript) {
    report.push('### ' + section, '', '**' + question + '**', '');
    if (hint) report.push('> ' + hint, '');
    if (options.length) report.push('Варианты — ' + options.join(' · '), '');
    report.push('Ответ — ' + value, '');
  }
  for (const path of copies) {
    await writeFile(join(output, basename(path)), compact[path] ?? files[path]);
  }
  await writeFile(join(output, 'report.md'), report.join('\n'));
  return findings;
}
