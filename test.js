// Logic tests for Paper Cranes — run: node test.js
'use strict';
const fs = require('fs');
const vm = require('vm');
const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of ['cards.js', 'art.js', 'audio.js', 'game.js', 'ai.js']) {
  vm.runInContext(fs.readFileSync(__dirname + '/game/src/' + f, 'utf8'), sandbox, { filename: f });
}
const PC = sandbox.PC;
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } }
function eq(a, b, name) { ok(a === b, name + ' (got ' + a + ', want ' + b + ')'); }

// Deck & definitions
eq(PC.CARDS.length, 16, '16 distinct cards');
eq(PC.buildDeck(PC.makeRng(1)).length, 25, 'deck has 25 cards');
ok(PC.CARDS.every(c => PC.COLORS[c.color]), 'every card has a paper colour');
ok(PC.craneSvg('gold', 'aurora').includes('<polygon'), 'crane SVG has polygons');
ok(PC.suitSvg('teal', 20).includes('<path'), 'teal wave suit drawn');

// Opening state
let s = PC.newGame(42);
eq(s.you.life, 20, 'you start at 20 Serenity');
eq(s.foe.life, 20, 'Sora starts at 20 Serenity');
eq(s.you.hand.length, 5, 'opening hand of 5');
eq(s.you.energy, 3, 'Paper starts at 3');
eq(s.you.maxEnergy, 3, 'max Paper 3 on turn 1');
eq(s.active, 'you', 'you move first');

// Playing a card costs Paper; summoning crease blocks attacks
s.you.hand = ['fledgling', 'sentinel'];
let r = PC.playCard(s, 'you', 0);
ok(r.ok, 'play Fledgling');
eq(s.you.energy, 2, 'cost 1 Paper deducted');
eq(s.you.row.length, 1, 'crane on row');
eq(s.you.hand.length, 1, 'card left hand');
let fled = s.you.row[0];
ok(!fled.ready, 'summoning crease: not ready');
r = PC.attack(s, 'you', fled.uid, 'face');
ok(!r.ok, 'creased crane cannot attack');
eq(s.foe.life, 20, 'no damage from creased crane');

// Swift cranes attack at once
s.you.hand = ['swiftwing']; s.you.energy = 5;
PC.playCard(s, 'you', 0);
let swift = s.you.row[1];
ok(swift.ready, 'Swift crane is ready immediately');
r = PC.attack(s, 'you', swift.uid, 'face');
ok(r.ok, 'Swift crane attacks face');
eq(s.foe.life, 17, 'face takes 3 Gust');
ok(!swift.ready, 'attacker spent after attacking');

// Guard must be attacked first
let s2 = PC.newGame(3);
s2.foe.row = [{ uid: 900, id: 'sentinel', name: 'Indigo Sentinel', color: 'indigo', gust: 2, fold: 5, maxFold: 5, guard: true, ready: false }];
s2.you.row = [{ uid: 901, id: 'dancer', name: 'Vermillion Dancer', color: 'vermillion', gust: 4, fold: 2, maxFold: 2, ready: true }];
eq(JSON.stringify(PC.legalTargets(s2, 'you')), JSON.stringify([900]), 'only Guard is a legal target');
r = PC.attack(s2, 'you', 901, 'face');
ok(!r.ok, 'cannot bypass Guard to face');
r = PC.attack(s2, 'you', 901, 900);
ok(r.ok, 'attacking Guard works');
eq(s2.foe.row[0].fold, 1, 'Guard took 4 damage');
eq(s2.you.row.length, 0, 'attacker died to 2 back-damage (Fold 2)');

// Damage, death, harmony
let s3 = PC.newGame(5);
s3.you.hand = ['fledgling', 'dancer']; s3.you.energy = 8; s3.you.maxEnergy = 8;
PC.playCard(s3, 'you', 0);               // vermillion on board
PC.playCard(s3, 'you', 0);               // dancer, same colour -> harmony +2 Gust
let dancer = s3.you.row[1];
eq(dancer.gust, 6, 'Flock Harmony: Dancer 4+2 Gust');
ok(dancer.harmony, 'harmony flag set');
eq(s3.stats.harmony, 1, 'harmony stat counted');
s3.you.hand = ['gust']; s3.you.energy = 8;
r = PC.playCard(s3, 'you', 0, { side: 'you', uid: s3.you.row[0].uid });
ok(r.ok, 'Gust of Wind cast');
eq(s3.you.row.length, 1, 'Fledgling (Fold 1) died to 3-damage gust');

// Spells: rain heals + draws, fresh draws 2, paper storm hits all enemy cranes
let s4 = PC.newGame(9);
s4.you.life = 10; s4.you.hand = ['rain']; s4.you.energy = 8;
let handBefore = s4.you.hand.length;
PC.playCard(s4, 'you', 0);
eq(s4.you.life, 15, 'Gentle Rain heals 5');
eq(s4.you.hand.length, handBefore, 'rain: -1 played +1 drawn');
s4.foe.row = [1, 2].map(i => ({ uid: 950 + i, id: 'fledgling', name: 'Fledgling Crane', color: 'vermillion', gust: 2, fold: 3, maxFold: 3, ready: false }));
s4.you.hand = ['paperstorm']; s4.you.energy = 8;
PC.playCard(s4, 'you', 0);
ok(s4.foe.row.every(c => c.fold === 1), 'Paper Storm deals 2 to every enemy crane');

