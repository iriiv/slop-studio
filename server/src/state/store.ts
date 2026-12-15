import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { DATA_DIR } from '../config';
import type { AppState, Settings } from '../../../shared/types';
import { DEFAULT_TIERS, autoTiers } from '../../../shared/models';

export const bus = new EventEmitter();

export const defaultSettings = (): Settings => ({
  projectsFolder: null,
  docLanguage: 'en',
  codexEnabled: true,
  codexModel: '',
  modelTiers: autoTiers(),
  teamTiers: { ...DEFAULT_TIERS },
  codexProjectContext: true,
  demoMode: true,
  maxConcurrentTasks: 2,
  onboardingDone: false,
});

export const defaultState = (): AppState => ({
  version: 2,
  projects: [],
  references: [],
  gallery: [],
  interviews: {},
  employees: [],
  tasks: [],
  docs: {},
  settings: defaultSettings(),
});

type SavedState = Omit<Partial<AppState>, 'version'> & { version?: 1 | 2 };

export function restoreState(parsed: SavedState): AppState {
  const state: AppState = {
    ...defaultState(),
    ...parsed,
    version: 2,
    settings: { ...defaultSettings(), ...parsed.settings },
    docs: parsed.docs ?? {},
    gallery: parsed.gallery ?? [],
    interviews: parsed.interviews ?? {},
  };
  // Preserve a previously pinned model for all runs until the director chooses new defaults.
  state.settings.modelTiers = { ...autoTiers(parsed.settings?.codexModel), ...parsed.settings?.modelTiers };
  state.settings.teamTiers = { ...DEFAULT_TIERS, ...parsed.settings?.teamTiers };
  delete state.settings.autoModels;
  if (parsed.version === 1) {
    // Only change the default for future projects. Each existing project keeps its own language.
    state.settings.docLanguage = 'en';
  }
  // Legacy release stages could be reached with only a Markdown draft.
  for (const project of state.projects) {
    if (project.engine === 'roblox' && !project.studioBuild && ['qa','release'].includes(project.stage)) {
      project.stage = 'development';
      for (const task of state.tasks.filter(t => t.projectId === project.id && (t.kind === 'dev' || t.kind === 'qa') && t.status === 'done')) {
        task.status = 'review';
        task.summary = 'Legacy draft only. Run in Studio to collect gameplay evidence.';
      }
    }
  }
  return state;
}

class Store {
  state: AppState = defaultState();
  private readonly file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(file: string) {
    this.file = file;
    this.load();
  }

  private load(): void {
    try {
      this.state = restoreState(JSON.parse(fs.readFileSync(this.file, 'utf8')) as SavedState);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error('Could not load the studio database. Check db.json before restarting.', { cause: error });
      }
      this.state = defaultState();
    }
  }

  mutate<T>(fn: (s: AppState) => T): T {
    const result = fn(this.state);
    this.changed();
    return result;
  }

  private changed(): void {
    bus.emit('change');
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, 150);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      const { autoModels: _runtime, ...settings } = this.state.settings;
      fs.writeFileSync(tmp, JSON.stringify({ ...this.state, settings }, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('Could not save the studio database.', err);
    }
  }

  /** Cancel tasks interrupted by a server restart. */
  recoverInterrupted(): void {
    let touched = false;
    for (const task of this.state.tasks) {
      if (task.status === 'running' || task.status === 'queued') {
        task.status = 'cancelled';
        task.finishedAt = new Date().toISOString();
        touched = true;
      }
    }
    for (const employee of this.state.employees) {
      if (employee.status !== 'idle') {
        employee.status = 'idle';
        employee.taskId = null;
        touched = true;
      }
    }
    if (touched) this.changed();
  }
}

export const store = new Store(path.join(DATA_DIR, 'db.json'));
