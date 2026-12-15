import type { Area } from './areas';
import type { Stage } from './stages';
import type { GamePlan } from './gamePlan';
import type { ModelGroup, ModelRoute, ModelTier, TierModels } from './models';

export const engineNames = {
  none: 'No engine selected', roblox: 'Roblox', unity: 'Unity', unreal: 'Unreal Engine', godot: 'Godot',
} as const;
export type Engine = keyof typeof engineNames;
export type DocLanguage = 'ru' | 'en';

export type ProjectAssistant = 'local' | 'codex';

export interface Project {
  /** Local Codex identifiers only. Transcripts stay in Codex's session store. */
  codexSessions?: Record<string, {
    threadId?: string;
    name: string;
    updatedAt: string;
    error?: string;
  }>;
  assistant?: ProjectAssistant;
  id: string;
  slug: string;
  name: string;
  engine: Engine;
  workspace?: 'plan' | 'office';
  gamePlan?: GamePlan;
  starterTeamAdded?: boolean;
  autoApprove?: boolean;
  folder: string;
  stage: Stage;
  studioBuild?: string;
  studioQaTask?: string;
  studioSources?: Partial<Record<'client' | 'server', { file: string; hash: string }>>;
  /** The director skipped required approvals to start development. */
  stageForced: boolean;
  /** Index into POWER_LEVELS. Omit to share the studio's default task limit. */
  powerLevel?: number;
  /** Selected images in this project's local references, indexed by store format. */
  artwork?: Partial<Record<'icon' | 'thumbnail' | 'banner', string>>;
  globalPrompt: string;
  docLanguage: DocLanguage;
  createdAt: string;
  updatedAt: string;
}

export type ReferenceKind = 'image' | 'text' | 'pdf' | 'archive' | 'other';

export interface Reference {
  id: string;
  projectId: string;
  /** Filename inside docs/references. */
  filename: string;
  kind: ReferenceKind;
  caption: string;
  size: number;
  uploadedAt: string;
}

export interface GalleryItem {
  storage?: 'assets' | 'art';
  assetTaskId?: string;
  conceptId?: string;
  modelFile?: { filename: string; sha256: string; size: number };
  playtest?: { build: string; kind: 'dev' | 'qa'; place: string; verdict?: 'pass' | 'fail' | 'uncertain'; reason?: string };
  id: string;
  projectId: string;
  taskId: string | null;
  assigneeId?: string | null;
  title: string;
  description: string;
  kind: 'model' | 'art' | 'animation';
  status: 'pending' | 'approved' | 'rejected' | 'changes';
  media: { id: string; filename: string; kind: 'image' | 'video'; sha256?: string }[];
  createdAt: string;
  feedback?: string;
  revisionTaskId?: string | null;
  reviewedAt?: string;
}

export interface Question {
  id: string;
  area: Area;
  text: string;
  hint?: string;
  options?: string[];
}

export interface Answer {
  questionId: string;
  text: string;
  option: string;
  /** The director delegated this decision to the team. */
  delegated: boolean;
}

export interface InterviewRound {
  /** Starter brief for a new local project, before any optional topic rounds. */
  quick?: boolean;
  /** Return to the brief after the chosen topic, including after a reload. */
  singleTopic?: boolean;
  section?: number;
  clarificationChecked?: boolean;
  id: string;
  index: number;
  questions: Question[];
  createdAt: string;
}

export type InterviewStatus = 'idle' | 'active' | 'done';

export interface Interview {
  inactiveAnswers?: Answer[];
  status: InterviewStatus;
  rounds: InterviewRound[];
  answers: Answer[];
}

export type EmployeeStatus = 'idle' | 'working' | 'error';

export interface AvatarSpec {
  skin: number;
  hair: number;
  shirt: number;
  hairStyle: number;
}

export interface Employee {
  powerManaged?: boolean;
  id: string;
  projectId: string;
  roleId: string;
  name: string;
  avatar: AvatarSpec;
  hiredAt: string;
  status: EmployeeStatus;
  taskId: string | null;
  stats: { done: number; failed: number };
}

