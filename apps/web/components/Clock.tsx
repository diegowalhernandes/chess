'use client';

import { formatClock } from '@chess/shared';
import { useEffect, useRef, useState } from 'react';

type Props = {
  label: string;
  baseMs: number;
  running: boolean;
  startedAt: number | null;
  serverNow: number | null;
  active: boolean;
};

export function Clock({ label, baseMs, running, startedAt, serverNow, active }: Props) {
  const [, setTick] = useState(0);
  const receivedAt = useRef(Date.now());
  const seenServerNow = useRef<number | null>(null);

  if (serverNow !== seenServerNow.current) {
    seenServerNow.current = serverNow;
    receivedAt.current = Date.now();
  }

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick((tick) => tick + 1), 100);
    return () => window.clearInterval(id);
  }, [running]);

  const instant = Date.now();
  const corrected = serverNow == null ? instant : serverNow + (instant - receivedAt.current);
  const ms = running && startedAt != null ? Math.max(0, baseMs - (corrected - startedAt)) : baseMs;
  const low = active && ms < 20_000;

  return (
    <div className={`clock${active ? ' on' : ''}${low ? ' low' : ''}`}>
      <span className="who">{label}</span>
      <span className="time">{formatClock(ms)}</span>
    </div>
  );
}