// Energy growth and refill, draw per turn
let s5 = PC.newGame(11);
PC.endTurn(s5); // Sora
eq(s5.active, 'foe', 'turn passes to Sora');
eq(s5.foe.energy, 3, 'Sora starts with 3 Paper');
eq(s5.foe.hand.length, 6, 'Sora draws on his first turn');
PC.endTurn(s5); // back to you, turn 2
eq(s5.turn, 2, 'turn counter advances');
eq(s5.you.maxEnergy, 4, 'max Paper +1');
eq(s5.you.energy, 4, 'Paper refills');
eq(s5.you.hand.length, 6, 'you draw 1 per turn');

// Fatigue
let s6 = PC.newGame(13);
s6.you.deck = []; s6.you.hand = [];
PC.drawCard(s6, 'you');
eq(s6.you.life, 19, 'first fatigue costs 1');
PC.drawCard(s6, 'you');
eq(s6.you.life, 17, 'second fatigue costs 2');

// Row cap and insufficient Paper
let s7 = PC.newGame(15);
s7.you.energy = 1; s7.you.hand = ['aurora'];
ok(!PC.playCard(s7, 'you', 0).ok, 'cannot play 7-cost on 1 Paper');
s7.you.energy = 8;
s7.you.row = [1, 2, 3, 4].map(i => ({ uid: 970 + i, id: 'fledgling', name: 'F', color: 'vermillion', gust: 2, fold: 1, maxFold: 1, ready: false }));
s7.you.hand = ['fledgling'];
ok(!PC.playCard(s7, 'you', 0).ok, 'row capped at 4 cranes');

// Win and loss triggers
let s8 = PC.newGame(17);
s8.foe.life = 2;
s8.you.row = [{ uid: 980, id: 'dancer', name: 'D', color: 'vermillion', gust: 4, fold: 2, maxFold: 2, ready: true }];
PC.attack(s8, 'you', 980, 'face');
eq(s8.phase, 'over', 'game ends when Sora hits 0');
eq(s8.winner, 'you', 'win trigger');
let s9 = PC.newGame(19);
s9.you.life = 1; s9.you.deck = []; s9.you.hand = [];
PC.drawCard(s9, 'you');
eq(s9.winner, 'foe', 'loss trigger via fatigue');

// AI completes full turns and whole games terminate
for (let seed = 1; seed <= 30; seed++) {
  let g = PC.newGame(seed * 101);
  let guard = 0;
  while (g.phase === 'play' && guard++ < 200) {
    // Simple player: play first affordable, attack face/guard, end turn.
    let played = true;
    while (played) {
      played = false;
      for (let i = 0; i < g.you.hand.length; i++) {
        const def = PC.cardById(g.you.hand[i]);
        const target = def.needsTarget ? { side: 'foe', uid: 'face' } : null;
        if (PC.canPlay(g, 'you', i).ok && PC.playCard(g, 'you', i, target).ok) { played = true; break; }
      }
    }
    for (const c of g.you.row.slice()) {
      if (c.ready && g.phase === 'play') PC.attack(g, 'you', c.uid, PC.legalTargets(g, 'you')[0]);
    }
    if (g.phase !== 'play') break;
    PC.endTurn(g);
    PC.aiTakeTurn(g);
  }
  ok(g.phase === 'over', 'seed ' + seed + ' game terminates (winner ' + g.winner + ', turn ' + g.turn + ')');
}

// AI respects Guard when attacking
let s10 = PC.newGame(23);
PC.endTurn(s10); // Sora's turn
s10.foe.hand = []; s10.foe.energy = 0;
s10.foe.row = [{ uid: 990, id: 'champion', name: 'C', color: 'vermillion', gust: 6, fold: 4, maxFold: 4, ready: true }];
s10.you.row = [{ uid: 991, id: 'sentinel', name: 'Indigo Sentinel', color: 'indigo', gust: 2, fold: 5, maxFold: 5, guard: true, ready: false }];
PC.aiStep(s10);
eq(s10.you.life, 20, 'AI cannot bypass Guard');
eq(s10.you.row.length, 0, 'AI attacked and felled the Guard');


// Keyboard handlers don't crash (minimal DOM stub drives the real UI code)
(function () {
  const handlers = {};
  const root = { innerHTML: '', querySelector: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 808 }) };
  const sb = { console, URLSearchParams, setTimeout: () => 0 };
  sb.globalThis = sb;
  sb.window = sb;
  sb.location = { search: '?seed=7' };
  sb.document = {
    readyState: 'complete',
    body: { classList: { add: () => {} } },
    getElementById: () => root,
    addEventListener: (type, fn) => { handlers[type] = fn; }
  };
  vm.createContext(sb);
  for (const f of ['cards.js', 'art.js', 'audio.js', 'game.js', 'ai.js']) {
    vm.runInContext(fs.readFileSync(__dirname + '/game/src/' + f, 'utf8'), sb, { filename: f });
  }
  ok(root.innerHTML.includes('Paper Cranes'), 'title screen renders');
  const key = k => handlers.keydown({ key: k, preventDefault: () => {} });
  key('Enter');                       // start game from title
  ok(root.innerHTML.includes('Master Sora'), 'battle renders after Enter');
  ok(root.innerHTML.includes('Serenity') || root.innerHTML.includes('life'), 'life totals rendered');
  for (const k of ['1', '2', '3', '4', '5', '9', 'Enter', 'h', 'h', 'm', 'm', 'Escape', 'x', 'r', '1', 'Enter', 'e']) key(k);
  ok(true, 'keyboard sequence handled without crashing');
  // Clicks: help open/close, mute, restart via fake event targets
  const click = action => handlers.click({ target: { closest: () => ({ getAttribute: n => (n === 'data-action' ? action : null), disabled: false }) } });
  for (const a of ['help', 'close-help', 'mute', 'restart', 'end-turn']) click(a);
  ok(true, 'click actions handled without crashing');
})();

console.log('(keyboard/DOM section done)');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
