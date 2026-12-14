import { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { nextStage, STAGES, stageIndex } from '@shared/stages';
import type { DocInfo, DocLanguage, Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, docsGate, interviewOf, refreshAdvice, useApp } from '../lib/store';
import { fmtDate } from '../lib/format';
import { Button, Field, Progress } from '../ui/kit';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import { GalleryLink } from './References';

export function ReceptionWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp((s) => s.state);
  const navigate = useNavigate();
  const interview = state ? interviewOf(state, project.id) : null;
  const [name, setName] = useState(project.name);
  const [prompt, setPrompt] = useState(project.globalPrompt);
  const [language, setLanguage] = useState<DocLanguage>(project.docLanguage);
  const [gate, setGate] = useState<ReturnType<typeof docsGate> | null>(null);
  const [confirmForce, setConfirmForce] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (project.stage !== 'preproduction') return;
    api
      .get<DocInfo[]>(`${P(project.id)}/docs`)
      .then((docs) => setGate(docsGate(docs)))
      .catch(() => undefined);
  }, [project.id, project.stage, project.updatedAt]);

  const dirty = name.trim() !== project.name || prompt !== project.globalPrompt || language !== project.docLanguage;
  const back = useContext(WindowBack) ?? onClose;
  const leave = (proceed: () => void) => {
    if (!dirty || window.confirm('Discard unsaved changes to your game idea?')) proceed();
  };
  useBeforeShortcut(leave);
  const open = (page: string) => leave(() => navigate('/p/' + project.id + '/' + page));

  const save = () =>
    act(
      () => api.patch(`${P(project.id)}`, { name: name.trim(), globalPrompt: prompt, docLanguage: language }),
      'Changes saved',
    );

  const advance = (force: boolean) => {
    setConfirmForce(false);
    const target = STAGES[stageIndex(project.stage) + 1]?.title;
    void act(
      () => api.post(`${P(project.id)}/stage`, { force }),
      force ? `Moved to ${target} without all approvals` : `Moved to ${target}`,
    ).then(() => refreshAdvice(project.id));
  };

  const stage = STAGES[stageIndex(project.stage)]!;
  const interviewAction = interview?.status === 'active' ? 'Resume interview' : interview?.status === 'done' ? 'View answers' : 'Open interview';

  const openInterview = async () => {
    if (dirty && !(await save())) return;
    navigate(`/p/${project.id}/interview`);
  };

  return (
    <Window
      title="Reception"
      icon="bell"
      onBack={() => leave(back)}
      onClose={() => leave(onClose)}
      size="wide"
      footer={
        <>
          <Button variant="carpet" onClick={save} disabled={!dirty || !name.trim()}>
            Save changes
          </Button>
          {dirty && <span className="soft">Unsaved changes</span>}
          <span className="spacer" />
          <span className="soft reception__date">Created {fmtDate(project.createdAt)}</span>
        </>
      }
    >
      <div className="reception">
        <section className="reception__idea">
          <h2>Game idea</h2>
          <div className="reception__fields">
            <Field label="Game title">
              <span className="px px--sunken">
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
              </span>
            </Field>
            <Field label="Document language">
              <span className="px px--sunken">
                <select className="input" title="Sets the language for agents. Templates and demo drafts stay in English."
                  value={language} onChange={(e) => setLanguage(e.target.value as DocLanguage)}>
                  <option value="en">English</option>
                  <option value="ru">Russian</option>
                </select>
              </span>
            </Field>
          </div>
          <label className="field reception__description">
            <span className="field__label">Game description</span>
            <span className="px px--sunken">
              <textarea className="input" rows={8} value={prompt} maxLength={20000}
                placeholder="What do players do? What makes the game yours?"
                onChange={(e) => setPrompt(e.target.value)} />
            </span>
          </label>
          <GalleryLink project={project} />
        </section>

        <aside className="reception__tools">
          <section className="stack reception__stage">
            <h2>Project stage</h2>
            <p>
              <strong>{stage.title}.</strong> <span className="soft">{stage.hint}</span>
            </p>
            <div className="row">
              <Button variant={project.stage === 'pitch' || project.stage === 'interview' ? 'carpet' : 'default'} icon="chat" onClick={openInterview} disabled={!name.trim()}>
                {dirty ? 'Save and open interview' : interviewAction}
              </Button>
            </div>
            {project.workspace !== 'plan' && project.stage === 'preproduction' && gate && (
              <div className="stack">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span>
                    {gate.approved} of {gate.required} required documents approved
                  </span>
                  <BadgeLike open={gate.open} />
                </div>
                <Progress value={gate.required ? gate.approved / gate.required : 0} label="Approved documents" />
                {gate.open ? (
                  <Button variant="carpet" icon="play" onClick={() => advance(false)}>
                    Start development
                  </Button>
                ) : (
                  <>
                    <span className="soft">Still needed — {gate.missing.join(', ')}</span>
                    <Button onClick={() => open('docs')}>Open Docs</Button>
                    {confirmForce ? (
                      <div className="row">
                        <Button variant="red" onClick={() => advance(true)}>
                          Skip approvals and continue
                        </Button>
                        <Button size="sm" onClick={() => setConfirmForce(false)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button icon="warning" onClick={() => setConfirmForce(true)}>
                        Start without approvals
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
            {project.workspace !== 'plan' && project.stage !== 'pitch' && project.stage !== 'preproduction' && nextStage(project.stage) && (
              <div className="row">
                <Button variant="carpet" icon="play" onClick={() => advance(false)}>
                  {project.stage === 'interview' ? 'Skip to Docs' : `Move to ${STAGES[stageIndex(project.stage) + 1]!.title}`}
                </Button>
              </div>
            )}
            {project.stage === 'release' && <span className="soft">This is the final stage. Publishing is manual.</span>}
          </section>

          <section className="stack reception__manage">
            <h2>Manage studio</h2>
            <div className="reception__links">
              {project.workspace !== 'plan' && <Button icon="checklist" onClick={() => open('roadmap')}>Game roadmap</Button>}
              {project.workspace !== 'plan' && <Button icon="image" onClick={() => open('artwork')}>Store artwork</Button>}
              <Button icon="folder" onClick={() => void act(() => api.post('/api/reveal', { path: project.folder }))}>
                Open project folder
              </Button>
            </div>
            <small className="soft">{project.folder}</small>
            <div className="row">
              {confirmRemove ? (
                <>
                  <small className="soft">Removing this studio clears its team, interview and tasks. Your project files stay on disk.</small>
                  <Button
                    variant="red"
                    onClick={() => {
                      void act(async () => {
                        await api.del(`${P(project.id)}`);
                        navigate('/');
                      }, 'Studio removed');
                    }}
                  >
                    Confirm removal
                  </Button>
                  <Button size="sm" onClick={() => setConfirmRemove(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button icon="trash" size="sm" onClick={() => setConfirmRemove(true)}>
                  Remove studio
                </Button>
              )}
            </div>
          </section>
        </aside>
      </div>
    </Window>
  );
}

function BadgeLike({ open }: { open: boolean }) {
  return <span className={`badge px ${open ? 'px--phosphor badge--ok' : 'px--amber badge--warn'}`}>{open ? 'Approved' : 'Needs approval'}</span>;
}
