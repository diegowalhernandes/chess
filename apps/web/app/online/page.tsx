'use client';

import { ROOM_CODE, TIME_CONTROLS } from '@chess/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TimeControls } from '@/components/TimeControls';
import { createRoom, parseCode, storageKey } from '@/lib/online';

export default function OnlineLobbyPage() {
  const router = useRouter();
  const [choice, setChoice] = useState('5+0');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    const preset = TIME_CONTROLS.find((control) => control.id === choice);
    if (!preset) return;
    setBusy(true);
    setError(null);
    try {
      const seat = await createRoom(preset.initialMs, preset.incrementMs);
      sessionStorage.setItem(storageKey(seat.roomId), seat.token);
      router.push(`/online/${seat.roomId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a partida');
      setBusy(false);
    }
  }

  function enter(event: React.FormEvent) {
    event.preventDefault();
    const next = parseCode(code);
    if (!ROOM_CODE.test(next)) {
      setError('Código inválido');
      return;
    }
    router.push(`/online/${next}`);
  }

  return (
    <main className="home">
      <h1>Online</h1>
      <p className="lede">Quem cria joga de brancas. O outro abre o link e entra de pretas.</p>
      <div className="stack">
        <TimeControls value={choice} onChange={setChoice} />
        <button type="button" className="primary" onClick={create} disabled={busy}>
          {busy ? 'Criando…' : 'Criar partida'}
        </button>
        <form className="field" onSubmit={enter}>
          <span>Já tem um código?</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="abc234 ou o link da sala"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="submit" className="ghost">
            Entrar
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}
