// Paper Cranes — Fold & Fly.
//
// Two layers in one file:
//   1. The rules core — pure state transitions with no DOM access, so
//      test.js can play whole duels in Node and ai.js can plan with the
//      exact same functions the player uses.
//   2. The browser table — renders that state as washi-paper cards and
//      turns clicks and keys back into rules calls.
//
// You face Master Sora across a folding table. Each turn your Paper
// refills and grows; fold cranes from four colours, match a colour for
// Flock Harmony, hide behind Guard wings, and bring his Serenity to 0
// before your own flock settles to the floor.
(function (global) {
  'use strict';
  var PC = global.PC = global.PC || {};

  var START_LIFE = 20;   // Serenity each folder begins with
  var START_HAND = 5;    // sheets dealt before the first turn
  var MAX_ROW = 4;       // cranes that fit on one side of the table
  var MAX_HAND = 8;      // beyond this, drawn sheets drift away
  var MAX_PAPER = 8;     // Paper stops growing here (turn 6 onwards)
  var LOG_KEEP = 60;     // duel-log lines retained for the side panel

  function newPlayer(name) {
    return {
      name: name, life: START_LIFE, energy: 0, maxEnergy: 2,
      hand: [], deck: [], row: [], fatigue: 0, turnsTaken: 0
    };
  }

  // "You fold" vs "Master Sora folds" — one helper for every log line.
  function verb(side, base) { return side === 'you' ? base : base + 's'; }

  PC.newGame = function (seed) {
    var rng = PC.makeRng(seed || 1);
    var state = {
      seed: seed || 1, rng: rng, turn: 1, active: 'you', phase: 'play',
      winner: null, nextUid: 1, log: [],
      you: newPlayer('You'), foe: newPlayer('Master Sora'),
      stats: { played: 0, attacks: 0, damage: 0, harmony: 0, cranesLost: 0 }
    };
    state.you.deck = PC.buildDeck(rng);
    state.foe.deck = PC.buildDeck(rng);
    for (var i = 0; i < START_HAND; i++) { drawQuiet(state, 'you'); drawQuiet(state, 'foe'); }
    PC.log(state, 'The folding duel begins. You fold first.');
    PC.startTurn(state, 'you');
    return state;
  };

  PC.other = function (side) { return side === 'you' ? 'foe' : 'you'; };

  PC.log = function (state, line) {
    state.log.push(line);
    if (state.log.length > LOG_KEEP) state.log.splice(0, state.log.length - LOG_KEEP);
  };

  // Every crane currently on the table, both rows — for spells and AI scans.
  PC.allCranes = function (state) {
    return state.you.row.map(function (c) { return { side: 'you', crane: c }; })
      .concat(state.foe.row.map(function (c) { return { side: 'foe', crane: c }; }));
  };

  function drawQuiet(state, side) {
    var p = state[side];
    if (p.deck.length) p.hand.push(p.deck.pop());
  }

  // Draw one sheet. Two ways a draw can hurt instead of help:
  //   fatigue — the deck is empty, so each missing sheet costs one more
  //             Serenity than the last (1, then 2, then 3…);
  //   overflow — a full hand (8) lets the drawn sheet drift away.
  // Returns the drawn card id, or null when nothing reached the hand.
  PC.drawCard = function (state, side) {
    var p = state[side];
    if (!p.deck.length) {
      p.fatigue += 1;
      p.life -= p.fatigue;
      PC.log(state, p.name + ' ' + verb(side, 'reach') +
        ' for paper and ' + verb(side, 'find') + ' none — fatigue ' +
        p.fatigue + '.');
      PC.checkWin(state);
      return null;
    }
    var id = p.deck.pop();
    if (p.hand.length >= MAX_HAND) {
      PC.log(state, p.name + "'s hands are full; " +
        PC.cardById(id).name + ' drifts away unfolded.');
      return null;
    }
    p.hand.push(id);
    return id;
  };

  // A turn begins: Paper grows by one (3 on the first turn, capped at 8)
  // and refills, every crane shakes off its crease, and the folder draws.
  // The player folds first, so they skip the very first draw; Master Sora
  // draws on his first turn to make up for going second.
  PC.startTurn = function (state, side) {
    var p = state[side];
    state.active = side;
    p.turnsTaken += 1;
    p.maxEnergy = Math.min(MAX_PAPER, p.maxEnergy + 1);
    p.energy = p.maxEnergy;
    p.row.forEach(function (c) { c.ready = true; c.justPlayed = false; });
    var openingDrawSkipped = side === 'you' && p.turnsTaken === 1;
    if (!openingDrawSkipped) PC.drawCard(state, side);
  };

  PC.endTurn = function (state) {
    if (state.phase !== 'play') return;
    var next = PC.other(state.active);
    if (next === 'you') state.turn += 1;
    PC.log(state, next === 'you'
      ? '— Your turn ' + state.turn + ' · Paper ' +
        Math.min(MAX_PAPER, state.you.maxEnergy + 1) + ' —'
      : "— Master Sora's turn —");
    PC.startTurn(state, next);
  };

  PC.checkWin = function (state) {
    if (state.phase === 'over') return true;
    if (state.foe.life <= 0 && state.you.life <= 0) { state.phase = 'over'; state.winner = 'draw'; }
    else if (state.foe.life <= 0) { state.phase = 'over'; state.winner = 'you'; }
    else if (state.you.life <= 0) { state.phase = 'over'; state.winner = 'foe'; }
    if (state.phase === 'over') {
      PC.log(state, state.winner === 'you' ? 'Master Sora bows. Your flock fills the sky!'
        : state.winner === 'foe' ? 'Your last crane settles to the floor.'
        : 'Both flocks scatter on the same gust.');
      return true;
    }
    return false;
  };

  // Fold a card definition into a living crane. Harmony is decided once,
  // at fold time, and baked into Gust/Fold — later colour changes on the
  // table never shrink a crane that already sang.
  function makeCrane(state, def, harmonyOn) {
    var bonus = harmonyOn && def.harmony ? def.harmony : [0, 0];
    var fold = def.fold + bonus[1];
    return {
      uid: state.nextUid++, id: def.id, name: def.name, color: def.color,
      gust: def.gust + bonus[0], fold: fold, maxFold: fold,
      guard: !!def.guard, swift: !!def.swift, legendary: !!def.legendary,
      harmony: bonus[0] + bonus[1] > 0,
      ready: !!def.swift, justPlayed: !def.swift
    };
  }

  // Harmony needs a same-paper crane already in your row when you fold.
  PC.harmonyApplies = function (state, side, def) {
    if (!def.harmony) return false;
    return state[side].row.some(function (c) { return c.color === def.color; });
  };

  // Why a hand card cannot be played right now, in words the UI can show
  // verbatim — the AI reads the same verdict, so rules never diverge.
  PC.canPlay = function (state, side, handIndex) {
    var p = state[side];
    var def = PC.cardById(p.hand[handIndex]);
    if (!def) return { ok: false, why: 'That sheet is gone.' };
    if (state.phase !== 'play') return { ok: false, why: 'The duel is over.' };
    if (state.active !== side) return { ok: false, why: 'Wait for your turn.' };
    if (def.cost > p.energy) {
      return { ok: false, why: def.name + ' needs ' + def.cost +
        ' Paper — you have ' + p.energy + '.' };
    }
    if (def.kind === 'crane' && p.row.length >= MAX_ROW) {
      return { ok: false, why: 'Your row already holds ' + MAX_ROW +
        ' cranes — no room to fold another.' };
    }
    return { ok: true, def: def };
  };

  function damageCrane(state, side, crane, amount, events) {
    crane.fold -= amount;
    events.push({ type: 'damage', side: side, uid: crane.uid, amount: amount });
    if (crane.fold <= 0) {
      var row = state[side].row;
      row.splice(row.indexOf(crane), 1);
      if (side === 'you') state.stats.cranesLost += 1;
      PC.log(state, crane.name + ' unfolds and drifts down.');
      events.push({ type: 'death', side: side, uid: crane.uid });
    }
  }

  function damageFace(state, side, amount, events) {
    state[side].life -= amount;
    events.push({ type: 'damage', side: side, uid: 'face', amount: amount });
    PC.checkWin(state);
  }

  // Play a card from hand. target (Gust of Wind only):
  //   { side: 'you'|'foe', uid: number|'face' }
  PC.playCard = function (state, side, handIndex, target) {
    var check = PC.canPlay(state, side, handIndex);
    if (!check.ok) return { ok: false, why: check.why, events: [] };
    var def = check.def, p = state[side], foeSide = PC.other(side);
    var events = [];
    if (def.needsTarget && !target) return { ok: false, why: 'Choose a target.', events: [] };
    p.hand.splice(handIndex, 1);
    p.energy -= def.cost;
    if (side === 'you') state.stats.played += 1;

    if (def.kind === 'crane') {
      var harmonyOn = PC.harmonyApplies(state, side, def);
      var crane = makeCrane(state, def, harmonyOn);
      p.row.push(crane);
      PC.log(state, p.name + ' ' + verb(side, 'fold') + ' ' + def.name +
        ' (' + crane.gust + '/' + crane.fold + ')' +
        (crane.harmony ? ' — Flock Harmony!' : '') + '.');
      if (crane.harmony && side === 'you') state.stats.harmony += 1;
      events.push({ type: 'played', side: side, uid: crane.uid });
      // On-fold gifts resolve after the crane is safely on the table.
      if (def.onPlay === 'draw1') {
        PC.drawCard(state, side);
        PC.log(state, p.name + ' ' + verb(side, 'draw') + ' a fresh sheet.');
      } else if (def.onPlay === 'heal2') {
        var healed = Math.min(2, START_LIFE - p.life);
        p.life += healed;
        if (healed > 0) events.push({ type: 'heal', side: side, uid: 'face', amount: healed });
      } else if (def.onPlay === 'paper1') {
        p.energy += 1;
        PC.log(state, p.name + ' ' + verb(side, 'gain') + ' +1 Paper this turn.');
      }
    } else {
      PC.log(state, p.name + ' ' + verb(side, 'cast') + ' ' + def.name + '.');
      if (def.spell === 'gust') {
        if (target.uid === 'face') { damageFace(state, target.side, 3, events); PC.log(state, 'The gust buffets ' + state[target.side].name + ' for 3.'); }
        else {
          var tc = state[target.side].row.filter(function (c) { return c.uid === target.uid; })[0];
          if (tc) { PC.log(state, 'The gust tears at ' + tc.name + ' for 3.'); damageCrane(state, target.side, tc, 3, events); }
        }
      } else if (def.spell === 'rain') {
        var mended = Math.min(5, START_LIFE - p.life);
        p.life += mended;
        if (mended > 0) events.push({ type: 'heal', side: side, uid: 'face', amount: mended });
        PC.log(state, 'Gentle rain mends ' + p.name + ' for ' + mended + '.');
        PC.drawCard(state, side);
      } else if (def.spell === 'fresh') {
        PC.drawCard(state, side);
        PC.drawCard(state, side);
      } else if (def.spell === 'paperstorm') {
        // Snapshot the row first: damageCrane splices as cranes unfold.
        var swept = state[foeSide].row.slice();
        PC.log(state, 'A paper storm tears through ' + swept.length +
          (swept.length === 1 ? ' crane.' : ' cranes.'));
        swept.forEach(function (c) { damageCrane(state, foeSide, c, 2, events); });
      }
    }
    PC.checkWin(state);
    return { ok: true, events: events, def: def };
  };

  // Legal attack targets for a side. A Guard crane is a wing held over
  // the whole flock: while one stands, nothing behind it — and not the
  // folder — may be attacked. Returns crane uids, plus 'face' when open.
  PC.legalTargets = function (state, side) {
    var foe = state[PC.other(side)];
    var guards = foe.row.filter(function (c) { return c.guard; });
    var open = guards.length ? guards : foe.row;
    var targets = open.map(function (c) { return c.uid; });
    if (!guards.length) targets.push('face');
    return targets;
  };

  // Total Gust a side could throw at the folder this turn — the AI uses
  // it to spot lethal, the UI could use it for a warning glow.
  PC.readyGust = function (state, side) {
    return state[side].row.reduce(function (sum, c) {
      return sum + (c.ready ? c.gust : 0);
    }, 0);
  };

  // Attack with a ready crane. targetUid is an enemy crane uid or 'face'.
  PC.attack = function (state, side, uid, targetUid) {
    var p = state[side], foeSide = PC.other(side), foe = state[foeSide];
    var attacker = p.row.filter(function (c) { return c.uid === uid; })[0];
    if (state.phase !== 'play' || state.active !== side) return { ok: false, why: 'Not your turn.', events: [] };
    if (!attacker) return { ok: false, why: 'That crane is gone.', events: [] };
    if (!attacker.ready) return { ok: false, why: attacker.name + ' is still creased from folding — it attacks next turn.', events: [] };
    if (PC.legalTargets(state, side).indexOf(targetUid) === -1)
      return { ok: false, why: 'A Guard crane blocks the way — attack it first.', events: [] };
    var events = [];
    attacker.ready = false;
    if (side === 'you') { state.stats.attacks += 1; state.stats.damage += attacker.gust; }
    if (targetUid === 'face') {
      PC.log(state, attacker.name + ' swoops at ' + foe.name + ' for ' + attacker.gust + '.');
      damageFace(state, foeSide, attacker.gust, events);
    } else {
      var defender = foe.row.filter(function (c) { return c.uid === targetUid; })[0];
      PC.log(state, attacker.name + ' (' + attacker.gust + '/' + attacker.fold + ') clashes with ' +
        defender.name + ' (' + defender.gust + '/' + defender.fold + ').');
      var back = defender.gust;
      damageCrane(state, foeSide, defender, attacker.gust, events);
      if (attacker.fold > 0) damageCrane(state, side, attacker, back, events);
    }
    PC.checkWin(state);
    return { ok: true, events: events };
  };

  PC.MAX_ROW = MAX_ROW; PC.START_LIFE = START_LIFE;

  /* ============================ Browser UI ============================ */
  if (typeof document === 'undefined') return;

  var params = new URLSearchParams(global.location.search);
  var shot = params.get('shot');
  var seed = parseInt(params.get('seed') || '7', 10) || 7;

  var ui = { screen: 'title', state: null, selectedHand: -1, selectedCrane: null,
             targeting: -1, help: false, banner: '', floaters: [], busy: false,
             message: '', lunging: null, shaking: {} };
  var root = null;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function cardHtml(def, opts) {
    opts = opts || {};
    var c = PC.COLORS[def.color];
    var harmonyOn = opts.harmony;
    var gust = def.gust, fold = def.fold;
    if (harmonyOn && def.harmony) { gust += def.harmony[0]; fold += def.harmony[1]; }
    // Keyword chips come from the definition itself (cards.js), so the
    // face can never promise a keyword the rules do not grant. Harmony
    // only chips when it would actually trigger from the current row —
    // that keeps long legendary text like Aurora's to one short line.
    var chipClass = { Guard: 'kw-guard', Swift: 'kw-swift',
                      Legendary: 'kw-legend', Harmony: 'kw-harmony' };
    var keywords = PC.keywordsOf(def)
      .filter(function (w) { return w !== 'Harmony' || harmonyOn; })
      .map(function (w) {
        return '<span class="kw ' + chipClass[w] + '">' +
          (w === 'Harmony' ? 'Harmony!' : w) + '</span>';
      });
    var longName = def.name.length > 16 ? ' card-long-name' : '';
    return '<div class="card color-' + def.color + longName +
      (opts.cls ? ' ' + opts.cls : '') + '"' +
      (opts.attrs || '') + ' style="--ink:' + c.ink + ';--soft:' + c.soft + ';--deep:' + c.deep + '">' +
      '<div class="card-top"><span class="cost" title="Paper cost">' + def.cost + '</span>' +
      '<span class="card-name">' + esc(def.name) + '</span>' + PC.suitSvg(def.color, 20) + '</div>' +
      '<div class="card-art">' + (def.kind === 'crane' ? PC.craneSvg(def.color, def.id) : PC.spellSvg(def.color, def.id)) + '</div>' +
      (keywords.length ? '<div class="kws">' + keywords.join('') + '</div>' : '') +
      '<p class="card-text">' + esc(def.text) + '</p>' +
      (def.kind === 'crane'
        ? '<div class="card-stats"><span class="stat gust" title="Gust (attack)">&#10148; ' + gust + '</span>' +
          '<span class="stat fold" title="Fold (health)">' + fold + ' &#10084;</span></div>'
        : '<div class="card-stats spell-label"><span>' + c.name + ' spell</span></div>') +
      '</div>';
  }

  function craneHtml(state, side, crane) {
    var def = PC.cardById(crane.id);
    var c = PC.COLORS[crane.color];
    var mine = side === 'you';
    var legal = ui.selectedCrane !== null && !mine &&
      PC.legalTargets(state, 'you').indexOf(crane.uid) !== -1;
    var classes = ['crane', 'color-' + crane.color];
    if (mine && crane.ready && state.active === 'you' && state.phase === 'play') classes.push('ready');
    if (mine && !crane.ready) classes.push('spent');
    if (ui.selectedCrane === crane.uid) classes.push('selected');
    if (legal) classes.push('targetable');
    if (ui.targeting >= 0) classes.push('targetable');
    if (ui.lunging === crane.uid) classes.push('lunging');
    if (ui.shaking[crane.uid]) classes.push('shaking');
    var hurt = crane.fold < crane.maxFold;
    return '<button type="button" class="' + classes.join(' ') + '" data-action="crane" data-side="' + side +
      '" data-uid="' + crane.uid + '" style="--ink:' + c.ink + ';--soft:' + c.soft + ';--deep:' + c.deep + '"' +
      ' aria-label="' + esc(crane.name) + ', Gust ' + crane.gust + ', Fold ' + crane.fold + ' of ' + crane.maxFold +
      (crane.guard ? ', Guard' : '') + (crane.ready && mine ? ', ready to attack' : '') + '">' +
      '<span class="crane-name">' + esc(crane.name) + '</span>' +
      PC.craneSvg(crane.color, crane.id, 'crane-art') +
      '<span class="crane-kws">' + (crane.guard ? '<span class="kw kw-guard">Guard</span>' : '') +
      (crane.swift ? '<span class="kw kw-swift">Swift</span>' : '') +
      (crane.harmony ? '<span class="kw kw-harmony">Harmony</span>' : '') +
      (crane.justPlayed && mine ? '<span class="kw kw-crease">Creased</span>' : '') + '</span>' +
      '<span class="crane-stats"><span class="stat gust">&#10148; ' + crane.gust + '</span>' +
      '<span class="stat fold' + (hurt ? ' hurt' : '') + '">' + crane.fold + ' &#10084;</span></span>' +
      PC.suitSvg(crane.color, 16) +
      '</button>';
  }

  function playerBar(state, side) {
    var p = state[side];
    var isFoe = side === 'foe';
    var faceTargetable = (ui.selectedCrane !== null && isFoe &&
      PC.legalTargets(state, 'you').indexOf('face') !== -1) || (ui.targeting >= 0 && isFoe);
    var pips = '';
    for (var i = 0; i < p.maxEnergy; i++)
      pips += '<span class="pip' + (i < p.energy ? ' full' : '') + '"></span>';
    return '<div class="player-bar ' + side + '">' +
      '<button type="button" class="portrait' + (faceTargetable ? ' targetable' : '') +
      (ui.shaking[side + '-face'] ? ' shaking' : '') + '" data-action="face" data-side="' + side +
      '" aria-label="' + esc(p.name) + ', Serenity ' + p.life + (faceTargetable ? ', click to attack' : '') + '">' +
      PC.portraitSvg(side) +
      '<span class="life" title="Serenity">' + p.life + '</span></button>' +
      '<div class="player-info"><div class="player-name">' + esc(p.name) +
      (state.active === side && state.phase === 'play' ? ' <span class="turn-dot" title="Taking their turn"></span>' : '') + '</div>' +
      '<div class="paper" title="Paper (energy)"><span class="paper-label">Paper ' + p.energy + '/' + p.maxEnergy + '</span>' + pips + '</div>' +
      '<div class="counts">Deck ' + p.deck.length + ' &middot; Hand ' + p.hand.length +
      (p.fatigue ? ' &middot; Fatigue ' + p.fatigue : '') + '</div></div>' +
      (isFoe ? '<div class="foe-hand" aria-label="Master Sora holds ' + p.hand.length + ' cards">' +
        p.hand.map(function () { return '<span class="mini-back">' + PC.cardBackSvg() + '</span>'; }).join('') + '</div>' : '') +
      '</div>';
  }

  function handHtml(state) {
    return '<div class="hand" role="group" aria-label="Your hand">' + state.you.hand.map(function (id, i) {
      var def = PC.cardById(id);
      var afford = def.cost <= state.you.energy && state.active === 'you' && state.phase === 'play' &&
        (def.kind !== 'crane' || state.you.row.length < MAX_ROW);
      return '<button type="button" class="hand-slot' + (ui.selectedHand === i ? ' selected' : '') +
        (afford ? ' playable' : ' unplayable') + '" data-action="hand" data-index="' + i +
        '" aria-label="Card ' + (i + 1) + ': ' + esc(def.name) + ', cost ' + def.cost + '">' +
        '<span class="hand-key">' + (i + 1) + '</span>' +
        cardHtml(def, { harmony: PC.harmonyApplies(state, 'you', def) }) + '</button>';
    }).join('') + '</div>';
  }

  function logHtml(state) {
    return '<aside class="log" aria-label="Duel log"><h2>Duel Log</h2><div class="log-lines">' +
      state.log.slice(-14).map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') +
      '</div></aside>';
  }

  function floatersHtml() {
    return ui.floaters.map(function (f) {
      return '<div class="floater ' + f.kind + '" style="left:' + f.x + '%;top:' + f.y + '%">' + f.text + '</div>';
    }).join('');
  }

  function helpHtml() {
    if (!ui.help) return '';
    return '<div class="overlay" role="dialog" aria-label="How to play"><div class="panel help-panel">' +
      '<h2>How to Play</h2>' +
      '<p>You and <b>Master Sora</b> each begin with <b>20 Serenity</b>. Reduce his to 0 before he unfolds yours.</p>' +
      '<ul>' +
      '<li><b>Paper</b> is your energy: 3 on your first turn, +1 each turn up to 8, refilled every turn.</li>' +
      '<li>Click a card in your hand to fold it. Cranes join your row (max 4) and are <b>creased</b> — ' +
      'they cannot attack the turn they are played, unless they are <b>Swift</b>.</li>' +
      '<li>Click one of your ready cranes, then an enemy crane or Master Sora himself to attack. ' +
      'Cranes deal their <b>Gust</b> and take the defender\'s Gust back; at 0 <b>Fold</b> a crane unfolds.</li>' +
      '<li><b>Guard</b> cranes must be attacked before anything behind them.</li>' +
      '<li><b>Flock Harmony:</b> some cranes grow stronger if you already control a crane of the same paper colour — ' +
      'vermillion circle, indigo diamond, gold triangle, teal wave. A glowing ' +
      '<b>Harmony!</b> chip on a hand card means it would trigger right now.</li>' +
      '<li>Spells resolve at once: <b>Gust of Wind</b> strikes any crane or folder, ' +
      '<b>Gentle Rain</b> mends and draws, <b>Fresh Sheet</b> draws two, and ' +
      '<b>Paper Storm</b> tears at every enemy crane.</li>' +
      '<li>You draw a card each turn. When your deck runs out, <b>fatigue</b> nibbles ' +
      'your Serenity — one more each time. Master Sora suffers it too, so a ' +
      'patient Guard wall can win by paper alone.</li>' +
      '</ul>' +
      '<p class="keys"><b>Keys:</b> 1–5 select a card &middot; Enter play / confirm &middot; E end turn &middot; ' +
      'H help &middot; R restart &middot; M mute &middot; Tab moves focus.</p>' +
      '<button type="button" class="btn primary" data-action="close-help">Back to the duel</button>' +
      '</div></div>';
  }

  function titleHtml() {
    return '<div class="title-screen">' +
      '<div class="title-sun"></div>' +
      '<div class="title-cranes">' +
        '<span class="tc tc1">' + PC.craneSvg('vermillion', 'aurora', 'crane-art') + '</span>' +
        '<span class="tc tc2">' + PC.craneSvg('indigo', 'storm', 'crane-art') + '</span>' +
        '<span class="tc tc3">' + PC.craneSvg('teal', 'swiftwing', 'crane-art') + '</span>' +
        '<span class="tc tc4">' + PC.craneSvg('gold', 'garden', 'crane-art') + '</span>' +
      '</div>' +
      '<h1 class="game-title">Paper Cranes</h1>' +
      '<p class="game-subtitle">— Fold &amp; Fly —</p>' +
      '<p class="title-blurb">A folding duel against <b>Master Sora</b>. Fold cranes from vermillion, indigo, ' +
      'gold and teal paper, match colours for <b>Flock Harmony</b>, and guard your 20 Serenity.</p>' +
      '<div class="title-buttons">' +
      '<button type="button" class="btn primary big" data-action="play">Play</button>' +
      '<button type="button" class="btn big" data-action="help">How to Play</button>' +
      '</div>' +
      '<p class="title-keys">Mouse or keys: 1–5 select &middot; Enter play &middot; E end turn &middot; H help &middot; R restart</p>' +
      '</div>';
  }

  function overHtml(state) {
    var won = state.winner === 'you', drew = state.winner === 'draw';
    var s = state.stats;
    return '<div class="overlay"><div class="panel over-panel ' + (won ? 'won' : 'lost') + '">' +
      '<div class="over-crane">' + PC.craneSvg(won ? 'gold' : 'indigo', 'aurora', 'crane-art') + '</div>' +
      '<h2>' + (won ? 'Victory — the sky is yours' : drew ? 'A draw on the same gust' : 'Defeat — your flock settles') + '</h2>' +
      '<p>' + (won ? 'Master Sora bows over his empty sheet. A thousand cranes could not fold finer.'
        : drew ? 'Both flocks scatter together. Fold again and claim the sky.'
        : 'Master Sora smooths his paper and smiles. Fold again — the next flock flies further.') + '</p>' +
      '<div class="over-stats">' +
      '<div><b>' + state.turn + '</b><span>Turns</span></div>' +
      '<div><b>' + s.played + '</b><span>Cards folded</span></div>' +
      '<div><b>' + s.attacks + '</b><span>Attacks</span></div>' +
      '<div><b>' + s.damage + '</b><span>Gust dealt</span></div>' +
      '<div><b>' + s.harmony + '</b><span>Harmonies</span></div>' +
      '<div><b>' + Math.max(0, state.you.life) + ' / ' + Math.max(0, state.foe.life) + '</b><span>Serenity left</span></div>' +
      '</div>' +
      '<button type="button" class="btn primary big" data-action="play">Play Again</button>' +
      '</div></div>';
  }

  function render() {
    if (!root) return;
    var state = ui.state;
    var html = '<header class="topbar">' +
      '<span class="brand">' + PC.craneSvg('vermillion', 'fledgling', 'brand-crane') + ' Paper Cranes <em>Fold &amp; Fly</em></span>' +
      (state && ui.screen === 'game' ? '<span class="turn-label">Turn ' + state.turn + ' &middot; ' +
        (state.phase === 'over' ? 'Duel over' : state.active === 'you' ? 'Your move' : "Master Sora's move") + '</span>' : '<span></span>') +
      '<span class="top-actions">' +
      '<button type="button" class="btn small" data-action="help" aria-label="How to play (H)">? Help</button>' +
      '<button type="button" class="btn small" data-action="mute" aria-label="Toggle sound (M)">' +
        (PC.audio.isMuted() ? '&#128263; Muted' : '&#128266; Sound') + '</button>' +
      (ui.screen === 'game' ? '<button type="button" class="btn small" data-action="restart" aria-label="Restart (R)">&#8635; Restart</button>' : '') +
      '</span></header>';

    if (ui.screen === 'title') {
      html += '<main class="stage title-stage">' + titleHtml() + '</main>';
    } else if (state) {
      html += '<main class="stage"><section class="board">' +
        playerBar(state, 'foe') +
        '<div class="row foe-row" aria-label="Master Sora\'s cranes">' +
          (state.foe.row.length ? state.foe.row.map(function (c) { return craneHtml(state, 'foe', c); }).join('')
            : '<p class="empty-row">No cranes folded yet</p>') + '</div>' +
        '<div class="divider"><span class="divider-seal"></span></div>' +
        '<div class="row you-row" aria-label="Your cranes">' +
          (state.you.row.length ? state.you.row.map(function (c) { return craneHtml(state, 'you', c); }).join('')
            : '<p class="empty-row">Fold a crane from your hand below</p>') + '</div>' +
        '<div class="you-zone">' + playerBar(state, 'you') +
          '<div class="turn-actions">' +
            (ui.message ? '<p class="message" role="status">' + esc(ui.message) + '</p>' : '<p class="message hint">' +
              (ui.targeting >= 0 ? 'Choose a target for Gust of Wind — any crane or folder.'
              : ui.selectedCrane !== null ? 'Now click an enemy crane or Master Sora to attack.'
              : state.active === 'you' && state.phase === 'play' ? 'Click a card to fold it; click a glowing crane to attack.'
              : 'Master Sora is folding…') + '</p>') +
            '<button type="button" class="btn primary end-turn" data-action="end-turn"' +
              (state.active !== 'you' || state.phase !== 'play' || ui.busy ? ' disabled' : '') +
              '>End Turn <span class="key-hint">E</span></button>' +
          '</div>' +
        '</div>' +
        handHtml(state) +
        '</section>' + logHtml(state) + '</main>';
      if (state.phase === 'over') html += overHtml(state);
    }
    if (ui.banner) html += '<div class="banner" aria-hidden="true">' + esc(ui.banner) + '</div>';
    html += floatersHtml();
    html += helpHtml();
    root.innerHTML = html;
    var lines = root.querySelector('.log-lines');
    if (lines) lines.scrollTop = lines.scrollHeight;
  }

  function showBanner(text) {
    ui.banner = text; render();
    setTimeout(function () { ui.banner = ''; render(); }, 1100);
  }

  function addFloaters(events) {
    events.forEach(function (e) {
      if (e.type !== 'damage' && e.type !== 'heal') return;
      var x = 50, y = e.side === 'foe' ? 22 : 62;
      if (e.uid === 'face') { x = 12; y = e.side === 'foe' ? 12 : 74; }
      else {
        var el = root.querySelector('[data-uid="' + e.uid + '"]');
        if (el) {
          var r = el.getBoundingClientRect(), sr = root.getBoundingClientRect();
          x = ((r.left + r.width / 2 - sr.left) / sr.width) * 100;
          y = ((r.top - sr.top) / sr.height) * 100;
        }
        ui.shaking[e.uid] = true;
      }
      if (e.uid === 'face') ui.shaking[e.side + '-face'] = true;
      ui.floaters.push({ x: x, y: y, kind: e.type,
        text: (e.type === 'damage' ? '−' : '+') + e.amount });
    });
    setTimeout(function () { ui.floaters = []; ui.shaking = {}; render(); }, 950);
  }

  function afterAction(result) {
    if (result && result.events && result.events.length) addFloaters(result.events);
    render();
    if (ui.state.phase === 'over') {
      if (ui.state.winner === 'you') PC.audio.win(); else PC.audio.lose();
    }
  }

  function startGame(newSeed) {
    ui.state = PC.newGame(newSeed);
    ui.screen = 'game'; ui.selectedHand = -1; ui.selectedCrane = null;
    ui.targeting = -1; ui.message = ''; ui.busy = false; ui.help = false;
    render();
    showBanner('Your turn');
    PC.audio.turn();
  }

  function tryPlayHand(index) {
    var state = ui.state;
    if (!state || state.active !== 'you' || ui.busy) return;
    var def = PC.cardById(state.you.hand[index]);
    if (!def) return;
    var check = PC.canPlay(state, 'you', index);
    if (!check.ok) { ui.message = check.why; PC.audio.error(); render(); return; }
    if (def.needsTarget) {
      ui.targeting = index; ui.selectedHand = index; ui.selectedCrane = null;
      ui.message = ''; PC.audio.flip(); render(); return;
    }
    ui.message = ''; ui.selectedHand = -1; ui.selectedCrane = null;
    var result = PC.playCard(state, 'you', index);
    PC.audio.play();
    afterAction(result);
  }

  function tryAttack(targetUid) {
    var state = ui.state;
    if (ui.selectedCrane === null || ui.busy) return;
    var attackerUid = ui.selectedCrane;
    var check = PC.attack; // validated inside; animate first, then apply
    ui.busy = true; ui.lunging = attackerUid; render();
    PC.audio.attack();
    setTimeout(function () {
      ui.lunging = null; ui.busy = false; ui.selectedCrane = null;
      var result = check(state, 'you', attackerUid, targetUid);
      if (!result.ok) { ui.message = result.why; PC.audio.error(); }
      else ui.message = '';
      afterAction(result);
    }, 340);
  }

  function resolveTarget(side, uid) {
    var state = ui.state;
    var index = ui.targeting;
    ui.targeting = -1; ui.selectedHand = -1; ui.message = '';
    var result = PC.playCard(state, 'you', index, { side: side, uid: uid });
    if (!result.ok) { ui.message = result.why; PC.audio.error(); render(); return; }
    PC.audio.attack();
    afterAction(result);
  }

  function runAiTurn() {
    var state = ui.state;
    ui.busy = true; render();
    var step = function () {
      if (state.phase === 'over') { ui.busy = false; afterAction(null); return; }
      var action = PC.aiStep(state);
      if (!action) {
        PC.endTurn(state);
        ui.busy = false; ui.message = '';
        render();
        if (state.phase !== 'over') { showBanner('Your turn'); PC.audio.turn(); }
        return;
      }
      if (action.kind === 'attack') PC.audio.attack();
      else if (action.kind === 'play') PC.audio.play();
      else PC.audio.flip();
      afterAction(action.result);
      setTimeout(step, shot ? 60 : 720);
    };
    setTimeout(step, shot ? 60 : 650);
  }

  function endPlayerTurn() {
    var state = ui.state;
    if (!state || state.active !== 'you' || state.phase !== 'play' || ui.busy) return;
    ui.selectedHand = -1; ui.selectedCrane = null; ui.targeting = -1; ui.message = '';
    PC.endTurn(state);
    PC.audio.fold();
    render();
    if (state.phase === 'over') { afterAction(null); return; }
    showBanner("Master Sora's turn");
    runAiTurn();
  }

  function onClick(ev) {
    var btn = ev.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    var action = btn.getAttribute('data-action');
    var state = ui.state;
    if (action === 'play') { PC.audio.play(); startGame((Math.random() * 1e9) | 0); }
    else if (action === 'help') { ui.help = true; render(); }
    else if (action === 'close-help') { ui.help = false; render(); }
    else if (action === 'mute') { PC.audio.toggleMute(); render(); }
    else if (action === 'restart') { startGame((Math.random() * 1e9) | 0); }
    else if (action === 'end-turn') endPlayerTurn();
    else if (action === 'hand') {
      var i = parseInt(btn.getAttribute('data-index'), 10);
      if (ui.selectedHand === i && ui.targeting < 0) tryPlayHand(i);
      else { ui.selectedHand = i; ui.selectedCrane = null; ui.targeting = -1; PC.audio.flip(); render(); }
    } else if (action === 'crane') {
      var side = btn.getAttribute('data-side');
      var uid = parseInt(btn.getAttribute('data-uid'), 10);
      if (ui.targeting >= 0) resolveTarget(side, uid);
      else if (side === 'you') {
        var crane = state.you.row.filter(function (c) { return c.uid === uid; })[0];
        if (crane && crane.ready && state.active === 'you') {
          ui.selectedCrane = ui.selectedCrane === uid ? null : uid;
          ui.selectedHand = -1; ui.message = ''; PC.audio.flip(); render();
        } else if (crane) {
          ui.message = crane.justPlayed ? crane.name + ' is creased — it can attack next turn.'
            : crane.name + ' has already flown this turn.';
          PC.audio.error(); render();
        }
      } else if (ui.selectedCrane !== null) tryAttack(uid);
    } else if (action === 'face') {
      var fside = btn.getAttribute('data-side');
      if (ui.targeting >= 0) resolveTarget(fside, 'face');
      else if (fside === 'foe' && ui.selectedCrane !== null) tryAttack('face');
    }
  }

  function onKey(ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var k = ev.key;
    if (k === 'h' || k === 'H') { ui.help = !ui.help; render(); return; }
    if (k === 'm' || k === 'M') { PC.audio.toggleMute(); render(); return; }
    if (ui.help && k === 'Escape') { ui.help = false; render(); return; }
    if (ui.screen === 'title') {
      if (k === 'Enter' || k === ' ') { ev.preventDefault(); startGame(seed); }
      return;
    }
    var state = ui.state;
    if (!state) return;
    if (k === 'r' || k === 'R') { startGame((Math.random() * 1e9) | 0); return; }
    if (state.phase === 'over') {
      if (k === 'Enter') startGame((Math.random() * 1e9) | 0);
      return;
    }
    if (k >= '1' && k <= '9') {
      var n = parseInt(k, 10) - 1;
      if (ui.targeting >= 0) {
        var foeRow = state.foe.row;
        if (n < foeRow.length) resolveTarget('foe', foeRow[n].uid);
        return;
      }
      if (n < state.you.hand.length) {
        ui.selectedHand = n; ui.selectedCrane = null; PC.audio.flip(); render();
      }
      return;
    }
    if (k === 'Enter') {
      if (ui.targeting >= 0) resolveTarget('foe', 'face');
      else if (ui.selectedHand >= 0) tryPlayHand(ui.selectedHand);
      else if (ui.selectedCrane !== null) tryAttack('face');
      return;
    }
    if (k === 'e' || k === 'E') { endPlayerTurn(); return; }
    if (k === 'Escape') {
      ui.selectedHand = -1; ui.selectedCrane = null; ui.targeting = -1; render();
    }
  }

  /* Deterministic screenshot states: ?shot=title|battle|clash|victory&seed=N */
  function shotState(kind) {
    var s = PC.newGame(seed);
    function give(side, handIds, rowSpecs, life, energy, maxEnergy, deckCount) {
      var p = s[side];
      p.hand = handIds.slice();
      p.row = rowSpecs.map(function (spec) {
        var def = PC.cardById(spec[0]);
        var crane = { uid: s.nextUid++, id: def.id, name: def.name, color: def.color,
          gust: spec[1], fold: spec[2], maxFold: spec[3] || spec[2],
          guard: !!def.guard, swift: !!def.swift, legendary: !!def.legendary,
          harmony: !!spec[4], ready: side === 'you', justPlayed: false };
        return crane;
      });
      p.life = life; p.energy = energy; p.maxEnergy = maxEnergy;
      p.deck = p.deck.slice(0, deckCount);
    }
    if (kind === 'battle') {
      s.turn = 4;
      give('you', ['dancer', 'gust', 'garden', 'sage', 'fledgling'],
        [['fledgling', 2, 1], ['garden', 3, 4, 4, true]], 18, 4, 6, 14);
      give('foe', ['storm', 'rain', 'champion', 'fisher'],
        [['sentinel', 2, 5], ['swiftwing', 3, 2]], 17, 3, 6, 15);
      s.log = ['The folding duel begins. You fold first.',
        'You fold Fledgling Crane (2/1).',
        "Master Sora folds Indigo Sentinel (2/5).",
        'You fold Garden Crane (3/4) — Flock Harmony!',
        'Fledgling Crane swoops at Master Sora for 2.',
        'Master Sora folds Swiftwing Crane (3/2).',
        '— Your turn 4 —'];
    } else if (kind === 'clash') {
      s.turn = 8;
      give('you', ['aurora', 'gust', 'rain'],
        [['champion', 8, 6, 6, true], ['elder', 3, 4, 6], ['dancer', 6, 2, 2, true], ['fisher', 3, 1, 3]],
        11, 5, 8, 8);
      give('foe', ['paperstorm', 'storm', 'guardian', 'fresh', 'dancer'],
        [['guardian', 3, 5, 7], ['storm', 5, 3, 4], ['sentinel', 2, 2, 5]],
        9, 2, 8, 7);
      s.log = ['— Your turn 8 —',
        'Vermillion Champion (8/6) clashes with Teal Guardian (3/7).',
        'Teal Guardian unfolds… no — it holds at 5 Fold.',
        'You cast Gust of Wind.',
        'The gust tears at Storm Crane for 3.',
        'Master Sora folds Indigo Sentinel (2/5).',
        'Flock Harmony is singing through your row.'];
      ui.floaters = [{ x: 50, y: 24, kind: 'damage', text: '−3' },
                     { x: 35, y: 50, kind: 'damage', text: '−2' }];
    } else if (kind === 'victory') {
      s.turn = 9;
      give('you', ['rain', 'fledgling'],
        [['aurora', 11, 8, 11, true], ['champion', 8, 4, 6, true], ['elder', 3, 3, 6]],
        12, 3, 8, 6);
      give('foe', ['fresh'], [], 0, 0, 8, 5);
      s.phase = 'over'; s.winner = 'you';
      s.stats = { played: 14, attacks: 11, damage: 34, harmony: 4, cranesLost: 3 };
      s.log = ['Aurora, First Crane swoops at Master Sora for 11.',
        'Master Sora bows. Your flock fills the sky!'];
    }
    return s;
  }

  function init() {
    root = document.getElementById('app');
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    if (shot === 'title') { ui.screen = 'title'; render(); }
    else if (shot === 'battle' || shot === 'clash' || shot === 'victory') {
      document.body.classList.add('shot');
      ui.state = shotState(shot);
      ui.screen = 'game';
      render();
    } else {
      ui.screen = 'title';
      render();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
