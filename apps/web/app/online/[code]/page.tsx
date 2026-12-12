'use client';

import { INITIAL_FEN, ROOM_CODE, type Color } from '@chess/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChessBoard } from '@/components/ChessBoard';
import { GameView } from '@/components/GameView';
import { useOnlineGame } from '@/lib/online';

function readCode(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value;
  return value?.[0] ?? '';
}

export default function OnlineGamePage() {
  const params = useParams<{ code: string }>();
  const code = readCode(params.code).toLowerCase();
  const valid = ROOM_CODE.test(code);
  const online = useOnlineGame(valid ? code : null);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLink(window.location.href);
  }, [code]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link || window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  if (!valid) {
    return (
      <main className="home">
        <h1>Código inválido</h1>
        <Link href="/online">Voltar</Link>
      </main>
    );
  }

  const { game, color, phase, connected, error, nonce, join, move, giveUp } = online;
  if (!game || !color || phase !== 'seated') {
    return (
      <div className="play">
        <div className="board-col">
          <div className="board-frame">
            <ChessBoard
              fen={INITIAL_FEN}
              orientation="white"
              turnColor="white"
              lastMove={null}
              check={false}
              canMove={false}
              nonce={0}
              onMove={() => {}}
            />
          </div>
        </div>
        <aside className="side">
          <p className="status">{phase === 'connecting' ? 'Conectando…' : 'Entrar na partida'}</p>
          <p className="code">{code}</p>
          {phase === 'enter' && (
            <button type="button" className="primary" onClick={join} disabled={!connected}>
              Entrar como pretas
            </button>
          )}
          {error && <p className="error">{error}</p>}
          <Link href="/online" className="muted">
            Voltar
          </Link>
        </aside>
      </div>
    );
  }

  const names: Record<Color, string> = {
    white: label('white', color, game.present.white),
    black: label('black', color, game.present.black),
  };

  return (
    <GameView
      game={game}
      serverNow={game.serverNow}
      orientation={color}
      names={names}
      canMove={connected && game.status === 'playing' && game.turn === color}
      nonce={nonce}
      onMove={move}
    >
      <div className="stack">
        {!connected && <p className="muted">Reconectando…</p>}
        {game.status === 'waiting' && (
          <div className="stack">
            <p className="muted">Mande este código para o oponente.</p>
            <p className="code">{code}</p>
            <input readOnly value={link} onFocus={(event) => event.target.select()} aria-label="Link da partida" />
            <button type="button" className="primary" onClick={copyLink}>
              {copied ? 'Copiado' : 'Copiar link'}
            </button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="danger" onClick={giveUp} disabled={game.status !== 'playing'}>
            Desistir
          </button>
          <Link href="/online" className="muted">
            Nova sala
          </Link>
        </div>
      </div>
    </GameView>
  );
}

function label(side: Color, mine: Color, present: boolean): string {
  const name = side === 'white' ? 'Brancas' : 'Pretas';
  const who = side === mine ? 'Você' : 'Oponente';
  return present ? `${who} · ${name}` : `${who} · ${name} · offline`;
}