export type TaskKind = 'doc' | 'review' | 'dev' | 'art' | 'audio' | 'copy' | 'qa' | 'research';
export type SuggestedTask = {
  title: string;
  description: string;
  kind: Exclude<TaskKind, 'doc' | 'review'>;
  assigneeId: string;
};
export type TaskStatus = 'backlog' | 'queued' | 'running' | 'review' | 'done' | 'failed' | 'cancelled';

export type ActivityKind = 'handoff' | 'message' | 'command' | 'file' | 'status' | 'error';

export interface ActivityItem {
  id: string;
  ts: string;
  kind: ActivityKind;
  text: string;
}

export interface Task {
  writtenBrief?: boolean;
  imageKind?: 'concept' | 'texture' | 'sprite' | 'icon';
  studioId?: string;
  autopilot?: boolean;
  repairRound?: number;
  recovery?: string;
  id: string;
  projectId: string;
  title: string;
  description: string;
  kind: TaskKind;
  status: TaskStatus;
  /** The last run mode is informational. Each new run must explicitly opt into Codex. */
  mode?: 'demo' | 'codex';
  /** Frozen when the director submits this run. */
  modelRoute?: ModelRoute;
  assigneeId: string | null;
  /** Project-relative path of the document linked to this task. */
  docPath: string | null;
  createdBy: 'plan' | 'user';
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: string | null;
  files: string[];
  log: ActivityItem[];
}

export type DocStatus = 'empty' | 'draft' | 'review' | 'approved';

export interface DocRecord {
  status: DocStatus;
  /** A document is empty while its contents match the initial template hash. */
  templateHash: string | null;
  interviewHash?: string;
  updatedAt: string;
  reviewPath: string | null;
}

export interface DocInfo {
  /** Project-relative path, such as docs/01-gdd.md. */
  path: string;
  title: string;
  ownerRoleId: string | null;
  required: boolean;
  status: DocStatus;
  size: number;
  updatedAt: string;
  fromTemplate: boolean;
  reviewPath: string | null;
  summary: string;
}

export type IntegrationId = 'codex' | 'studio' | 'robloxMcp' | 'godot' | 'godotMcp' | 'blenderMcp';
export type IntegrationState = 'ok' | 'warn' | 'missing';

export interface IntegrationStatus {
  unsupported?: boolean;
  running?: boolean;
  id: IntegrationId;
  title: string;
  state: IntegrationState;
  detail: string;
  skillId: string | null;
  checkedAt: string;
}

export interface Settings {
  projectsFolder: string | null;
  docLanguage: DocLanguage;
  codexEnabled: boolean;
  codexModel: string;
  modelTiers: TierModels;
  teamTiers: Record<ModelGroup, ModelTier>;
  /** Read-only snapshot from the local Codex catalog. Never supplied by a settings patch. */
  autoModels?: TierModels;
  codexProjectContext: boolean;
  demoMode: boolean;
  maxConcurrentTasks: number;
  autoHireQA?: boolean;
  onboardingDone: boolean;
}

export interface AppState {
  version: 2;
  projects: Project[];
  references: Reference[];
  gallery?: GalleryItem[];
  interviews: Record<string, Interview>;
  employees: Employee[];
  tasks: Task[];
  /** Project ID → document path → record. */
  docs: Record<string, Record<string, DocRecord>>;
  settings: Settings;
}

export interface AdviceHire {
  roleId: string;
  reason: string;
  priority: 'need' | 'nice';
}

export interface Advice {
  headline: string;
  hires: AdviceHire[];
  nextSteps: string[];
  alerts: string[];
}

export interface SkillDoc {
  id: string;
  title: string;
  summary: string;
  integration: IntegrationId | null;
  body: string;
}

export interface DocTemplateInfo {
  /** Original Markdown with the game title placeholder preserved. */
  body?: string;
  path: string;
  title: string;
  ownerRoleId: string;
  required: boolean;
  summary: string;
}
