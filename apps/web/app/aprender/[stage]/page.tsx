'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ChessBoard } from '@/components/ChessBoard';
import {
  LEARN_KEY,
  STAGES,
  lessonCheck,
  lessonDests,
  lessonMarks,
  lessonSide,
  playLesson,
  readProgress,
  recordProgress,
  stageById,
  startLevel,
  type Mark,
  type Side,
  type LessonState,
  type Stage,
} from '@/lib/learn';

function starStyle(square: string, orientation: Side): { left: string; top: string } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const x = orientation === 'white' ? file : 7 - file;
  const y = orientation === 'white' ? 7 - rank : rank;
  return { left: `${x * 12.5}%`, top: `${y * 12.5}%` };
}

function Stars({ marks, orientation }: { marks: Mark[]; orientation: Side }) {
  return (
    <div className="goal-marks">
      {marks.map((mark) => (
        <span key={`${mark.brush}-${mark.orig}`} className={`goal-star ${mark.brush}`} style={starStyle(mark.orig, orientation)}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <polygon points="50,4 63,36 98,36 70,58 80,94 50,74 20,94 30,58 2,36 37,36" />
          </svg>
        </span>
      ))}
    </div>
  );
}

export default function StagePage() {
  const params = useParams<{ stage: string }>();
  const stage = stageById(params.stage);
  if (!stage) {
    return (
      <main className="catalog">
        <p>Lição não encontrada.</p>
        <Link href="/aprender">Todas as lições</Link>
      </main>
    );
  }
  return <Lesson key={stage.id} stage={stage} />;
}

function Lesson({ stage }: { stage: Stage }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'intro' | 'play' | 'done' | 'fail'>('intro');
  const [run, setRun] = useState<LessonState>(() => startLevel(stage.levels[0]!));
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [reason, setReason] = useState('');
  const [nonce, setNonce] = useState(0);
  const level = stage.levels[index] ?? stage.levels[0]!;
  const [seen, setSeen] = useState(level);
  if (seen !== level) {
    setSeen(level);
    setRun(startLevel(level));
    setLastMove(null);
    setReason('');
    setNonce((n) => n + 1);
  }
  const marks = useMemo(() => lessonMarks(level, run), [level, run]);
  const dests = useMemo(() => lessonDests(run), [run]);
  const side = lessonSide(level.fen);
  const nextStage = STAGES[STAGES.findIndex((item) => item.id === stage.id) + 1];

  function retry() {
    setRun(startLevel(level));
    setLastMove(null);
    setReason('');
    setPhase('play');
    setNonce((n) => n + 1);
  }

  function onMove(uci: string) {
    const result = playLesson(level, run, uci);
    setRun(result.state);
    const from = uci.slice(0, 2);
    let to = uci.slice(2, 4);
    if (level.objective.kind === 'castle' && (to[0] === 'a' || to[0] === 'h')) to = `${to[0] === 'h' ? 'g' : 'c'}${to[1]}`;
    setLastMove([from, to]);
    setNonce((n) => n + 1);
    if (result.fail) {
      setReason(result.fail);
      setPhase('fail');
      return;
    }
    if (result.done) setPhase('done');
  }

  function advance() {
    const completed = index + 1;
    const stored = recordProgress(readProgress(localStorage.getItem(LEARN_KEY)), stage.id, completed);
    localStorage.setItem(LEARN_KEY, JSON.stringify(stored));
    if (completed < stage.levels.length) {
      setIndex(completed);
      setPhase('play');
      return;
    }
    router.push(nextStage ? `/aprender/${nextStage.id}` : '/aprender');
  }

  const playing = phase === 'play';

  return (
    <div className="play">
      <div className="board-col">
        <p className="seat">{side === 'white' ? 'Você joga de baixo' : 'Você joga de baixo, com as pretas'}</p>
        <div className="board-frame">
          <ChessBoard
            fen={run.fen}
            orientation={side}
            turnColor={playing ? side : lessonSide(run.fen)}
            lastMove={lastMove}
            check={lessonCheck(run.fen)}
            canMove={playing}
            nonce={nonce}
            dests={dests}
            onMove={onMove}
          />
          <Stars marks={marks} orientation={side} />
          {phase === 'done' && (
            <div className="lesson-banner">
              <button type="button" className="primary" onClick={advance}>
                Muito bem
              </button>
            </div>
          )}
          {phase === 'fail' && (
            <div className="lesson-banner">
              <button type="button" className="primary" onClick={retry}>
                Tentar de novo
              </button>
            </div>
          )}
        </div>
      </div>
      <aside className="side">
        <Link href="/aprender" className="muted">
          Todas as lições
        </Link>
        <h1>{stage.title}</h1>
        <div className="dots" aria-label={`Nível ${index + 1} de ${stage.levels.length}`}>
          {stage.levels.map((item, dot) => (
            <span key={dot} className={dot < index ? 'on' : dot === index ? 'now' : ''} />
          ))}
        </div>
        <p className="goal">{level.goal}</p>
        <p className="muted">{stage.intro}</p>
        {phase === 'fail' && <p className="error">{reason}</p>}
        {phase === 'done' && <p className="status">Muito bem.</p>}
        {phase === 'intro' && (
          <button type="button" className="primary" onClick={() => setPhase('play')}>
            Começar
          </button>
        )}
        {phase === 'play' && (
          <button type="button" className="ghost" onClick={retry}>
            Recomeçar nível
          </button>
        )}
        {phase === 'fail' && (
          <button type="button" className="primary" onClick={retry}>
            Tentar de novo
          </button>
        )}
        {phase === 'done' && (
          <button type="button" className="primary" onClick={advance}>
            {index + 1 < stage.levels.length ? 'Próximo' : nextStage ? 'Próxima lição' : 'Concluir'}
          </button>
        )}
      </aside>
    </div>
  );
}
