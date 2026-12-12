'use client';

import { TIME_CONTROLS } from '@chess/shared';

export function TimeControls({
  value,
  onChange,
  allowUntimed = false,
}: {
  value: string;
  onChange: (id: string) => void;
  allowUntimed?: boolean;
}) {
  return (
    <div className="chips" role="group" aria-label="Ritmo de jogo">
      {TIME_CONTROLS.map((control) => (
        <button
          key={control.id}
          type="button"
          className="chip"
          aria-pressed={value === control.id}
          onClick={() => onChange(control.id)}
        >
          {control.label}
        </button>
      ))}
      {allowUntimed && (
        <button type="button" className="chip" aria-pressed={value === 'untimed'} onClick={() => onChange('untimed')}>
          Sem relógio
        </button>
      )}
    </div>
  );
}
