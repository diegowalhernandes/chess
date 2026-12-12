'use client';

import { createGame, expireClock, playMove, resign, TIME_CONTROLS, type Color, type GameState } from '@chess/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GameView } from '@/components/GameView';
import { TimeControls } from '@/components/TimeControls';
import { startEngine, type Engine } from '@/lib/engine';

const LEVELS = [
  { id: 'facil', label: 'Fácil', skill: 0, movetime: 200 },
  { id: 'medio', label: 'Médio', skill: 5, movetime: 400 },
  { id: 'dificil', label: 'Difícil', skill: 12, movetime: 800 },
  { id: 'mestre', label: 'Mestre', skill: 20, movetime: 1200 },
] as const;

function make(id: string, now = Date.now()): GameState {
  if (id === 'untimed') {
    return createGame({ initialMs: 0, incrementMs: 0, timed: false, started: true, now });
  }
  const preset = TIME_CONTROLS.find((control) => control.id === id) ?? TIME_CONTROLS[2];
  return createGame({
    initialMs: preset.initialMs,
    incrementMs: preset.incrementMs,
    timed: true,
    started: true,
    now,
  });
}

function sideName(color: Color, player: Color): string {
  const piece = color === 'white' ? 'Brancas' : 'Pretas';
  return color === player ? `Você · ${piece}` : `Computador · ${piece}`;
}

export default function ComputerPage() {
  const [game, setGame] = useState<GameState | null>(null);
  const [nonce, setNonce] = useState(0);
  const [player, setPlayer] = useState<Color>('white');
  const [levelId, setLevelId] = useState<(typeof LEVELS)[number]['id']>('medio');
  const [choice, setChoice] = useState('untimed');
  const [ready, setReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    setGame(make('untimed'));
    const id = window.setInterval(() => {
      setGame((current) => (current ? expireClock(current, Date.now()) : current));
    }, 200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const engine = startEngine();
    engineRef.current = engine;
    let live = true;
    engine.ready
      .then(() => {
        if (live) setReady(true);
      })
      .catch((error: unknown) => {
        if (!live) return;
        setEngineError(error instanceof Error ? error.message : 'Falha ao carregar o computador');
      });
    return () => {
      live = false;
      engine.destroy();
      engineRef.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !game || game.status !== 'playing' || game.turn === player) return;
    const engine = engineRef.current;
    const level = LEVELS.find((item) => item.id === levelId);
    if (!engine || !level) return;
    const fen = game.fen;
    let cancelled = false;
    engine
      .move(fen, level.skill, level.movetime)
      .then((uci) => {
        if (cancelled || !uci) return;
        setNonce((n) => n + 1);
        setGame((current) => {
          if (!current || current.fen !== fen || current.status !== 'playing' || current.turn === player) return current;
          const result = playMove(current, uci, Date.now());
          return result.ok ? result.game : current;
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setEngineError(error instanceof Error ? error.message : 'O computador não respondeu');
      });
    return () => {
      cancelled = true;
    };
  }, [ready, game, player, levelId]);

  const onMove = useCallback((uci: string) => {
    setNonce((n) => n + 1);
    setGame((current) => {
      if (!current || current.status !== 'playing' || current.turn !== playerRef.current) return current;
      return playMove(current, uci, Date.now()).game;
    });
  }, []);

  function start(nextPlayer = player, time = choice) {
    setPlayer(nextPlayer);
    setChoice(time);
    setEngineError(null);
    setNonce((n) => n + 1);
    setGame(make(time));
  }

  function giveUp() {
    setGame((current) => {
      if (!current || current.status !== 'playing') return current;
      return resign(current, player);
    });
  }

  if (!game) return <p className="boot">Preparando o tabuleiro…</p>;

  const thinking = ready && game.status === 'playing' && game.turn !== player;
  const names = {
    white: sideName('white', player),
    black: sideName('black', player),
  };

  return (
    <GameView
      game={game}
      serverNow={null}
      orientation={player}
      names={names}
      canMove={game.status === 'playing' && game.turn === player}
      nonce={nonce}
      onMove={onMove}
    >
      <p className="muted">
        {!ready && !engineError && 'Carregando o computador…'}
        {thinking && 'Computador pensando…'}
        {ready && !thinking && 'Sua cor fica embaixo.'}
      </p>
      {engineError && <p className="error">{engineError}</p>}
      <div className="stack">
        <div>
          <p className="muted">Nível</p>
          <div className="chips" role="group" aria-label="Nível do computador">
            {LEVELS.map((level) => (
              <button
                key={level.id}
                type="button"
                className="chip"
                aria-pressed={level.id === levelId}
                onClick={() => setLevelId(level.id)}
              >
                {level.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="muted">Sua cor</p>
          <div className="chips" role="group" aria-label="Sua cor">
            <button type="button" className="chip" aria-pressed={player === 'white'} onClick={() => start('white')}>
              Brancas
            </button>
            <button type="button" className="chip" aria-pressed={player === 'black'} onClick={() => start('black')}>
              Pretas
            </button>
          </div>
        </div>
        <button type="button" className="danger" onClick={giveUp} disabled={game.status !== 'playing'}>
          Desistir
        </button>
        <div>
          <p className="muted">Nova partida</p>
          <TimeControls value={choice} onChange={(id) => start(player, id)} allowUntimed />
        </div>
      </div>
    </GameView>
  );
}
