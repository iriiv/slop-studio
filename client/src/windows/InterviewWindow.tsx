import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { areaById, type Area } from '@shared/areas';
import { engineNames, type Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, interviewOf, refreshAdvice, useApp } from '../lib/store';
import { Button, Empty } from '../ui/kit';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import { GalleryLink } from './References';

interface Draft {
  option: string;
  text: string;
  delegated: boolean;
}

interface RoundResult {
  round: { index: number } | null;
  complete: boolean;
}

const roundTitles = ['Game idea and core loop', 'Mechanics and controls', 'Art, sound and story', 'Scope and platforms'];

type Outcome = 'complete' | 'exhausted' | null;

export function InterviewWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp((s) => s.state)!;
  const navigate = useNavigate();
  const back = useContext(WindowBack) ?? onClose;
  const interview = interviewOf(state, project.id);
  const [page, setPage] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const current = page ?? interview.rounds.length - 1;
  const savedRound = interview.rounds[current];
  const round = useMemo(() => savedRound && {
    ...savedRound,
    questions: savedRound.questions.filter(q => q.area !== 'audience' && q.area !== 'monetization'),
  }, [savedRound]);
  const previous = current < interview.rounds.length - 1;
  const draftKey = 'interview-draft-' + project.id;
  const [draft, setDraft] = useState<Record<string, Draft>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (saved && interview.status === 'active') return saved;
    } catch { /* Load saved server answers instead. */ }
    return {};
  });
  useEffect(() => {
    try {
      if (interview.status === 'active') localStorage.setItem(draftKey, JSON.stringify(draft));
      else localStorage.removeItem(draftKey);
    } catch { /* Server saves remain available. */ }
  }, [draft, draftKey, interview.status]);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const questionsPanel = useRef<HTMLDivElement>(null);
  const roundId = round?.id;
  useEffect(() => {
    if (roundId && interview.status === 'active') {
      questionsPanel.current?.scrollTo({ top: 0 });
      questionsPanel.current?.parentElement?.scrollTo({ top: 0 });
    }
  }, [roundId, interview.status]);

  useEffect(() => {
    if (outcome) questionsPanel.current?.scrollIntoView({ block: 'start' });
  }, [outcome]);

  useEffect(() => {
    if (!round) return;
    setDraft((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const question of round.questions) {
        if (next[question.id]) continue;
        const saved = interview.answers.find((a) => a.questionId === question.id);
        next[question.id] = saved ? { option: saved.option, text: saved.text, delegated: saved.delegated } : { option: '', text: '', delegated: false };
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [round, interview.answers]);

  const base = `${P(project.id)}/interview`;
  const payload = () =>
    (round?.questions ?? []).map((question) => ({ questionId: question.id, ...(draft[question.id] ?? { option: '', text: '', delegated: false }) }));

  const start = async () => {
    setOutcome(null);
    setBusy(true);
    await act(() => api.post(`${base}/start`));
    setBusy(false);
  };

  const saveThen = async (action: () => void) => {
    const answers = payload();
    const edited = answers.some(answer => {
      if (!draft[answer.questionId]) return false;
      const prior = interview.answers.find(a => a.questionId === answer.questionId);
      return answer.option !== (prior?.option ?? '') || answer.text !== (prior?.text ?? '') ||
        answer.delegated !== (prior?.delegated ?? false);
    });
    if (!edited) return action();
    setBusy(true);
    const saved = await act(() => api.post(`${base}/answers`, { answers }));
    setBusy(false);
    if (saved) action();
  };

  const next = async () => {
    if (previous) return saveThen(() => setPage(current + 1 === interview.rounds.length - 1 ? null : current + 1));
    setBusy(true);
    const saved = await act(() => api.post(`${base}/answers`, { answers: payload() }));
    if (saved) {
      const result = await act(() => api.post<RoundResult>(`${base}/next`));
      if (result) setOutcome(result.complete ? 'complete' : result.round ? null : 'exhausted');
    }
    setBusy(false);
  };

  const finish = async () => {
    setBusy(true);
    const saved = await act(() => api.post(`${base}/answers`, { answers: payload() }));
    const done = saved && await act(() => api.post(`${base}/finish`), 'Interview complete');
    setBusy(false);
    if (done) {
      if (project.workspace !== 'plan') void refreshAdvice(project.id);
      navigate(`/p/${project.id}/docs`);
    }
  };

  const answered = interview.answers.filter((a) => !a.questionId.startsWith('audience-') && (a.delegated || a.option || a.text.trim())).length;
  const active = interview.status === 'active' && round;
  const idea = project.globalPrompt || interview.answers.find(a => a.questionId === 'core-0')?.text || 'Describe your game in your own words.';
  const preview = idea.trim().replace(/\s+/g, ' ');
  const longIdea = preview.length > 130;
  const selectRound = (i: number) => {
    if (!busy && i !== current && interview.rounds[i]) void saveThen(() => setPage(i === interview.rounds.length - 1 ? null : i));
  };
  useBeforeShortcut(active ? proceed => { if (!busy) void saveThen(proceed); } : null);
  const answeredThisRound = round?.questions.filter((q) => {
    const answer = draft[q.id];
    return answer && (answer.delegated || answer.option || answer.text.trim());
  }).length;

  return (
    <Window
      title={interview.status === 'done' ? 'Interview complete' : active ? `Interview ${round.index} of 4` : 'Interview'}
      icon="chat"
      onBack={active ? () => { if (!busy) void saveThen(back); } : back}
      onClose={active ? () => { if (!busy) void saveThen(onClose); } : onClose}
      size="wide"
      flush
      footer={
        active ? (
          <>
            <span className="soft iv-progress">
              {answeredThisRound} of {round.questions.length} answered
            </span>
            <div className="iv-actions">
              {project.workspace !== 'plan' && <Button onClick={() => saveThen(() => navigate(`/p/${project.id}/roadmap?chat=1&interview=1`))} disabled={busy}>
                Save &amp; discuss
              </Button>}
              <Button variant={outcome || current === 3 ? 'carpet' : 'default'} onClick={finish} disabled={busy}>
                Finish interview
              </Button>
              {(previous || (!outcome && current < 3)) && (
                <Button variant="carpet" onClick={next} disabled={busy}>
                  Save and continue
                </Button>
              )}
            </div>
          </>
        ) : undefined
      }
    >
      <aside className="iv-side">
        <div className="iv-heading">
          <h2>Game idea</h2>
          <Button size="sm" icon="pencil" disabled={busy} onClick={() => {
            const edit = () => navigate(`/p/${project.id}/reception`);
            if (active) void saveThen(edit); else edit();
          }}>Edit idea</Button>
        </div>
        <small className="soft">{engineNames[project.engine]}</small>
        <p className="soft iv-idea">
          {expanded ? idea : longIdea ? preview.slice(0, 130).replace(/\s+\S*$/, '') + '…' : preview}
          {longIdea && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show less' : 'Read more'}
          </button>}
        </p>
        {active && <>
          <nav aria-label="Interview rounds" className="iv-rounds">
            {roundTitles.map((title, i) => (
              <button key={title} disabled={busy || !interview.rounds[i]} aria-current={current === i ? 'step' : undefined}
                onClick={() => selectRound(i)}>
                {i + 1}. {title}
              </button>
            ))}
          </nav>
          <select className="iv-picker" aria-label="Interview round" value={current} disabled={busy}
            onChange={event => selectRound(Number(event.target.value))}>
            {roundTitles.map((title, i) =>
              <option key={title} value={i} disabled={!interview.rounds[i]}>{i + 1}. {title}</option>
            )}
          </select>
        </>}
        <GalleryLink project={project} />
      </aside>

      <div className="iv-main" ref={questionsPanel}>
        {interview.status === 'idle' && (
          <Empty
            icon="chat"
            title="Plan your game"
            text="Describe the game you want to make. Skip anything you have not decided. Finish to create editable Markdown files locally, without using AI."
            action={
              <Button variant="carpet" icon="play" onClick={start} disabled={busy}>
                Start interview
              </Button>
            }
          />
        )}

        {interview.status === 'done' && (
          <div className="stack">
            <div className="sticky px px--sticky">
              <strong>Interview complete.</strong> You saved {answered} {answered === 1 ? 'answer' : 'answers'} in <code>interview.md</code>.
            </div>
            <div className="row">
              <Button variant="carpet" icon="checklist" onClick={() => navigate(`/p/${project.id}/docs`)}>
                Review game plan
              </Button>
              <Button icon="refresh" onClick={start} disabled={busy}>
                Resume interview
              </Button>
            </div>
            <PastRounds projectId={project.id} />
          </div>
        )}

        {active && (
          <div className="stack">
            <h2>{roundTitles[current]}</h2>
            <p className="soft fine">Every question is optional. Leave it open, pick an answer or let your team decide.</p>
            {outcome === 'complete' && (
              <div className="sticky px px--sticky">
                <strong>All topics covered.</strong> Finish to review your game plan.
              </div>
            )}
            {outcome === 'exhausted' && (
              <div className="sticky px px--sticky">
                This is the last round. You can fill in any gaps in your documents later.
              </div>
            )}
            {round.questions.map((question) => (
              <QuestionCard
                key={question.id}
                question={question}
                value={draft[question.id] ?? { option: '', text: '', delegated: false }}
                onChange={(value) => {
                  setOutcome(null);
                  setDraft((prev) => ({ ...prev, [question.id]: value }));
                }}
              />
            ))}
            {interview.rounds.length > 1 && (
              <details>
                <summary className="soft">Previous rounds ({interview.rounds.length - 1})</summary>
                <PastRounds projectId={project.id} />
              </details>
            )}
          </div>
        )}
      </div>
    </Window>
  );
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
  const area = areaById(question.area);
  return (
    <article className={`qcard px px--paper ${value.delegated ? 'is-delegated' : ''}`}>
      <span className="qcard__area">
        <i style={{ background: area.color }} />
        {area.title}
      </span>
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
          rows={question.options ? 1 : 3} maxLength={5000}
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
        Let the team decide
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
