'use client';

import { useEffect, useRef } from 'react';

export function MoveList({ sans }: { sans: string[] }) {
  const ref = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = ref.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [sans.length]);

  const rows: { n: number; white: string; black?: string }[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    rows.push({ n: i / 2 + 1, white: sans[i] ?? '', black: sans[i + 1] });
  }

  return (
    <ol className="moves" ref={ref} aria-label="Lances">
      {rows.length === 0 && <li className="empty">Nenhum lance ainda.</li>}
      {rows.map((row) => (
        <li key={row.n}>
          <span className="n">{row.n}</span>
          <span>{row.white}</span>
          <span>{row.black ?? ''}</span>
        </li>
      ))}
    </ol>
  );
}
