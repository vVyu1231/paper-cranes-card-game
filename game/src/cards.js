// Paper Cranes — the card pool, paper colours and deck recipe.
//
// Every card is folded from one of four washi papers. Each paper has a
// suit mark so colour is never the only signal on the table:
//   vermillion ● circle · indigo ◆ diamond · gold ▲ triangle · teal ≈ wave
//
// Keywords used below:
//   guard    — enemy cranes must attack this one before anything behind it
//   swift    — may attack on the turn it is folded (no summoning crease)
//   harmony  — [gust, fold] bonus if a crane of the same paper is in play
//   onPlay   — a small gift when the crane lands (draw / heal / extra paper)
//   spell    — resolves immediately instead of joining the row
(function (global) {
  'use strict';
  var PC = global.PC = global.PC || {};

  PC.COLORS = {
    vermillion: { name: 'Vermillion', suit: 'circle',   ink: '#b83a26', soft: '#f6c9b6', deep: '#7e2413' },
    indigo:     { name: 'Indigo',     suit: 'diamond',  ink: '#2e4470', soft: '#bccbe6', deep: '#1a2a4a' },
    gold:       { name: 'Gold',       suit: 'triangle', ink: '#a97b12', soft: '#eedca6', deep: '#6f4f08' },
    teal:       { name: 'Teal',       suit: 'wave',     ink: '#1f6f6b', soft: '#b2dbd5', deep: '#12423f' }
  };

  // gust = attack strength, fold = health. Costs are paid in Paper.
  // The pool is deliberately small (16 designs) so a player learns the
  // whole flock in one duel: cheap fledglings, two guards per colour
  // family, card draw, a heal, removal, a board sweep and one legend.
  function crane(id, name, color, cost, gust, fold, extra) {
    var def = { id: id, name: name, kind: 'crane', color: color,
                cost: cost, gust: gust, fold: fold };
    for (var k in extra) def[k] = extra[k];
    return def;
  }
  function spell(id, name, color, cost, effect, extra) {
    var def = { id: id, name: name, kind: 'spell', color: color,
                cost: cost, spell: effect };
    for (var k in extra) def[k] = extra[k];
    return def;
  }

  PC.CARDS = [
    crane('fledgling', 'Fledgling Crane', 'vermillion', 1, 2, 1,
      { text: 'Small wings, brave heart.' }),
    crane('swiftwing', 'Swiftwing Crane', 'teal', 2, 3, 2,
      { swift: true, text: 'Swift — attacks the turn it is folded.' }),
    crane('garden', 'Garden Crane', 'gold', 2, 2, 3,
      { harmony: [1, 1], text: 'Harmony: +1 Gust, +1 Fold.' }),
    crane('sentinel', 'Indigo Sentinel', 'indigo', 3, 2, 5,
      { guard: true, text: 'Guard — must be attacked first.' }),
    crane('dancer', 'Vermillion Dancer', 'vermillion', 3, 4, 2,
      { harmony: [2, 0], text: 'Harmony: +2 Gust.' }),
    crane('fisher', 'Teal Fisher', 'teal', 3, 3, 3,
      { onPlay: 'draw1', text: 'On fold: draw a card.' }),
    crane('elder', 'Golden Elder', 'gold', 4, 3, 6,
      { guard: true, onPlay: 'heal2',
        text: 'Guard. On fold: restore 2 Serenity.' }),
    crane('sage', 'Indigo Sage', 'indigo', 4, 3, 4,
      { onPlay: 'paper1', text: 'On fold: +1 Paper this turn.' }),
    crane('guardian', 'Teal Guardian', 'teal', 4, 3, 7,
      { guard: true, text: 'Guard — a broad wing over the flock.' }),
    crane('storm', 'Storm Crane', 'indigo', 5, 5, 4,
      { swift: true, text: 'Swift — rides the first storm gust.' }),
    crane('champion', 'Vermillion Champion', 'vermillion', 5, 6, 4,
      { harmony: [2, 2], text: 'Harmony: +2 Gust, +2 Fold.' }),
    // The legend. Text stays one short line so the card never crowds;
    // the renderer adds the Harmony keyword line itself.
    crane('aurora', 'Aurora, First Crane', 'gold', 7, 8, 8,
      { legendary: true, harmony: [3, 3], text: 'Harmony: +3 / +3.' }),
    spell('gust', 'Gust of Wind', 'teal', 2, 'gust',
      { needsTarget: true, text: 'Deal 3 damage to a crane or folder.' }),
    spell('rain', 'Gentle Rain', 'indigo', 3, 'rain',
      { text: 'Restore 5 Serenity. Draw a card.' }),
    spell('fresh', 'Fresh Sheet', 'gold', 2, 'fresh',
      { text: 'Draw 2 cards.' }),
    spell('paperstorm', 'Paper Storm', 'vermillion', 5, 'paperstorm',
      { text: 'Deal 2 damage to every enemy crane.' })
  ];

  var byId = {};
  PC.CARDS.forEach(function (def) { byId[def.id] = def; });
  PC.cardById = function (id) { return byId[id] || null; };

  // Short keyword list for the card face, derived from the definition so
  // the printed keywords can never drift from the rules.
  PC.keywordsOf = function (def) {
    var words = [];
    if (def.guard) words.push('Guard');
    if (def.swift) words.push('Swift');
    if (def.harmony) words.push('Harmony');
    if (def.legendary) words.push('Legendary');
    return words;
  };

  // 25 cards: pairs of the everyday folds, single copies of the rare ones,
  // so Aurora showing up still feels like an event.
  var RECIPE = {
    fledgling: 2, swiftwing: 2, garden: 2, sentinel: 2, dancer: 2,
    fisher: 2, elder: 1, sage: 2, guardian: 1, storm: 1, champion: 1,
    aurora: 1, gust: 2, rain: 1, fresh: 2, paperstorm: 1
  };

  PC.DECK_SIZE = Object.keys(RECIPE).reduce(function (sum, id) {
    return sum + RECIPE[id];
  }, 0);

  PC.buildDeck = function (rng) {
    var deck = [];
    Object.keys(RECIPE).forEach(function (id) {
      for (var i = 0; i < RECIPE[id]; i++) deck.push(id);
    });
    // Fisher–Yates driven by the seeded rng: ?seed=N replays a shuffle.
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var held = deck[i]; deck[i] = deck[j]; deck[j] = held;
    }
    return deck;
  };

  // mulberry32: tiny deterministic rng, good enough for shuffles and AI
  // tie-breaks, and identical in the browser and in Node tests.
  PC.makeRng = function (seed) {
    var state = (seed >>> 0) || 1;
    return function () {
      state = (state + 0x6D2B79F5) | 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
