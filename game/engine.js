/* BotArena engine: deterministic sealed-bid delivery-order duels.
   Works in the browser (window.BotArena) and in Node (module.exports).
   No network, no dependencies. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BotArena = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;

  /* ---------- deterministic RNG ---------- */
  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seedInt) {
    var a = seedInt >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(seed, label) {
    return mulberry32(hashString(String(seed) + '|' + label));
  }

  /* ---------- orders ---------- */
  function generateOrders(seed) {
    var rnd = rngFor(seed, 'orders');
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      orders.push({
        index: i,
        size: 1 + Math.floor(rnd() * 5),          // 1..5 capacity units
        ceiling: 8 + Math.floor(rnd() * 21)        // 8..28 points
      });
    }
    return orders;
  }

  /* ---------- built-in bots ----------
     Bot interface: function(state) -> integer bid, or null/0 to pass.
     state = { seed, leg, orderIndex, ordersLeft, size, ceiling,
               costPerUnit, cost, myCapacity, myScore, seat }
     A bot only sees what the brief allows: order size, price ceiling and
     its own remaining capacity (plus public duel bookkeeping). */
  function clampBid(state, bid) {
    if (state.myCapacity < state.size) return null;
    var lo = state.cost + 1;                        // must be above cost
    if (lo > state.ceiling) return null;            // no profitable bid exists
    bid = Math.round(bid);
    if (bid < lo) bid = lo;
    if (bid > state.ceiling) bid = state.ceiling;
    return bid;
  }

  var BOTS = {
    'Sprint': {
      blurb: 'Bids just above cost to win volume.',
      fn: function (s) { return clampBid(s, s.cost + 1 + (s.size >= 4 ? 1 : 0)); }
    },
    'Marge': {
      blurb: 'Bids for margin: keeps most of the headroom, passes thin orders.',
      fn: function (s) {
        var headroom = s.ceiling - s.cost;
        if (headroom < 4) return null;
        return clampBid(s, s.cost + Math.ceil(headroom * 0.65));
      }
    },
    'Taktik': {
      blurb: 'Adapts to remaining capacity and orders left.',
      fn: function (s) { return taktikBid(s, 0.35); }
    },
    'Zufall-fix': {
      blurb: 'Seeded pseudo-random bids; same seed, same bids.',
      fn: function (s) {
        var rnd = rngFor(s.seed, 'zufall|' + s.leg + '|' + s.orderIndex + '|' + s.seat);
        var headroom = s.ceiling - s.cost;
        if (headroom < 1) return null;
        if (rnd() < 0.12) return null;
        return clampBid(s, s.cost + 1 + Math.floor(rnd() * headroom));
      }
    }
  };

  function taktikBid(s, baseShare) {
    var headroom = s.ceiling - s.cost;
    if (headroom < 2) return null;
    // Capacity pressure: if capacity is scarce relative to orders left,
    // demand more margin; if capacity would go to waste, bid keener.
    var capacityPerOrder = s.myCapacity / Math.max(1, s.ordersLeft);
    var share = baseShare;
    if (capacityPerOrder < 0.8) share += 0.30;       // scarce: be picky
    else if (capacityPerOrder < 1.6) share += 0.12;
    else if (capacityPerOrder > 3) share -= 0.15;    // surplus: chase volume
    if (s.ordersLeft <= 3 && s.myCapacity >= s.size) share -= 0.20; // endgame
    if (share < 0.05) share = 0.05;
    if (share > 0.9) share = 0.9;
    return clampBid(s, s.cost + Math.max(1, Math.round(headroom * share)));
  }

  /* A configurable Taktik variant, used by the version-comparison screen. */
  function makeTaktikVariant(name, baseShare) {
    return {
      name: name,
      blurb: 'Taktik variant, base margin share ' + baseShare + '.',
      fn: function (s) { return taktikBid(s, baseShare); }
    };
  }

  function resolveBot(bot) {
    if (typeof bot === 'string') {
      if (!BOTS[bot]) throw new Error('unknown bot: ' + bot);
      return { name: bot, fn: BOTS[bot].fn };
    }
    if (bot && typeof bot.fn === 'function') return bot;
    if (typeof bot === 'function') return { name: bot.name || 'custom', fn: bot };
    throw new Error('bot must be a name, a function, or {name, fn}');
  }

  /* ---------- one leg: 30 orders, fixed seat priority ---------- */
  function playLeg(seed, leg, orders, seat1, seat2) {
    // seat1 wins ties (fixed seat priority). Leg 2 swaps who sits where.
    var players = [
      { bot: seat1, capacity: START_CAPACITY, score: 0 },
      { bot: seat2, capacity: START_CAPACITY, score: 0 }
    ];
    var events = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var cost = COST_PER_UNIT * order.size;
      var bids = players.map(function (p, seat) {
        var state = {
          seed: seed, leg: leg, orderIndex: i,
          ordersLeft: orders.length - i,
          size: order.size, ceiling: order.ceiling,
          costPerUnit: COST_PER_UNIT, cost: cost,
          myCapacity: p.capacity, myScore: p.score, seat: seat
        };
        var raw;
        try { raw = p.bot.fn(state); } catch (e) { raw = null; }
        var valid = Number.isInteger(raw) && raw > cost &&
          raw <= order.ceiling && p.capacity >= order.size;
        return { raw: raw == null ? null : raw, valid: valid };
      });

      var winner = -1, reason;
      var v0 = bids[0].valid, v1 = bids[1].valid;
      if (v0 && v1) {
        if (bids[0].raw < bids[1].raw) { winner = 0; reason = 'lower bid wins'; }
        else if (bids[1].raw < bids[0].raw) { winner = 1; reason = 'lower bid wins'; }
        else { winner = 0; reason = 'equal bids: seat priority decides'; }
      } else if (v0 || v1) {
        winner = v0 ? 0 : 1;
        reason = 'only valid bid';
      } else {
        reason = 'no valid bid: order unfilled';
      }

      var profit = 0;
      if (winner >= 0) {
        profit = bids[winner].raw - cost;
        players[winner].capacity -= order.size;
        players[winner].score += profit;
      }
      events.push({
        leg: leg, index: i, size: order.size, ceiling: order.ceiling, cost: cost,
        bids: [
          { bot: players[0].bot.name, bid: bids[0].raw, valid: v0 },
          { bot: players[1].bot.name, bid: bids[1].raw, valid: v1 }
        ],
        winnerSeat: winner,
        winner: winner >= 0 ? players[winner].bot.name : null,
        profit: profit, reason: reason,
        capacityAfter: [players[0].capacity, players[1].capacity],
        scoreAfter: [players[0].score, players[1].score]
      });
    }
    return {
      leg: leg,
      seats: [seat1.name, seat2.name],
      events: events,
      scores: [players[0].score, players[1].score],
      capacityLeft: [players[0].capacity, players[1].capacity]
    };
  }

  /* ---------- a duel: same orders twice, seats swapped ---------- */
  function playDuel(seed, botA, botB) {
    var a = resolveBot(botA), b = resolveBot(botB);
    var orders = generateOrders(seed);
    var leg1 = playLeg(seed, 1, orders, a, b);   // A in seat 1 (tie priority)
    var leg2 = playLeg(seed, 2, orders, b, a);   // seats swapped
    var totalA = leg1.scores[0] + leg2.scores[1];
    var totalB = leg1.scores[1] + leg2.scores[0];
    var log = {
      app: 'BotArena', version: 1,
      seed: String(seed),
      bots: [a.name, b.name],
      orders: orders,
      legs: [leg1, leg2],
      totals: [totalA, totalB],
      winner: totalA > totalB ? a.name : (totalB > totalA ? b.name : null),
      draw: totalA === totalB
    };
    log.hash = duelHash(log);
    return log;
  }

  function duelHash(log) {
    var slim = {
      seed: log.seed, bots: log.bots, orders: log.orders,
      legs: log.legs.map(function (l) {
        return l.events.map(function (e) {
          return [e.bids[0].bid, e.bids[1].bid, e.winnerSeat, e.profit];
        });
      }),
      totals: log.totals
    };
    var h1 = hashString(JSON.stringify(slim));
    var h2 = hashString(JSON.stringify(slim) + '#2');
    return ('0000000' + h1.toString(16)).slice(-8) +
           ('0000000' + h2.toString(16)).slice(-8);
  }

  /* ---------- leaderboard: round-robin, both seat orders ---------- */
  function leaderboard(botNames, seeds) {
    var names = botNames || Object.keys(BOTS);
    var seedList = seeds || [11, 42, 137, 2026, 777];
    var table = {};
    names.forEach(function (n) {
      table[n] = { bot: n, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 };
    });
    for (var i = 0; i < names.length; i++) {
      for (var j = 0; j < names.length; j++) {
        if (i === j) continue;                    // both seat orders covered
        seedList.forEach(function (seed) {
          var log = playDuel(seed, names[i], names[j]);
          var row = table[names[i]];
          row.played++;
          row.scoreSum += log.totals[0];
          if (log.draw) { row.draws++; row.points += 1; }
          else if (log.winner === names[i]) { row.wins++; row.points += 3; }
          else row.losses++;
        });
      }
    }
    return names.map(function (n) {
      var r = table[n];
      r.avgScore = r.played ? Math.round((r.scoreSum / r.played) * 10) / 10 : 0;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.avgScore - x.avgScore;
    });
  }

  /* ---------- version comparison ---------- */
  function compareVersions(botX, botY, opponents, seeds) {
    var x = resolveBot(botX), y = resolveBot(botY);
    var rows = [], changedOrders = [];
    var totalX = 0, totalY = 0;
    opponents.forEach(function (opp) {
      seeds.forEach(function (seed) {
        var lx = playDuel(seed, x, opp);
        var ly = playDuel(seed, y, opp);
        totalX += lx.totals[0]; totalY += ly.totals[0];
        rows.push({
          opponent: resolveBot(opp).name, seed: String(seed),
          scoreX: lx.totals[0], scoreY: ly.totals[0],
          oppScoreX: lx.totals[1], oppScoreY: ly.totals[1],
          diff: ly.totals[0] - lx.totals[0]
        });
        // Orders whose outcome changed between the two versions.
        for (var leg = 0; leg < 2; leg++) {
          for (var k = 0; k < ORDERS_PER_DUEL; k++) {
            var ex = lx.legs[leg].events[k], ey = ly.legs[leg].events[k];
            // The compared bot sits in seat 0 in leg 1, seat 1 in leg 2.
            var seat = leg === 0 ? 0 : 1;
            var wonX = ex.winnerSeat === seat, wonY = ey.winnerSeat === seat;
            if (wonX !== wonY || (wonX && ex.profit !== ey.profit)) {
              changedOrders.push({
                opponent: resolveBot(opp).name, seed: String(seed),
                leg: leg + 1, order: k + 1, size: ex.size, ceiling: ex.ceiling,
                x: wonX ? 'won +' + ex.profit : 'lost',
                y: wonY ? 'won +' + ey.profit : 'lost'
              });
            }
          }
        }
      });
    });
    return {
      x: x.name, y: y.name, rows: rows,
      totalX: totalX, totalY: totalY, diff: totalY - totalX,
      changedOrders: changedOrders
    };
  }

  return {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL,
    START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT,
    BOTS: BOTS,
    botNames: Object.keys(BOTS),
    generateOrders: generateOrders,
    playDuel: playDuel,
    duelHash: duelHash,
    leaderboard: leaderboard,
    compareVersions: compareVersions,
    makeTaktikVariant: makeTaktikVariant
  };
});
