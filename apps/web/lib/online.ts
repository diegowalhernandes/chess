'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, Color, PublicGame, ServerMessage } from '@chess/shared';

export const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:3001';

export function storageKey(roomId: string) {
  return `chess.seat.${roomId}`;
}

export function parseCode(input: string): string {
  const trimmed = input.trim().toLowerCase();
  const fromUrl = trimmed.match(/online\/([a-z0-9]{6})/);
  if (fromUrl?.[1]) return fromUrl[1];
  return trimmed.replace(/[^a-z0-9]/g, '').slice(0, 6);
}

export function createRoom(initialMs: number, incrementMs: number): Promise<Extract<ServerMessage, { t: 'seat' }>> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(WS_URL);
    let settled = false;
    let timer = 0;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      socket.close();
      reject(new Error(message));
    };
    const ok = (message: Extract<ServerMessage, { t: 'seat' }>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      socket.close();
      resolve(message);
    };
    timer = window.setTimeout(() => fail('Servidor de partidas indisponível'), 4000);
    socket.onopen = () => {
      const message: ClientMessage = { t: 'create', initialMs, incrementMs };
      socket.send(JSON.stringify(message));
    };
    socket.onerror = () => fail('Servidor de partidas indisponível');
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        if (message.t === 'seat') ok(message);
        else if (message.t === 'error') fail(message.message);
        else fail('Resposta inesperada');
      } catch {
        fail('Resposta inválida');
      }
    };
  });
}

export function useOnlineGame(roomId: string | null) {
  const [game, setGame] = useState<PublicGame | null>(null);
  const [color, setColor] = useState<Color | null>(null);
  const [phase, setPhase] = useState<'connecting' | 'enter' | 'seated'>('connecting');
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const tokenRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const roomRef = useRef(roomId);
  roomRef.current = roomId;

  useEffect(() => {
    if (!roomId) return;
    tokenRef.current = sessionStorage.getItem(storageKey(roomId));
    let stopped = false;
    let retry = 0;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (stopped) return;
      const current = new WebSocket(WS_URL);
      socket = current;
      wsRef.current = current;
      current.onopen = () => {
        if (stopped || current !== wsRef.current) return;
        setConnected(true);
        const token = tokenRef.current;
        if (token) {
          const message: ClientMessage = { t: 'rejoin', roomId, token };
          current.send(JSON.stringify(message));
        } else {
          setPhase((phase) => (phase === 'seated' ? phase : 'enter'));
        }
      };
      current.onmessage = (event) => {
        if (current !== wsRef.current) return;
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        if (message.t === 'error') {
          setError(message.message);
          setNonce((n) => n + 1);
          if (message.message === 'Assento não encontrado' || message.message === 'Sala não encontrada') {
            sessionStorage.removeItem(storageKey(roomId));
            tokenRef.current = null;
            setColor(null);
            setPhase('enter');
          }
          return;
        }
        if (message.t === 'seat') {
          tokenRef.current = message.token;
          sessionStorage.setItem(storageKey(roomId), message.token);
          setColor(message.color);
          setGame(message.game);
          setError(null);
          setPhase('seated');
          return;
        }
        if (message.t === 'game') {
          setGame(message.game);
          setError(null);
        }
      };
      current.onclose = () => {
        if (current !== wsRef.current) return;
        setConnected(false);
        if (!stopped) retry = window.setTimeout(connect, 800);
      };
      current.onerror = () => current.close();
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [roomId]);

  const join = useCallback(() => {
    const socket = wsRef.current;
    const id = roomRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !id) {
      setError('Sem conexão com o servidor');
      return;
    }
    setPhase('connecting');
    const message: ClientMessage = { t: 'join', roomId: id };
    socket.send(JSON.stringify(message));
  }, []);

  const move = useCallback((uci: string) => {
    const socket = wsRef.current;
    const token = tokenRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !token) {
      setNonce((n) => n + 1);
      setError('Sem conexão com o servidor');
      return;
    }
    const message: ClientMessage = { t: 'move', token, uci };
    socket.send(JSON.stringify(message));
  }, []);

  const giveUp = useCallback(() => {
    const socket = wsRef.current;
    const token = tokenRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !token) return;
    const message: ClientMessage = { t: 'resign', token };
    socket.send(JSON.stringify(message));
  }, []);

  return { game, color, phase, connected, error, nonce, join, move, giveUp };
}
