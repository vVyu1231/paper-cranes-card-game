// Master Sora's decision-making for Paper Cranes.
//
// The browser UI animates his turn, so this module never plays a whole
// turn in one go: aiStep() commits exactly one action (fold one card, or
// send one crane swooping) and hands back a small receipt describing it.
// aiTakeTurn() is the headless shortcut the tests use — it simply steps
// until Sora has nothing left worth doing, then passes the turn over.
//
// Strategy, in plain terms: spend Paper on the most useful card first
// (saving Gust of Wind and Paper Storm for targets worth their cost,
// healing only once actually hurt), then attack with whichever
// attacker/target pairing scores best. Guard cranes are respected by
// construction — targets come from PC.legalTargets — and an obvious
// lethal line is taken before any decorative card play.
(function (global) {
  'use strict';

  var PC = global.PC = global.PC || {};

  // A score at or below zero means "keep this card in hand for now".
  var HOLD = -1;
  // Gust of Wind always tears for exactly this much (see game.js).
  var GUST_DAMAGE = 3;
  var STORM_DAMAGE = 2;
  var RAIN_HEAL = 5;

  /* ---------------- small board-reading helpers ---------------- */

  function sumGust(cranes) {
    var total = 0;
    for (var i = 0; i < cranes.length; i++) total += cranes[i].gust;
    return total;
  }

  function readyCranes(player) {
    return player.row.filter(function (crane) { return crane.ready; });
  }

  function guardsOf(player) {
    return player.row.filter(function (crane) { return crane.guard; });
  }

  // Rough worth of a crane standing on the board. Gust matters most
  // because it threatens Serenity every turn; Fold is staying power;
  // a Guard additionally shields everything behind it.
  function boardValue(crane) {
    var value = crane.gust * 1.5 + crane.fold * 0.4;
    if (crane.guard) value += 1.6;
    if (crane.legendary) value += 1.2;
    return value;
  }

  // Snapshot of the tactical facts several decisions share, computed
  // once per step instead of re-derived inside every scoring branch.
  function readBoard(state) {
    var sora = state.foe;
    var rival = state.you;
    var ready = readyCranes(sora);
    return {
      sora: sora,
      rival: rival,
      ready: ready,
      readyGust: sumGust(ready),
      rivalGuards: guardsOf(rival),
      ownGuards: guardsOf(sora),
      // Positive when Sora's flock out-gusts the rival's.
      gustLead: sumGust(sora.row) - sumGust(rival.row),
      rivalThreat: sumGust(rival.row)
    };
  }

  // True when the ready flock can end the game this step: nothing is
  // guarding the rival's Serenity and their combined Gust covers it.
  function hasLethal(board) {
    return board.rivalGuards.length === 0 &&
      board.readyGust >= board.rival.life &&
      board.readyGust > 0;
  }

  // How much Sora values drawing `count` extra sheets right now.
  // Late in the duel this flips sign: drawing past the end of the deck
  // is fatigue, and each missing sheet costs growing Serenity — so a
  // Fresh Sheet with an empty deck is self-harm, not refuelling.
  function drawValue(board, count) {
    var sora = board.sora;
    var sheetsLeft = sora.deck ? sora.deck.length : count;
    var shortfall = Math.max(0, count - sheetsLeft);
    if (shortfall > 0) {
      // The draws that do land still help a little; the ones that
      // miss cost (fatigue + 1), (fatigue + 2), ... Serenity.
      var landed = count - shortfall;
      var fatigueCost = 0;
      for (var i = 1; i <= shortfall; i++) fatigueCost += (sora.fatigue || 0) + i;
      return landed * 1.2 - fatigueCost * 2.2;
    }
    var handSize = sora.hand.length;
    if (handSize >= 7) return 0.4 * count; // nearly full hands waste draws
    if (handSize <= 3) return 2.6 * count; // running dry: refuel eagerly
    return 1.6 * count;
  }

  /* ---------------- scoring the cards in hand ---------------- */

  function craneScore(state, board, def) {
    var sora = board.sora;
    var rival = board.rival;
    if (sora.row.length >= PC.MAX_ROW) return HOLD;

    // Baseline: prefer spending Paper on substantial bodies rather than
    // dribbling out the cheapest crane and stranding energy.
    var score = def.cost * 1.5 + def.gust * 0.9 + def.fold * 0.55;

    // Flock Harmony is free stats, so a matching colour is a real bonus
    // proportional to the bonus printed on the card.
    if (def.harmony && PC.harmonyApplies(state, 'foe', def)) {
      score += 1.2 + def.harmony[0] * 0.9 + def.harmony[1] * 0.55;
    }

    if (def.guard) {
      // A wall is worth more when the rival flock is actually swinging,
      // and worth most when Sora's own Serenity is running low.
      score += 0.8 + Math.min(board.rivalThreat, 8) * 0.22;
      if (sora.life <= 9) score += 1.6;
    }

    if (def.swift) {
      var blocked = board.rivalGuards.length > 0;
      if (!blocked && rival.life <= def.gust) {
        score += 40; // fold it, swoop, game over
      } else if (!blocked) {
        score += def.gust * 0.45; // immediate pressure, no crease
      } else if (board.rivalGuards.some(function (g) { return g.fold <= def.gust; })) {
        score += 2.2; // can clear the Guard the turn it lands
      }
    }

    // Printed riders: a drawn sheet, a sip of healing, a Paper refund.
    if (def.onPlay === 'draw1') score += drawValue(board, 1);
    if (def.onPlay === 'heal2' && sora.life < PC.START_LIFE) score += 1.1;
    if (def.onPlay === 'paper1') score += 1.3;
    if (def.legendary) score += 1.5;

    return score;
  }

  // Best crane a Gust of Wind could actually finish, if any. Guards get
  // a premium because removing one reopens the road to Serenity.
  function bestGustKill(board) {
    var best = null;
    board.rival.row.forEach(function (crane) {
      if (crane.fold > GUST_DAMAGE) return;
      var worth = boardValue(crane) + (crane.guard ? 2.4 : 0);
      if (!best || worth > best.worth) best = { crane: crane, worth: worth };
    });
    return best;
  }

  function gustScore(board) {
    var rival = board.rival;
    if (rival.life <= GUST_DAMAGE) return 50; // direct lethal
    // Combined lethal: the gust plus the ready flock covers Serenity,
    // provided no Guard is standing in the flock's way.
    if (board.rivalGuards.length === 0 &&
        board.readyGust + GUST_DAMAGE >= rival.life) return 44;

    var kill = bestGustKill(board);
    if (kill && (kill.crane.gust >= 3 || kill.crane.guard)) {
      return 8 + kill.worth;
    }
    // Softening a Guard so a ready crane can finish it — and thereby
    // unlock the rest of the flock — is also a fair use of the spell.
    var guard = board.rivalGuards[0];
    if (guard && board.ready.some(function (c) {
      return c.gust >= guard.fold - GUST_DAMAGE && c.gust < guard.fold;
    })) return 9.5;
    return HOLD; // otherwise keep the gust folded away
  }

  function rainScore(board) {
    var sora = board.sora;
    var missing = PC.START_LIFE - sora.life;
    if (missing <= 0) return HOLD; // never heal a full Serenity
    var score = Math.min(missing, RAIN_HEAL) * 0.85 + drawValue(board, 1);
    // Urgency: if the rival flock could finish Sora next turn (and no
    // Guard of his own intercepts), healing jumps the queue — doubly
    // so when the heal lifts him clear of that incoming Gust.
    var incoming = board.ownGuards.length ? 0 : board.rivalThreat;
    if (incoming >= sora.life) {
      score += sora.life + RAIN_HEAL > incoming ? 14 : 6;
    } else if (sora.life <= 8) {
      score += 3;
    }
    // At near-full health the card is usually better held for later.
    return sora.life <= 14 || score > 9 ? score : HOLD;
  }

  function stormScore(board) {
    var rival = board.rival;
    if (!rival.row.length) return HOLD;
    var kills = rival.row.filter(function (c) { return c.fold <= STORM_DAMAGE; });
    var guardKills = kills.filter(function (c) { return c.guard; }).length;
    var removed = kills.reduce(function (s, c) { return s + boardValue(c); }, 0);
    if (kills.length >= 2) return 7 + removed + guardKills * 2.4;
    if (rival.row.length >= 3 && kills.length >= 1) return 6 + removed;
    // One kill only: worth it for a Guard or a genuinely scary crane,
    // wasteful as an expensive ping on a fledgling.
    if (kills.length === 1 && (guardKills || kills[0].gust >= 4)) return 6.5 + removed;
    return HOLD;
  }

  function cardScore(state, board, def) {
    if (def.kind === 'crane') return craneScore(state, board, def);
    switch (def.spell) {
      case 'gust': return gustScore(board);
      case 'rain': return rainScore(board);
      case 'fresh': return 2.2 + drawValue(board, 2);
      case 'paperstorm': return stormScore(board);
      default: return 0.5;
    }
  }

  // Where a Gust of Wind should land, mirroring gustScore's reasoning:
  // face for lethal, otherwise the most valuable crane it can finish.
  function gustTarget(board) {
    if (board.rival.life <= GUST_DAMAGE) return { side: 'you', uid: 'face' };
    var kill = bestGustKill(board);
    if (kill) return { side: 'you', uid: kill.crane.uid };
    if (board.rivalGuards.length === 0 &&
        board.readyGust + GUST_DAMAGE >= board.rival.life) {
      return { side: 'you', uid: 'face' };
    }
    var guard = board.rivalGuards[0];
    if (guard) return { side: 'you', uid: guard.uid };
    return { side: 'you', uid: 'face' };
  }

  /* ---------------- choosing an attack ---------------- */

  // Score one specific swoop. Face attacks are valued as racing
  // pressure; crane attacks as a trade — what is removed, minus what
  // the back-damage costs Sora, adjusted for who is ahead on board.
  function attackScore(board, attacker, targetUid) {
    var rival = board.rival;

    if (targetUid === 'face') {
      if (attacker.gust >= rival.life) return 100; // finishing blow
      var pressure = attacker.gust * 1.25;
      if (hasLethal(board)) pressure += 30; // stay on the lethal line
      if (rival.life <= 10) pressure += 2.4; // closing in on the end
      if (rival.row.length === 0) pressure += 1.8; // unopposed sky
      // Behind on board with a real threat opposite, racing blindly is
      // how masters lose; discount face and let trades compete.
      if (board.gustLead < 0 && rival.life > 10) pressure -= 2.6;
      return pressure;
    }

    var defender = null;
    rival.row.forEach(function (c) { if (c.uid === targetUid) defender = c; });
    if (!defender) return -Infinity;

    var kills = attacker.gust >= defender.fold;
    var survives = attacker.fold > defender.gust;
    var score = 0;

    if (kills) {
      score += boardValue(defender) * 1.35;
      // Wasting a huge Gust on a tiny Fold is inefficient when a
      // smaller flock-mate could do the same job.
      score -= Math.max(0, attacker.gust - defender.fold) * 0.35;
      if (defender.guard) {
        score += 3.2; // the road to Serenity reopens
        // If the rest of the ready flock then has lethal, this kill
        // is effectively the winning move.
        var others = board.readyGust - attacker.gust;
        if (board.rivalGuards.length === 1 && others >= rival.life) score += 30;
      }
    } else {
      // Mere chipping: only really pays against a Guard that a
      // flock-mate can then finish, or to set up a later trade.
      score += attacker.gust * 0.5;
      if (defender.guard) {
        score += 1.6;
        var mateFinishes = board.ready.some(function (c) {
          return c !== attacker && c.gust >= defender.fold - attacker.gust;
        });
        if (mateFinishes) score += 2.6;
      }
    }

    // The defender always strikes back with its full Gust.
    if (!survives) {
      score -= boardValue(attacker) * 1.15; // losing the attacker hurts
      if (!kills) score -= 3; // dying merely to scratch is worst of all
    } else {
      score -= defender.gust * 0.32; // wear and tear on the survivor
    }

    // When behind, removing threats matters more; when ahead, Sora
    // would rather race, so trades must clear a higher bar.
    if (board.gustLead < 0) score += kills ? 1.8 : 0.4;
    if (board.gustLead >= 3 && !defender.guard) score -= 1.6;

    return score;
  }

  // Pick the best (attacker, target) pair jointly rather than sending
  // the strongest crane first by habit: that lets the smallest crane
  // that can fell a Guard do so, preserving big Gust for Serenity.
  function bestAttack(state, board) {
    var legal = PC.legalTargets(state, 'foe');
    var choice = null;
    board.ready.forEach(function (attacker) {
      legal.forEach(function (targetUid) {
        var score = attackScore(board, attacker, targetUid);
        // Deterministic tie-breaks: prefer the harder hitter, then the
        // earlier-folded crane, so replays of a seed stay identical.
        if (!choice || score > choice.score ||
            (score === choice.score && attacker.gust > choice.attacker.gust)) {
          choice = { attacker: attacker, targetUid: targetUid, score: score };
        }
      });
    });
    return choice;
  }

  /* ---------------- committing one action ---------------- */

  function tryPlayCard(state, board) {
    var sora = board.sora;
    var pick = -1;
    var pickScore = 0; // strictly positive scores only; HOLD stays held
    sora.hand.forEach(function (id, index) {
      var def = PC.cardById(id);
      if (!def || def.cost > sora.energy) return;
      var score = cardScore(state, board, def);
      if (score > pickScore) { pickScore = score; pick = index; }
    });
    if (pick < 0) return null;

    var chosen = PC.cardById(sora.hand[pick]);
    var target = chosen.needsTarget ? gustTarget(board) : null;
    var played = PC.playCard(state, 'foe', pick, target);
    return played.ok ? { kind: 'play', result: played } : null;
  }

  function tryAttack(state, board) {
    if (!board.ready.length) return null;
    var choice = bestAttack(state, board);
    if (!choice) return null;
    var result = PC.attack(state, 'foe', choice.attacker.uid, choice.targetUid);
    if (result.ok) return { kind: 'attack', result: result };
    // Should be unreachable given legalTargets, but never let a refused
    // attack spin the step loop: stand that crane down and report a pass.
    choice.attacker.ready = false;
    return { kind: 'pass', result: result };
  }

  // One Sora action per call; null means he is finished for this turn.
  PC.aiStep = function (state) {
    if (state.phase !== 'play' || state.active !== 'foe') return null;
    var board = readBoard(state);

    // An on-board lethal is taken immediately — no healing, drawing or
    // extra folding gets to talk Sora out of ending the duel.
    if (hasLethal(board)) {
      var finishing = tryAttack(state, board);
      if (finishing) return finishing;
    }

    // Otherwise develop first (a Swift crane or a Gust clearing a Guard
    // can improve the attacks that follow), then swoop.
    return tryPlayCard(state, board) || tryAttack(state, board);
  };

  // Whole turn at once for headless play. The step cap is a belt-and-
  // braces guarantee of termination: every successful step either spends
  // a card from hand or stands a crane down, so Sora always runs out of
  // moves long before the cap, but the loop can never hang regardless.
  PC.aiTakeTurn = function (state) {
    var steps = 0;
    while (steps < 60 && PC.aiStep(state)) steps += 1;
    if (state.phase === 'play' && state.active === 'foe') PC.endTurn(state);
  };
})(typeof window !== 'undefined' ? window : globalThis);
