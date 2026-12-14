import { useContext, useState } from 'react';
import { useNavigate } from 'react-router';
import { areaById, type Area } from '@shared/areas';
import { engineNames, type Project, type InterviewRound } from '@shared/types';
import { P, api } from '../lib/api';
import { act, interviewOf, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import { GalleryLink } from './References';

interface Draft {
  option: string;
  text: string;
  delegated: boolean;
}

function recall<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}
function remember(key: string, value: unknown) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Server-side saves still run on navigation. */ }
}

export function InterviewWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp(s => s.state)!;
  const navigate = useNavigate();
  const back = useContext(WindowBack) ?? onClose;
  const iv = interviewOf(state, project.id);
  const codex = useApp(s => s.integrations?.find(tool => tool.id === 'codex'));
  const connected = state.settings.codexEnabled && codex?.state === 'ok';
  const active = iv.status === 'active';
  const done = iv.status === 'done';
  const base = P(project.id) + '/interview';
  const go = (path: string) => navigate('/p/' + project.id + '/' + path);
  const questions = iv.rounds.flatMap(r => r.questions).filter(q =>
    q.area !== 'audience' && q.area !== 'monetization' && !q.text.includes('share a server') && q.id !== 'mechanics-2');
  const draftKey = 'interview-draft-' + project.id;
  const positionKey = 'interview-position-' + project.id;
  const [cursor, setCursor] = useState<number>(() => recall<number>(positionKey, 0));
  const [draft, setDraft] = useState<Record<string, Draft>>(() => active ? recall(draftKey, {}) : {});
  const [busy, setBusy] = useState(false);
  const index = Math.max(0, Math.min(cursor, questions.length - 1));
  const q = questions[index];
  const saved = iv.answers.find(a => a.questionId === q?.id);
  const value = q && (draft[q.id] ?? saved ?? {
    text: q.id === 'core-0' ? project.globalPrompt.slice(0, 5000) : '', option: '', delegated: false,
  });
  const last = index === questions.length - 1 && iv.rounds.length >= 4;
  const move = (i: number) => { setCursor(i); remember(positionKey, i); };
  const start = async () => {
    setBusy(true);
    const result = await act(() => api.post(base + '/start'));
    if (result) { move(0); setDraft({}); }
    setBusy(false);
  };
  const save = async () => {
    if (!active || !q || !value) return true;
    const result = await act(() => api.post(base + '/answers', {
      answers: [{ questionId: q.id, text: value.text, option: value.option, delegated: value.delegated }],
    }));
    return Boolean(result);
  };
  const proceed = async (action: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { if (await save()) await action(); } finally { setBusy(false); }
  };
  const finish = async () => {
    const result = await act(() => api.post(base + '/finish'), 'Game plan saved');
    if (result) {
      remember(draftKey, null);
      remember(positionKey, null);
      setDraft({});
    }
  };
  const next = async () => {
    if (last) return finish();
    if (index + 1 < questions.length) return move(index + 1);
    const result = await act(() => api.post<{ round: InterviewRound | null }>(base + '/next'));
    if (!result) return;
    if (!result.round) return finish();
    move(index + 1);
  };
  useBeforeShortcut(active ? action => { void proceed(action); } : null);
  return <Window title="Reception" icon="bell" size="chat"
    onBack={() => void proceed(back)} onClose={() => void proceed(onClose)}
    footer={active ? <>
      <Button size="sm" disabled={!index || busy} onClick={() => proceed(() => move(index - 1))}>Previous</Button>
      <span className="spacer" />
      {!last && <Button size="sm" variant="ghost" disabled={busy} onClick={() => proceed(finish)}>Finish early</Button>}
      <Button size="sm" variant="carpet" disabled={busy} onClick={() => proceed(next)}>
        {busy ? 'Saving…' : last ? 'Save plan' : value?.option || value?.text.trim() || value?.delegated ? 'Next' : 'Skip'}
      </Button>
    </> : done ? <>
      <Button size="sm" icon="folder" onClick={() => go('export')}>Export ZIP</Button>
      <span className="spacer" />
      <Button size="sm" variant="carpet" icon="play" onClick={() => go('build')}>Build with Codex</Button>
    </> : <Button variant="carpet" icon="chat" disabled={busy} onClick={start}>Start interview</Button>}>
    <section className="assistant-desk">
      <div className="assistant-id"><img src="/mascot.svg" alt="" width="46" height="38" />
        <span><strong>Studio Assistant</strong><small>{project.name}</small></span>
      </div>
      {!done && !active && <>
        <h2>What game do you want to make?</h2>
        <p>You’re the boss. I’ll ask one question at a time and turn your answers into a local game plan. You can skip any question.</p>
        {project.globalPrompt && <blockquote>{project.globalPrompt}</blockquote>}
        <p>This interview runs locally without AI. At the end, take the ZIP anywhere or connect Codex to start coding.</p>
        <GalleryLink project={project} />
      </>}
      {active && q && <>
        <div className="assistant-step">Question {index + 1} · {areaById(q.area).title}</div>
        <fieldset key={q.id} disabled={busy}>
          <QuestionCard question={q} value={value} onChange={change => {
            const updated = { ...draft, [q.id]: change };
            setDraft(updated);
            remember(draftKey, updated);
          }} />
        </fieldset>
        <div className="row">
          <Button size="sm" disabled={busy} onClick={() => proceed(() => go('references'))}>References</Button>
          <Button size="sm" variant="ghost" disabled={busy}
            onClick={() => proceed(() => go('roadmap?chat=1&interview=1'))}>Ask assistant</Button>
        </div>
        <small>Skip anything you haven’t decided. Optional chat uses Codex tokens when you send a message.</small>
      </>}
      {done && <>
        <h2>Your plan is ready</h2>
        <p><strong>Engine · {engineNames[project.engine]}</strong></p>
        <p>Your answers and design files are saved on this computer. You can export them now without connecting any tools.</p>
        <details><summary>Review answers</summary><PastRounds projectId={project.id} /></details>
        <div className="row">
          <Button size="sm" disabled={busy} onClick={start}>Edit answers</Button>
          <Button size="sm" onClick={() => go('files')}>View files</Button>
          <Button size="sm" onClick={() => go('roadmap?chat=1')}>Ask assistant</Button>
        </div>
        <h3>Ready to build?</h3>
        <p>{connected ? 'Codex is connected.' : 'Connect Codex in Build setup to start development.'} Choose tasks and models to write local source files. Review the code before importing it into your engine.</p>
        <Button size="sm" onClick={onClose}>Meet your team</Button>
      </>}
    </section>
  </Window>;
}

