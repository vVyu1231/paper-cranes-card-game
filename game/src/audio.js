// Paper Cranes — sound, synthesised on the fly.
//
// The game ships no audio files. Paper noises are short bursts of filtered
// noise (a rustle is basically that), and every chime is a soft sine tone
// with a quick swell and a long fade, like a fingertip on a tuned glass.
// Each game event is described once in the CUES table at the bottom as a
// little recipe of rustles and notes, so tuning a sound means editing data,
// not code. Everything is best-effort: no AudioContext (old browser, Node
// tests, muted player) simply means silence, never an exception.
(function (global) {
  'use strict';
  var PC = global.PC = global.PC || {};

  var context = null;   // created lazily on the first audible cue
  var master = null;    // shared output gain, keeps overlapping cues polite
  var silenced = false;

  // Pitches used by the cues, named so recipes read like music.
  var NOTE = {
    E3: 164.81, G3: 196.00, C4: 261.63, E4: 329.63, G4: 392.00,
    A4: 440.00, Cs5: 554.37, D5: 587.33, C5: 523.25, E5: 659.25,
    G5: 783.99, A5: 880.00, C6: 1046.50
  };

  // Browsers refuse to start audio before a user gesture, so the context is
  // built on first use and nudged awake whenever it is found suspended.
  function audioContext() {
    if (silenced) return null;
    try {
      if (!context) {
        var Ctor = global.AudioContext || global.webkitAudioContext;
        if (!Ctor) return null;
        context = new Ctor();
        master = context.createGain();
        master.gain.value = 0.9;
        master.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume();
      return context;
    } catch (err) {
      return null;
    }
  }

  // One sheet of paper being handled: white noise through a band-pass
  // filter. Higher centre frequency = crisper, drier paper; lower = a
  // heavier sweep, like a wing beating past.
  function rustle(seconds, centreHz, level, delay) {
    var ac = audioContext();
    if (!ac) return;
    var startAt = ac.currentTime + (delay || 0);
    var frames = Math.max(1, Math.floor(ac.sampleRate * seconds));
    var buffer = ac.createBuffer(1, frames, ac.sampleRate);
    var samples = buffer.getChannelData(0);
    for (var i = 0; i < frames; i++) {
      // Fade the noise itself so the burst has no hard edges.
      samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    var source = ac.createBufferSource();
    source.buffer = buffer;
    var band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = centreHz;
    band.Q.value = 0.8;
    var envelope = ac.createGain();
    envelope.gain.setValueAtTime(level, startAt);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
    source.connect(band);
    band.connect(envelope);
    envelope.connect(master);
    source.start(startAt);
  }

  // One plucked note: sine wave, 15 ms swell, exponential decay.
  function pluck(hz, seconds, level, delay) {
    var ac = audioContext();
    if (!ac) return;
    var startAt = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz;
    var envelope = ac.createGain();
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(level, startAt + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
    osc.connect(envelope);
    envelope.connect(master);
    osc.start(startAt);
    osc.stop(startAt + seconds + 0.05);
  }

  // A run of notes climbing (or falling) at a steady pace, for the
  // win/lose flourishes.
  function arpeggio(names, stepSeconds, level) {
    names.forEach(function (name, index) {
      pluck(NOTE[name], 0.7, level, index * stepSeconds);
    });
  }

  // ---- cue recipes ---------------------------------------------------------
  // Each entry mixes rustles [seconds, centreHz, level] and notes
  // [name, seconds, level, delay]. Keep levels modest: paper is quiet.
  var CUES = {
    flip: function () {           // drawing or selecting a card
      rustle(0.12, 2400, 0.10);
    },
    play: function () {           // a card lands on the table
      rustle(0.18, 1500, 0.14);
      pluck(NOTE.C5, 0.35, 0.08);
    },
    fold: function () {           // a fresh crease is pressed in
      rustle(0.09, 3200, 0.08);
      pluck(NOTE.E5, 0.25, 0.06, 0.05);
    },
    attack: function () {         // wings beat, then the strike
      rustle(0.22, 900, 0.16);
      pluck(NOTE.E4, 0.30, 0.09);
    },
    hurt: function () {           // a low thud with torn edges
      pluck(NOTE.G3, 0.40, 0.12);
      rustle(0.15, 600, 0.10);
    },
    heal: function () {           // two rising notes, mending
      pluck(NOTE.D5, 0.40, 0.07);
      pluck(NOTE.A5, 0.50, 0.06, 0.12);
    },
    turn: function () {           // handing the turn over
      pluck(NOTE.A4, 0.30, 0.06);
      pluck(NOTE.Cs5, 0.35, 0.05, 0.10);
    },
    error: function () {          // that move is not allowed
      pluck(NOTE.E3, 0.25, 0.09);
    },
    win: function () {            // C-major climb over a paper flourish
      arpeggio(['C5', 'E5', 'G5', 'C6'], 0.14, 0.09);
      rustle(0.50, 2000, 0.06);
    },
    lose: function () {           // the same shape, sinking
      arpeggio(['G4', 'E4', 'C4'], 0.18, 0.09);
    }
  };

  PC.audio = {
    isMuted: function () { return silenced; },
    toggleMute: function () {
      silenced = !silenced;
      // Unmuting is itself a user gesture: a good moment to wake the
      // context so the next cue is not swallowed by a suspended state.
      if (!silenced) audioContext();
      return silenced;
    }
  };

  // Expose every cue as a same-named method: PC.audio.flip(), .win(), ...
  Object.keys(CUES).forEach(function (name) {
    PC.audio[name] = CUES[name];
  });
})(typeof window !== 'undefined' ? window : globalThis);
