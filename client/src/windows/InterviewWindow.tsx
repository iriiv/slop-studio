import { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { areaById, type Area } from '@shared/areas';
import type { Project, Interview, InterviewRound, Question } from '@shared/types';
import { P, api } from '../lib/api';
import { act, interviewOf, toast, useApp, useAssistantEnabled } from '../lib/store';
import { Button } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import { ReferencesDrawer } from './References';
import { BRIEF_IDS, briefLabels, clarificationDue, INTERVIEW_ROUNDS, missingEssentials, QUICK_IDS, remainingQuestions, remainingSections } from '@shared/interview';
import { gameIdea } from '@shared/idea';

const visibleQuestions = (iv: Interview) => iv.rounds.flatMap(r => r.questions.filter(q =>
  q.area !== 'audience' && q.area !== 'monetization' && !q.text.includes('share a server')
  && (q.id !== 'mechanics-2' || r.section !== undefined)));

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
  const assistant = useAssistantEnabled(project);
  const connected = assistant && codex?.state === 'ok';
  const canClarify = connected && project.assistant === 'codex' && state.settings.codexProjectContext !== false;
  const [followUps, setFollowUps] = useState(() => recall('followups-' + project.id, true));
  const [checking, setChecking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); pending.current = null; }, []);
  const active = iv.status === 'active';
  const done = iv.status === 'done';
  const base = P(project.id) + '/interview';
  const go = (path: string) => navigate('/p/' + project.id + '/' + path);
  const questions = visibleQuestions(iv);
  const draftKey = 'interview-draft-' + project.id;
  const positionKey = 'interview-position-' + project.id;
  const [cursor, setCursor] = useState<number>(() => recall<number>(positionKey, 0));
  const [draft, setDraft] = useState<Record<string, Draft>>(() => active ? recall(draftKey, {}) : {});
  const [busy, setBusy] = useState(false);
  const [references, setReferences] = useState(false);
  const [topic, setTopic] = useState('');
  const attached = state.references.filter(r => r.projectId === project.id).length;
  const index = Math.max(0, Math.min(cursor, questions.length - 1));
  const q = questions[index];
  const round = iv.rounds.find(r => r.questions.some(item => item.id === q?.id));
  const section = round?.section;
  const starter = iv.rounds[0]?.quick;
  const step = round?.questions.findIndex(item => item.id === q?.id) ?? 0;
  const total = round?.questions.length ?? 0;
  const remaining = remainingQuestions(iv);
  const idea = gameIdea(project, iv);
  const gaps = missingEssentials(iv, idea);
  const detailStart = starter ? iv.rounds[0].questions.length : 0;
  const unanswered = questions.findIndex((item, i) => i >= detailStart && !iv.answers.some(a => a.questionId === item.id));
  const canExtend = remaining > 0 || unanswered >= 0;
  const followUp = q?.id.startsWith('followup-');
  const saved = iv.answers.find(a => a.questionId === q?.id);
  const value = q && (draft[q.id] ?? saved ?? {
    text: q.id === 'core-0' ? idea : '', option: '', delegated: false,
  });
  const updateAnswer = (change: Draft) => {
    if (!q) return;
    const updated = { ...draft, [q.id]: change };
    setDraft(updated);
    remember(draftKey, updated);
  };
  const last = index === questions.length - 1 && (round?.quick || round?.singleTopic || !remaining);
  const move = (i: number) => { setCursor(i); remember(positionKey, i); };
  const start = async (position = 0, selected?: number) => {
    setBusy(true);
    const result = await act(() => api.post(base + '/start', { section: selected }));
    if (result) {
      setDraft({});
      setTopic('');
      remember(draftKey, null);
      if (selected !== undefined) move(questions.length);
      else if (position && position === questions.length && remaining) {
        const reply = await act(() => api.post<{ round: InterviewRound | null }>(base + '/next'));
        move(reply?.round ? position : position - 1);
      } else move(position);
    }
    setBusy(false);
  };
  const save = async () => {
    if (!active || !q || !value) return iv;
    const updated = await act(() => api.post<Interview>(base + '/answers', {
      answers: [{ questionId: q.id, text: value.text, option: value.option, delegated: value.delegated }],
    }));
    if (updated && draft[q.id]) {
      const rest = { ...draft };
      delete rest[q.id];
      remember(draftKey, Object.keys(rest).length ? rest : null);
      setDraft(rest);
    }
    return updated;
  };
  const proceed = async (action: (saved: Interview) => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await save();
      if (saved) await action(saved);
    } finally { setBusy(false); }
  };
  const finish = async () => {
    const result = await act(() => api.post(base + '/finish'));
    if (result) {
      remember(draftKey, null);
      remember(positionKey, null);
      setDraft({});
    }
  };
  const next = async (saved: Interview) => {
    if (index + 1 < visibleQuestions(saved).length) return move(index + 1);
    if (round?.quick || round?.singleTopic) return finish();
    if (canClarify && followUps && clarificationDue(saved)) {
      const controller = new AbortController();
      pending.current = controller;
      setChecking(true);
      try {
        const reply = await api.post<{ question: Question | null }>(base + '/clarify', {}, controller.signal);
        if (reply.question) return move(index + 1);
      } catch {
        if (!pending.current) return;
        if (!controller.signal.aborted) toast('Codex is unavailable. Continuing with the local interview.', 'info');
      } finally {
        pending.current = null;
        setChecking(false);
      }
    }
    if (!remainingQuestions(saved)) return finish();
    const result = await act(() => api.post<{ round: InterviewRound | null }>(base + '/next'));
    if (!result) return;
    if (!result.round) return finish();
    move(index + 1);
  };
  useBeforeShortcut(active ? action => { void proceed(action); } : null);
  return <Window title="Reception" icon="bell" size="chat"
    onBack={() => void proceed(back)} onClose={() => void proceed(onClose)}
    footer={active ? (
      <nav className="question-actions" aria-label="Interview navigation">
        <Button disabled={!index || busy} onClick={() => proceed(() => move(index - 1))}>Previous</Button>
        <span className="spacer" />
        {checking ? <Button variant="ghost" onClick={() => pending.current?.abort()}>Continue without AI</Button>
          : !last && <Button variant="ghost" disabled={busy} onClick={() => proceed(finish)}>Finish early</Button>}
        <Button variant="carpet" disabled={busy} onClick={() => proceed(next)}>
          {checking ? 'Checking…' : busy ? 'Saving…' : last && !(canClarify && followUps && !followUp) ? 'Save plan' : value?.option || value?.text.trim() || value?.delegated ? 'Next' : 'Skip'}
        </Button>
      </nav>
    ) : done ? <>
      <Button size="sm" variant={assistant ? 'default' : 'carpet'} icon="folder" onClick={() => go('export')}>Export ZIP</Button>
      <span className="spacer" />
      {assistant && <Button size="sm" variant="carpet" icon="play" onClick={() => go('build')}>Build with Codex</Button>}
    </> : <Button variant="carpet" icon="chat" disabled={busy} onClick={() => start()}>Start interview</Button>}>
    <section className="assistant-desk">
      {!done && !active && <>
        <h2>Welcome to {project.name}</h2>
        {project.assistant === 'local' ? <>
          <p>Make eight decisions about gameplay and scope. You can also describe your visual style.</p>
          <p>Review your brief, export it or add details about the world, visuals, sound and technology.</p>
        </> : <p>Turn your idea into a game plan in nine sections.</p>}
        <small>Saved on this computer · Skip any question or finish early</small>
        {canClarify && <p>Codex can check your answers at four points and ask one follow-up each time. This uses tokens. You can turn it off during the interview.</p>}
      </>}
      {active && q && <>
        <div className="interview-meter">
          <div className="assistant-step">
            <span>{round?.quick ? 'First playable brief' : section === undefined ? areaById(q.area).title :
              (round?.singleTopic ? '' : (section + 1) + '/' + INTERVIEW_ROUNDS.length + ' ') + INTERVIEW_ROUNDS[section].title}
              {followUp && <small> · Codex follow-up</small>}</span>
            <span>Question {step + 1} of {total}</span>
          </div>
          <div className="question-pixels" role="progressbar" aria-label="Interview position" aria-valuenow={step + 1} aria-valuemax={total}>
            {Array.from({ length: total }, (_, i) => <i key={i} data-step={i < step ? 'past' : i === step ? 'current' : 'future'} />)}
          </div>
          {canClarify && <label className="followup-toggle">
            <input type="checkbox" checked={followUps} disabled={busy} onChange={event => {
              setFollowUps(event.target.checked);
              remember('followups-' + project.id, event.target.checked);
            }} />
            <span role="status">{checking ? 'Codex is checking your answers…' : 'Codex follow-ups · shares answers and uses tokens'}</span>
          </label>}
        </div>
        <fieldset key={q.id} disabled={busy}>
          <QuestionFields question={q} value={value} toolbar={
            <div className="interview-extras" role="group" aria-label="Answer tools">
              <Button variant="ghost" className="attach-ref" disabled={busy} title="Attach references" aria-label={'Attach references, ' + attached + ' attached'} onClick={() => setReferences(true)}>
                <Icon name="paperclip" px={1.5} />
                {attached > 0 && <span>{attached}</span>}
              </Button>
              <span className="spacer" />
              {(value.option || value.text.trim() || value.delegated) && <Button variant="ghost" disabled={busy}
                onClick={() => updateAnswer({ text: '', option: '', delegated: false })}>Clear</Button>}
              {assistant && <Button variant="ghost" disabled={busy} title="Sending a message uses Codex tokens"
                onClick={() => proceed(() => go('roadmap?chat=1&interview=1'))}>Ask assistant</Button>}
            </div>
          } onChange={updateAnswer} />
        </fieldset>
        {references && <ReferencesDrawer project={project} onClose={() => setReferences(false)} />}
      </>}
      {done && <>
        <div className="brief-heading">
          <h2>{gaps.length ? 'Draft saved' : 'Your plan is ready'}</h2>
          <small>{QUICK_IDS.length - gaps.length} / {QUICK_IDS.length} essentials</small>
        </div>
        <section className="brief-sheet" aria-label="First playable brief">
          <h3>{project.name}</h3>
          <dl>{BRIEF_IDS.map(id => {
            const a = iv.answers.find(item => item.questionId === id);
            const text = id === 'core-0' ? idea : [a?.option, a?.text.trim()].filter(Boolean).join(' — ');
            const target = questions.findIndex(question => question.id === id);
            if (id === 'art-0' && (!text || a?.delegated)) return null;
            return <div key={id}><dt>{briefLabels[id]}</dt><dd>{!gaps.includes(id) ? text : target < 0 ?
              'Undecided' : <button disabled={busy} onClick={() => start(target)} aria-label={'Decide ' + briefLabels[id]}>Decide ↗</button>}</dd></div>;
          })}</dl>
        </section>
        {gaps.length > 0 && <p>You can export a draft now. Open decisions will stay in the plan.</p>}
        {canExtend && <div className="brief-more">
          {starter && remaining > 0 ? <select className="input" aria-label="Optional topic" value={topic}
            disabled={busy} onChange={event => setTopic(event.target.value)}>
            <option value="">All remaining topics</option>
            {remainingSections(iv).map(({ section }) =>
              <option key={section} value={section}>{INTERVIEW_ROUNDS[section].title}</option>)}
          </select> : <small>Continue with optional questions.</small>}
          <Button size="sm" variant="teal" disabled={busy}
            onClick={() => start(unanswered < 0 ? questions.length : unanswered, topic ? Number(topic) : undefined)}>
            {starter && (topic || iv.rounds.length === 1) ? 'Add details' : 'Continue interview'}
          </Button>
        </div>}
        <div className="row">
          <Button size="sm" disabled={busy} onClick={() => start()}>Edit answers</Button>
          <Button size="sm" onClick={() => go('files')}>View files</Button>
          {assistant && <Button size="sm" onClick={() => go('roadmap?chat=1&interview=1')}>Ask assistant</Button>}
        </div>
        <details><summary>Review answers</summary><PastRounds projectId={project.id} /></details>
        {assistant && <>
          <h3>Ready to build?</h3>
          <p>{connected ? 'Codex is connected.' : 'Connect Codex in Build setup to start development.'} Choose your engine and review the tasks. {project.engine === 'godot' ? 'Godot files can be created with the editor closed.' : project.engine === 'roblox' ? 'Open your place in Studio for development and QA.' : ''}</p>
        </>}
        <Button size="sm" onClick={onClose}>Meet your team</Button>
      </>}
    </section>
  </Window>;
}

function QuestionFields({
  question,
  toolbar,
  value,
  onChange,
}: {
  toolbar: React.ReactNode;
  question: { id: string; area: Area; text: string; hint?: string; options?: string[] };
  value: Draft;
  onChange: (value: Draft) => void;
}) {
  return (
    <>
      <div className="question-prompt">
        <h2>{question.text}</h2>
        {question.hint && <p id="question-hint">{question.hint}</p>}
      </div>
      <div className="answer-box">
        {toolbar}
        <textarea
          className="input"
          rows={3} maxLength={question.id === 'core-0' ? 20000 : 5000}
          aria-label={question.text}
          aria-describedby={question.hint ? "question-hint" : undefined}
          placeholder={question.id === 'art-0' ? 'Describe your visual style (optional)…' : 'Write your answer…'}
          value={value.text}
          onChange={(event) => onChange({ ...value, delegated: false, text: event.target.value })}
        />
      </div>
      {question.options && (
        <div className="answer-options" role="group" aria-label="Suggested answers">
          {question.options.map((option) => (
            <button
              key={option}
              type="button"
              className="answer-choice"
              aria-pressed={value.option === option}
              onClick={() => onChange({ ...value, delegated: false, option: value.option === option ? '' : option })}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </>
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

