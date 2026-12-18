// Paper Cranes — artwork drawn entirely with inline SVG.
//
// There are no image files in this game: every bird, suit mark and card
// back is assembled here from flat folded-paper facets. A crane is just a
// short list of polygons (far wing, tail, body, near wing, neck), and a
// per-card seed nudges the wing and tail angles so flock-mates folded from
// the same colour still differ a little, the way real hand folds do.
(function (global) {
  'use strict';
  var PC = global.PC = global.PC || {};

  var PAPER = '#fffaf0'; // the unprinted side of every sheet

  // ---- tiny SVG building blocks -------------------------------------------
  // Points may be given as [x, y] pairs or as a ready-made "x,y x,y" string.
  function points(list) {
    if (typeof list === 'string') return list;
    return list.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
  }

  function facet(pts, fill, extra) {
    var out = '<polygon points="' + points(pts) + '" fill="' + fill + '"';
    if (extra) out += ' ' + extra;
    return out + '/>';
  }

  function stroke(extra) {
    return 'fill="none" ' + extra;
  }

  function frame(cls, viewBox, body) {
    return '<svg class="' + cls + '" viewBox="' + viewBox +
      '" aria-hidden="true">' + body + '</svg>';
  }

  // Deterministic seed from a card id: same card, same fold, every render.
  function seedOf(text) {
    var h = 5381;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  // Pick a signed wobble in [-span, span] out of one slice of the seed.
  function wobble(seed, shift, span) {
    var slice = (seed >>> shift) % (span * 2 + 1);
    return slice - span;
  }

  // ---- suit marks ----------------------------------------------------------
  // One glyph per paper colour: circle, diamond, triangle, twin wave.
  var SUIT_SHAPES = {
    circle: function (ink) {
      return '<circle cx="10" cy="10" r="7.4" fill="' + ink + '"/>';
    },
    diamond: function (ink) {
      return facet([[10, 1], [19, 10], [10, 19], [1, 10]], ink);
    },
    triangle: function (ink) {
      return facet([[10, 2.2], [18.8, 18], [1.2, 18]], ink);
    },
    wave: function (ink) {
      var crest = function (y) {
        return '<path d="M1 ' + y + ' Q5.5 ' + (y - 6) + ' 10 ' + y +
          ' T19 ' + y + '" ' + stroke('stroke="' + ink +
          '" stroke-width="3" stroke-linecap="round"') + '/>';
      };
      return crest(8) + crest(15);
    }
  };

  PC.suitSvg = function (color, size) {
    var c = PC.COLORS[color];
    var px = size || 20;
    var draw = SUIT_SHAPES[c.suit] || SUIT_SHAPES.circle;
    return '<svg class="suit" width="' + px + '" height="' + px +
      '" viewBox="0 0 20 20" aria-hidden="true">' + draw(c.ink) + '</svg>';
  };

  // ---- the crane itself ----------------------------------------------------
  // Facets in paint order, back to front. `lift` raises both wings,
  // `dip` drops the tail tip; both come from the card's seed.
  function craneFacets(palette, lift, dip, accents) {
    var ink = palette.ink, soft = palette.soft, deep = palette.deep;
    // Card backs and portraits reuse the fold with their own colourway:
    // accents may repaint tail, near wing, inner fold and beak, and
    // `plain` drops the ink outlines so the bird reads as a flat emblem.
    var a = accents || {};
    var outline = a.plain ? '' :
      'stroke="' + ink + '" stroke-width="1.6" stroke-linejoin="round"';
    var neckEdge = a.plain ? '' :
      'stroke="' + ink + '" stroke-width="1.4" stroke-linejoin="round"';
    return [
      // far wing, mostly in shade behind the body
      facet([[58, 52], [86 + lift, 10 + lift], [70, 56]], deep, 'opacity="0.85"'),
      // tail: two triangles meeting along the lower crease
      facet([[6, 66 + dip], [46, 50], [40, 70]], a.tail || ink),
      facet([[6, 66 + dip], [40, 70], [24, 76]], deep, 'opacity="0.7"'),
      // body diamond, blank side out, tinted facet toward the breast
      facet([[33, 71], [62, 46], [94, 64], [62, 80]], PAPER, outline),
      facet([[62, 46], [94, 64], [62, 80]], a.breast || soft),
      // near wing swept up, with a paler inner fold
      facet([[56, 56], [30 - lift, 12 - lift], [78, 44]], a.wing || ink),
      facet([[56, 56], [30 - lift, 12 - lift], [52, 40]], a.inner || soft),
      // neck rising to a small head and pointed beak
      facet([[88, 62], [104, 32], [109, 35], [96, 66]], PAPER, neckEdge),
      facet([[103, 31], [118, 37], [105, 41]], a.beak || ink),
      '<circle cx="105" cy="34" r="1.8" fill="' + deep + '"/>',
      // the long crease where the body was folded in half
      '<polyline points="33,71 62,62 94,64" ' + stroke(
        'stroke="' + ink + '" stroke-width="1" opacity="0.45"') + '/>'
    ].join('');
  }

  PC.craneSvg = function (color, variant, cls) {
    var palette = PC.COLORS[color] || PC.COLORS.indigo;
    var seed = seedOf(variant || color);
    var body = craneFacets(palette, wobble(seed, 0, 4), wobble(seed, 5, 3));
    return frame(cls || 'crane-art', '0 0 120 92', body);
  };

  // ---- spell art -----------------------------------------------------------
  // Loose sheets riding a gust: three wind strokes and two tumbling scraps,
  // the whole swirl tilted a few degrees by the card's seed.
  PC.spellSvg = function (color, variant, cls) {
    var c = PC.COLORS[color] || PC.COLORS.teal;
    var tilt = wobble(seedOf(variant || color), 2, 6);
    var gust = function (d, paint, width, opacity) {
      return '<path d="' + d + '" ' + stroke('stroke="' + paint +
        '" stroke-width="' + width + '" stroke-linecap="round"' +
        (opacity ? ' opacity="' + opacity + '"' : '')) + '/>';
    };
    var scrap = function (pts, fill) {
      return facet(pts, fill,
        'stroke="' + c.ink + '" stroke-width="1.4" stroke-linejoin="round"');
    };
    var body = '<g transform="rotate(' + tilt + ' 60 46)">' +
      gust('M14 30 Q48 14 84 28 Q104 36 96 48 Q90 57 80 51', c.ink, 4) +
      gust('M10 52 Q44 40 78 50', c.soft, 5) +
      gust('M22 70 Q54 58 92 66', c.ink, 3.4, 0.75) +
      scrap([[88, 16], [104, 10], [100, 26]], c.soft) +
      scrap([[26, 78], [40, 72], [37, 86]], PAPER) +
      '</g>';
    return frame(cls || 'crane-art', '0 0 120 92', body);
  };

  // ---- card back -----------------------------------------------------------
  // Indigo sheet, gilt crane, vermillion seal stamped at the foot.
  // The crane here is a fixed, seedless fold so every back matches.
  var BACK_PALETTE = { ink: '#ecd9a0', soft: '#ecd9a0', deep: '#1a2a4a' };
  var BACK_ACCENTS = {
    plain: true, tail: '#a97b12', breast: PAPER,
    wing: '#ecd9a0', inner: '#ecd9a0', beak: '#b83a26'
  };

  PC.cardBackSvg = function () {
    var body =
      '<rect x="4" y="4" width="92" height="132" rx="9" fill="#2e4470"/>' +
      '<rect x="10" y="10" width="80" height="120" rx="6" ' + stroke(
        'stroke="#ecd9a0" stroke-width="1.6"') + '/>' +
      '<g transform="translate(14,38) scale(0.6)">' +
        craneFacets(BACK_PALETTE, 0, 0, BACK_ACCENTS) +
      '</g>' +
      '<circle cx="50" cy="112" r="9" fill="#b83a26"/>' +
      '<circle cx="50" cy="112" r="5.5" ' + stroke(
        'stroke="' + PAPER + '" stroke-width="1.6"') + '/>';
    return frame('back-art', '0 0 100 140', body);
  };

  // ---- folder portraits ----------------------------------------------------
  // A medallion per player: Master Sora folds on indigo, you on vermillion.
  // Only the ground, ring and wing colours change between the two.
  var PORTRAITS = {
    foe: {
      ground: '#2e4470', ring: '#ecd9a0',
      palette: { ink: '#ecd9a0', soft: '#ecd9a0', deep: '#1a2a4a' },
      accents: { plain: true, breast: PAPER, wing: '#b83a26', inner: '#b83a26', beak: '#b83a26' }
    },
    you: {
      ground: '#b83a26', ring: PAPER,
      palette: { ink: '#ecd9a0', soft: '#ecd9a0', deep: '#7e2413' },
      accents: { plain: true, breast: PAPER, wing: '#1f6f6b', inner: '#1f6f6b', beak: '#a97b12' }
    }
  };

  PC.portraitSvg = function (who) {
    var look = PORTRAITS[who] || PORTRAITS.you;
    var body =
      '<circle cx="40" cy="40" r="38" fill="' + look.ground + '"/>' +
      '<circle cx="40" cy="40" r="33" ' + stroke(
        'stroke="' + look.ring + '" stroke-width="1.6"') + '/>' +
      '<g transform="translate(8,16) scale(0.53)">' +
        craneFacets(look.palette, 0, 0, look.accents) +
      '</g>';
    return frame('portrait-art', '0 0 80 80', body);
  };
})(typeof window !== 'undefined' ? window : globalThis);
