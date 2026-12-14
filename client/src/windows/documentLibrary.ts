import type { DocInfo, DocTemplateInfo, Task } from '@shared/types';
import { fmtWhen } from '../lib/format';

export interface DocumentEntry {
  path: string;
  title: string;
  document?: DocInfo;
  template?: DocTemplateInfo;
  reviewOf?: string;
}

export type DocumentGroup = [string, DocumentEntry[]];

// Keep the timestamped filenames for export, but use readable labels in both lists.
function documentTitle(doc: DocInfo) {
  const match = /^docs\/(idea|(?:icon|thumbnail|banner)-prompt)-(\d{13})\.md$/.exec(doc.path);
  if (!match) return doc.title;
  const label = match[1] === 'idea' ? 'Notes from your assistant'
    : match[1][0].toUpperCase() + match[1].slice(1).replace('-', ' ');
  return label + ' · ' + fmtWhen(new Date(Number(match[2])).toISOString());
}

export function documentGroups(docs: DocInfo[], templates: DocTemplateInfo[], tasks: Task[], library: boolean): DocumentGroup[] {
  const entries = docs
    .filter((doc) => !doc.path.startsWith('docs/references/'))
    .map((document) => ({ path: document.path, title: documentTitle(document), document }));

  if (!library) return [
    ['Required', entries.filter(({ document }) => document.required)],
    ['Optional', entries.filter(({ document }) => !document.required && document.fromTemplate)],
    ['Project notes', entries.filter(({ document }) => !document.fromTemplate)],
  ];

  const reports = new Map<string, DocumentEntry>();
  for (const { document } of entries) {
    if (document.reviewPath) reports.set(document.reviewPath, {
      path: document.reviewPath, title: document.title, reviewOf: document.path,
    });
  }
  // Older reviews may still belong to a task after the source document changes.
  for (const task of tasks) {
    for (const path of task.files) {
      if (path.startsWith('docs/reviews/') && path.endsWith('.md') && !reports.has(path)) {
        reports.set(path, { path, title: task.title, reviewOf: task.docPath ?? undefined });
      }
    }
  }
  return [
    ['Project documents', entries.filter(({ document }) => !document.fromTemplate || document.status !== 'empty')],
    ['Review reports', [...reports.values()]],
    ['Templates', templates.map((template) => ({ path: template.path, title: template.title, template }))],
  ];
}

// The original templates keep writing prompts in comments below each section heading.
export function writingGuide(body: string) {
  const sections = /^#{2,3}[ \t]+(?:\d+\.\s*)?(.+?)\r?\n\s*<!--\s*([\s\S]+?)\s*-->/gm;
  return Array.from(body.matchAll(sections), ([, title, prompt]) => ({ title, prompt }));
}
