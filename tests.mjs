// BotArena engine tests: node tests.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert';
const BA = createRequire(import.meta.url)('./game/engine.js');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

check('30 orders, size 1..5, ceiling 8..28', () => {
  const orders = BA.generateOrders('2026');
  assert.equal(orders.length, 30);
  for (const o of orders) {
    assert.ok(o.size >= 1 && o.size <= 5);
    assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
  }
});

check('determinism: same seed + bots => identical log and hash', () => {
  const a = BA.playDuel('2026', 'Taktik', 'Sprint');
  const b = BA.playDuel('2026', 'Taktik', 'Sprint');
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{16}$/);
  const c = BA.playDuel('2027', 'Taktik', 'Sprint');
  assert.notEqual(a.hash, c.hash);
});

check('duel structure: two legs, seats swapped, totals add up', () => {
  const log = BA.playDuel(42, 'Marge', 'Zufall-fix');
  assert.equal(log.legs.length, 2);
  assert.deepEqual(log.legs[0].seats, ['Marge', 'Zufall-fix']);
  assert.deepEqual(log.legs[1].seats, ['Zufall-fix', 'Marge']);
  assert.deepEqual(log.orders, BA.generateOrders(42));
  assert.equal(log.totals[0], log.legs[0].scores[0] + log.legs[1].scores[1]);
  assert.equal(log.totals[1], log.legs[0].scores[1] + log.legs[1].scores[0]);
  for (const leg of log.legs) assert.equal(leg.events.length, 30);
});

check('rules: valid bids only, capacity never negative, profit = bid - cost', () => {
  for (const seed of [1, 7, 99, 2026, 'abc']) {
    for (const a of BA.botNames) for (const b of BA.botNames) {
      const log = BA.playDuel(seed, a, b);
      for (const leg of log.legs) {
        let cap = [24, 24];
        for (const e of leg.events) {
          assert.equal(e.cost, 3 * e.size);
          e.bids.forEach((bid, seat) => {
            if (bid.valid) {
              assert.ok(Number.isInteger(bid.bid));
              assert.ok(bid.bid > e.cost && bid.bid <= e.ceiling);
              assert.ok(cap[seat] >= e.size);
            }
          });
          if (e.winnerSeat >= 0) {
            assert.equal(e.profit, e.bids[e.winnerSeat].bid - e.cost);
            cap[e.winnerSeat] -= e.size;
            const other = 1 - e.winnerSeat;
            if (e.bids[other].valid) {
              assert.ok(e.bids[e.winnerSeat].bid <= e.bids[other].bid);
              if (e.bids[e.winnerSeat].bid === e.bids[other].bid) {
                assert.equal(e.winnerSeat, 0, 'tie goes to seat priority');
              }
            }
          } else {
            assert.ok(!e.bids[0].valid && !e.bids[1].valid);
            assert.equal(e.profit, 0);
          }
          assert.deepEqual(e.capacityAfter, cap);
          assert.ok(cap[0] >= 0 && cap[1] >= 0);
        }
      }
    }
  }
});

check('invalid bids are rejected (below cost, above ceiling, no capacity)', () => {
  const cheater = { name: 'Cheater', fn: () => 1 };            // below cost
  const greedy = { name: 'Greedy', fn: (s) => s.ceiling + 5 }; // above ceiling
  const log = BA.playDuel('x', cheater, greedy);
  assert.deepEqual(log.totals, [0, 0]);
  assert.equal(log.draw, true);
});

check('leaderboard: round-robin both seat orders, points 3/1/0', () => {
  const rows = BA.leaderboard(null, [11, 42]);
  assert.equal(rows.length, 4);
  for (const r of rows) {
    assert.equal(r.played, 3 * 2);            // 3 opponents x 2 seeds (as seat-1 entrant)
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.points, r.wins * 3 + r.draws);
    assert.ok(r.avgScore >= 0);
  }
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].points >= rows[i].points);
});

check('version comparison: same opponents/seeds, changed orders listed', () => {
  const x = BA.makeTaktikVariant('X', 0.15);
  const y = BA.makeTaktikVariant('Y', 0.75);
  const res = BA.compareVersions(x, y, ['Sprint', 'Marge', 'Zufall-fix'], [11, 42, 137]);
  assert.equal(res.rows.length, 9);
  assert.equal(res.diff, res.totalY - res.totalX);
  assert.ok(Array.isArray(res.changedOrders));
  const same = BA.compareVersions(x, BA.makeTaktikVariant('X2', 0.15),
    ['Sprint'], [11]);
  assert.equal(same.diff, 0);
  assert.equal(same.changedOrders.length, 0);
});

check('export/import round-trip: JSON log hash re-verifies', () => {
  const log = BA.playDuel('2026', 'Taktik', 'Marge');
  const back = JSON.parse(JSON.stringify(log));
  assert.equal(BA.duelHash(back), log.hash);
});

console.log(`\n${passed} checks passed`);
const demo = BA.playDuel('2026', 'Taktik', 'Sprint');
console.log('demo duel seed=2026 Taktik vs Sprint totals', demo.totals,
  'winner', demo.winner, 'hash', demo.hash);
console.log('leaderboard (default seeds):');
for (const r of BA.leaderboard()) {
  console.log(`  ${r.bot}: ${r.points} pts, W${r.wins} D${r.draws} L${r.losses}, avg ${r.avgScore}`);
}
