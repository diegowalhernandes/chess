import assert from 'node:assert/strict';
import { createGame, expireClock, formatClock, playMove, resign } from '../packages/shared/src/game';

function play(uciList: string[], fen?: string) {
  let game = createGame({
    initialMs: 300_000,
    incrementMs: 0,
    timed: true,
    started: true,
    now: 0,
    fen,
  });
  for (const uci of uciList) {
    const result = playMove(game, uci, 0);
    assert.equal(result.ok, true, `${uci} deveria ser legal em ${game.fen}`);
    game = result.game;
  }
  return game;
}

const scholars = play(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']);
assert.equal(scholars.status, 'mate');
assert.equal(scholars.winner, 'white');
assert.equal(scholars.sans.at(-1), 'Qxf7#');
assert.equal(playMove(scholars, 'e8d8', 0).ok, false);

const illegal = playMove(play(['e2e4']), 'e2e5', 0);
assert.equal(illegal.ok, false);
assert.equal(illegal.game.sans.length, 1);

const castled = play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1']);
assert.equal(castled.sans.at(-1), 'O-O');

const ep = play(['e5d6'], '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
assert.equal(ep.sans[0], 'exd6');
assert.ok(ep.fen.startsWith('4k3/8/3P4/'));

const queen = play(['e7e8q'], '8/4P3/8/8/8/8/8/4K2k w - - 0 1');
assert.equal(queen.sans[0], 'e8=Q');

const fifty = play(['h1f2'], '4k3/8/8/8/8/8/P7/4K2N w - - 99 70');
assert.equal(fifty.status, 'draw');
assert.equal(fifty.detail, 'Regra dos 50 lances');

const repeated = play(['g1f3', 'b8c6', 'f3g1', 'c6b8', 'g1f3', 'b8c6', 'f3g1', 'c6b8']);
assert.equal(repeated.status, 'draw');
assert.equal(repeated.detail, 'Repetição tripla');

const timed = createGame({ initialMs: 1000, incrementMs: 500, timed: true, started: true, now: 0 });
const flagged = playMove(timed, 'e2e4', 1000);
assert.equal(flagged.ok, false);
assert.equal(flagged.game.status, 'timeout');
assert.equal(flagged.game.winner, 'black');
assert.equal(flagged.game.sans.length, 0);

const inTime = playMove(timed, 'e2e4', 400);
assert.equal(inTime.ok, true);
assert.equal(inTime.game.whiteMs, 1100);
assert.equal(inTime.game.blackMs, 1000);

const bare = createGame({
  initialMs: 1000,
  incrementMs: 0,
  timed: true,
  started: true,
  now: 0,
  fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
});
assert.equal(expireClock(bare, 1000).status, 'draw');

const quit = resign(play(['e2e4']), 'white');
assert.equal(quit.status, 'resign');
assert.equal(quit.winner, 'black');

assert.equal(formatClock(5 * 60_000), '5:00');
assert.equal(formatClock(9_900), '9.9');
assert.equal(formatClock(0), '0.0');

console.log('regras ok');
