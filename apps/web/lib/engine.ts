export type Engine = {
  ready: Promise<void>;
  move(fen: string, skill: number, movetime: number): Promise<string | null>;
  destroy(): void;
};

export function startEngine(): Engine {
  const worker = new Worker('/engine/stockfish-19-lite-single.js');
  const buffer: string[] = [];
  let notify: (() => void) | null = null;
  let failed: Error | null = null;

  worker.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data !== 'string') return;
    const line = event.data;
    if (line !== 'uciok' && line !== 'readyok' && !line.startsWith('bestmove ')) return;
    buffer.push(line);
    notify?.();
  };
  worker.onerror = () => {
    failed = new Error('Não foi possível iniciar o computador');
    notify?.();
  };

  function waitFor(match: (line: string) => boolean, timeout: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        notify = null;
        reject(new Error('O computador não respondeu'));
      }, timeout);
      const pump = () => {
        if (failed) {
          window.clearTimeout(timer);
          notify = null;
          reject(failed);
          return;
        }
        const index = buffer.findIndex(match);
        if (index >= 0) {
          const line = buffer.splice(index, 1)[0] ?? '';
          window.clearTimeout(timer);
          notify = null;
          resolve(line);
          return;
        }
        notify = pump;
      };
      pump();
    });
  }

  const send = (command: string) => worker.postMessage(command);
  let queue = Promise.resolve();
  const run = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const ready = run(async () => {
    send('uci');
    await waitFor((line) => line === 'uciok', 20_000);
    send('setoption name Hash value 16');
    send('isready');
    await waitFor((line) => line === 'readyok', 20_000);
  });

  return {
    ready,
    move(fen, skill, movetime) {
      return run(async () => {
        await ready;
        send(`setoption name Skill Level value ${skill}`);
        send('isready');
        await waitFor((line) => line === 'readyok', 10_000);
        send(`position fen ${fen}`);
        send(`go movetime ${movetime}`);
        const line = await waitFor((entry) => entry.startsWith('bestmove '), movetime + 20_000);
        const uci = line.split(/\s+/)[1];
        if (!uci || uci === '(none)') return null;
        return uci;
      });
    },
    destroy() {
      send('quit');
      worker.terminate();
    },
  };
}