function QuestionCard({
  question,
  value,
  onChange,
}: {
  question: { id: string; area: Area; text: string; hint?: string; options?: string[] };
  value: Draft;
  onChange: (value: Draft) => void;
}) {
  return (
    <article className={`qcard px px--paper ${value.delegated ? 'is-delegated' : ''}`}>
      <div className="qcard__text">{question.text}</div>
      {question.hint && (
        <div className="soft" style={{ fontSize: 16 }}>
          {question.hint}
        </div>
      )}
      {question.options && (
        <div className="row">
          {question.options.map((option) => (
            <button
              key={option}
              type="button"
              className={`chip px ${value.option === option ? 'is-on' : ''}`}
              disabled={value.delegated}
              aria-pressed={value.option === option}
              onClick={() => onChange({ ...value, option: value.option === option ? '' : option })}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      <span className="px px--sunken">
        <textarea
          className="input"
          rows={5} maxLength={5000}
          aria-label={question.text}
          placeholder={question.options ? 'Add details or write your own answer' : 'Write your answer'}
          value={value.text}
          disabled={value.delegated}
          onChange={(event) => onChange({ ...value, text: event.target.value })}
        />
      </span>
      <div className="row">
        <button className="later" type="button" aria-pressed={!value.delegated && !value.option && !value.text.trim()}
          onClick={() => onChange({ text: '', option: '', delegated: false })}>Decide later</button>
      <label className="row qcard__delegate">
        <input type="checkbox" checked={value.delegated} onChange={(event) => onChange({ ...value, delegated: event.target.checked })} />
        Ask the team to propose an answer
      </label>
      </div>
    </article>
  );
}

function PastRounds({ projectId }: { projectId: string }) {
  const state = useApp((s) => s.state);
  const interview = state ? interviewOf(state, projectId) : null;
  if (!interview) return null;
  const rounds = interview.status === 'active' ? interview.rounds.slice(0, -1) : interview.rounds;
  const questions = new Map(rounds.flatMap((r) => r.questions.map((q) => [q.id, q] as const)));
  return (
    <div className="stack">
      {interview.answers.map((answer) => {
        const question = questions.get(answer.questionId);
        if (!question || question.area === 'audience') return null;
        return (
          <div key={answer.questionId} className="past">
            <span className="past__area" style={{ ['--area' as string]: areaById(question.area).color }}>
              {areaById(question.area).title}
            </span>
            <div>
              <div>{question.text}</div>
              <div className="soft">
                {answer.delegated ? 'Left to the team' : [answer.option, answer.text.trim()].filter(Boolean).join(' — ') || 'Decide later'}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

