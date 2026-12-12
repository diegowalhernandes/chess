'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isStageOpen, LEARN_KEY, readProgress, STAGES } from '@/lib/learn';

export default function LearnPage() {
  const [progress, setProgress] = useState<Record<string, number>>({});

  useEffect(() => {
    setProgress(readProgress(localStorage.getItem(LEARN_KEY)));
  }, []);

  const done = STAGES.filter((stage) => (progress[stage.id] ?? 0) >= stage.levels.length).length;
  const categories = [...new Set(STAGES.map((stage) => stage.category))];

  return (
    <main className="catalog">
      <h1>Aprender</h1>
      <p className="lede">
        Cada lição é um lance no tabuleiro. {done} de {STAGES.length} concluídas neste navegador.
      </p>
      {categories.map((category) => (
        <section key={category} className="group">
          <h2>{category}</h2>
          <div className="stages">
            {STAGES.filter((stage) => stage.category === category).map((stage) => {
              const open = isStageOpen(progress, stage.id);
              const finished = (progress[stage.id] ?? 0) >= stage.levels.length;
              const score = Math.min(progress[stage.id] ?? 0, stage.levels.length);
              const body = (
                <>
                  <strong>{stage.title}</strong>
                  <small>{finished ? 'Concluída' : open ? `${score} de ${stage.levels.length}` : 'Conclua a lição anterior'}</small>
                </>
              );
              if (!open) {
                return (
                  <div key={stage.id} className="stage-card locked" aria-disabled="true">
                    {body}
                  </div>
                );
              }
              return (
                <Link key={stage.id} href={`/aprender/${stage.id}`} className={`stage-card${finished ? ' done' : ''}`}>
                  {body}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
