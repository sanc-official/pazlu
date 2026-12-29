(function (root) {
  'use strict';

  // Pure Web Audio API synthesizer for "しおだま"
  // - Original 8-bar pentatonic marimba/xylophone BGM + gentle wave noise
  // - Smooth 1.2x pinch tempo acceleration when either player nears the ceiling
  // - Synthesized sound effects (move, swap, pop w/ chain semitone climb, tideFlip, damage, swell, offset, win, lose)
  // - Separate BGM / SE mute toggles persisted in localStorage

  var STORAGE_KEY_BGM = 'shiodama_bgm_muted';
  var STORAGE_KEY_SE = 'shiodama_se_muted';

  // Pentatonic scale MIDI notes (C major pentatonic: C, D, E, G, A)
  // 8 bars x 8 eighth-notes = 64 steps, original cheerful coastal workshop melody
  var MELODY_STEPS = [
    // Bar 1
    72, 0, 76, 79, 76, 0, 74, 72,
    // Bar 2
    74, 0, 76, 79, 81, 0, 79, 0,
    // Bar 3
    84, 0, 81, 79, 76, 0, 79, 76,
    // Bar 4
    74, 72, 74, 76, 74, 0, 0, 0,
    // Bar 5
    72, 0, 74, 76, 79, 0, 81, 79,
    // Bar 6
    84, 0, 81, 79, 81, 0, 84, 0,
    // Bar 7
    86, 0, 84, 81, 79, 0, 76, 74,
    // Bar 8
    72, 76, 79, 76, 72, 0, 0, 0
  ];

  // Warm marimba bass accompaniment (64 eighth-note steps)
  var BASS_STEPS = [
    48, 0, 0, 55, 48, 0, 55, 0,
    50, 0, 0, 57, 50, 0, 55, 0,
    52, 0, 0, 59, 57, 0, 55, 0,
    50, 0, 55, 0, 55, 0, 50, 0,
    48, 0, 0, 55, 52, 0, 55, 0,
    57, 0, 0, 60, 55, 0, 57, 0,
    50, 0, 57, 0, 55, 0, 52, 0,
    48, 0, 55, 0, 48, 0, 0, 0
  ];

  // Subtle harmony chime on pinch mode (active when tempoMultiplier > 1)
  var PINCH_ACCENT_STEPS = [
    0, 84, 0, 88, 0, 84, 0, 86,
    0, 86, 0, 88, 0, 91, 0, 88,
    0, 91, 0, 88, 0, 84, 0, 86,
    0, 84, 0, 86, 0, 88, 0, 86,
    0, 84, 0, 86, 0, 88, 0, 91,
    0, 93, 0, 91, 0, 88, 0, 91,
    0, 93, 0, 91, 0, 88, 0, 86,
    0, 84, 0, 88, 0, 84, 0, 0
  ];

  var BASE_BPM = 122;
  var PINCH_TEMPO_MULT = 1.2;

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function loadBool(key) {
    try {
      return window.localStorage.getItem(key) === '1';
    } catch (_) {
      return false;
    }
  }

  function saveBool(key, val) {
    try {
      window.localStorage.setItem(key, val ? '1' : '0');
    } catch (_) {}
  }

  function createAudioManager() {
    var ctx = null;
    var masterGain = null;
    var bgmGain = null;
    var seGain = null;
    var waveNode = null;
    var waveGain = null;
    var waveLfo = null;
    var noiseBuffer = null;

    var unlocked = false;
    var bgmMuted = loadBool(STORAGE_KEY_BGM);
    var seMuted = loadBool(STORAGE_KEY_SE);

    var bgmPlaying = false;
    var bgmPaused = false;
    var pinchMode = false;
    var currentTempoMult = 1.0;

    var stepIndex = 0;
    var nextNoteTime = 0;
    var schedulerTimer = null;

    function ensureContext() {
      if (ctx) return ctx;
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(ctx.destination);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : 0.42;
      bgmGain.connect(masterGain);

      seGain = ctx.createGain();
      seGain.gain.value = seMuted ? 0 : 0.62;
      seGain.connect(masterGain);

      // Create reusable 2-second white noise buffer for ocean surf & percussive hits
      var sampleRate = ctx.sampleRate;
      noiseBuffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      setupOceanWaveBed();
      return ctx;
    }

    function setupOceanWaveBed() {
      if (!ctx || !noiseBuffer || waveNode) return;
      waveNode = ctx.createBufferSource();
      waveNode.buffer = noiseBuffer;
      waveNode.loop = true;

      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      filter.Q.value = 0.7;

      waveGain = ctx.createGain();
      waveGain.gain.value = 0;

      // Slow surf swell modulation
      waveLfo = ctx.createOscillator();
      waveLfo.type = 'sine';
      waveLfo.frequency.value = 0.14;
      var lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 95;
      waveLfo.connect(lfoDepth);
      lfoDepth.connect(filter.frequency);

      waveNode.connect(filter);
      filter.connect(waveGain);
      waveGain.connect(bgmGain);

      waveNode.start();
      waveLfo.start();
    }

    function updateWaveBedLevel() {
      if (!ctx || !waveGain) return;
      var now = ctx.currentTime;
      var target = (bgmPlaying && !bgmPaused && !bgmMuted) ? (pinchMode ? 0.11 : 0.08) : 0;
      waveGain.gain.cancelScheduledValues(now);
      waveGain.gain.setTargetAtTime(target, now, 0.12);
    }

    function unlock() {
      var c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') {
        c.resume().catch(function () {});
      }
      unlocked = true;
      if (bgmPlaying && !bgmPaused) {
        startScheduler();
        updateWaveBedLevel();
      }
    }

    // Marimba / xylophone voice
    function playMarimba(time, freq, duration, volume, detuneCents) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var overtone = ctx.createOscillator();
      var gain = ctx.createGain();
      var overGain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      if (detuneCents) osc.detune.setValueAtTime(detuneCents, time);

      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 4, time); // wooden bar 4th harmonic

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

      overGain.gain.setValueAtTime(0.0001, time);
      overGain.gain.linearRampToValueAtTime(volume * 0.22, time + 0.005);
      overGain.gain.exponentialRampToValueAtTime(0.0005, time + Math.min(0.06, duration * 0.4));

      osc.connect(gain);
      overtone.connect(overGain);
      overGain.connect(gain);
      gain.connect(bgmGain);

      osc.start(time);
      overtone.start(time);
      osc.stop(time + duration + 0.02);
      overtone.stop(time + duration + 0.02);
    }

    // Soft rhythmic woodblock pulse (intensifies in pinch mode)
    function playWoodTick(time, accent, isPinch) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      var baseF = accent ? (isPinch ? 980 : 780) : (isPinch ? 620 : 520);
      osc.frequency.setValueAtTime(baseF, time);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.65, time + 0.035);

      var vol = accent ? (isPinch ? 0.14 : 0.08) : (isPinch ? 0.08 : 0.035);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.045);

      osc.connect(gain);
      gain.connect(bgmGain);
      osc.start(time);
      osc.stop(time + 0.055);
    }

    function scheduleStep(step, time) {
      if (bgmMuted || !bgmPlaying || bgmPaused) return;
      var stepDur = 60 / (BASE_BPM * currentTempoMult) / 2; // eighth note duration

      var mel = MELODY_STEPS[step];
      if (mel > 0) {
        playMarimba(time, midiToFreq(mel), stepDur * 1.45, 0.24, 0);
      }

      var bass = BASS_STEPS[step];
      if (bass > 0) {
        playMarimba(time, midiToFreq(bass), stepDur * 1.9, 0.22, -3);
      }

      // On pinch mode: add sparkling high urgent pulse + punchier beat
      if (pinchMode) {
        var acc = PINCH_ACCENT_STEPS[step];
        if (acc > 0) {
          playMarimba(time, midiToFreq(acc), stepDur * 0.75, 0.1, 4);
        }
        playWoodTick(time, step % 2 === 0, true);
      } else if (step % 2 === 0) {
        playWoodTick(time, step % 4 === 0, false);
      }
    }

    function schedulerTick() {
      if (!ctx || !bgmPlaying || bgmPaused || ctx.state !== 'running') return;
      var lookAhead = 0.14;
      while (nextNoteTime < ctx.currentTime + lookAhead) {
        scheduleStep(stepIndex, nextNoteTime);
        var stepDur = 60 / (BASE_BPM * currentTempoMult) / 2;
        nextNoteTime += stepDur;
        stepIndex = (stepIndex + 1) % MELODY_STEPS.length;
      }
    }

    function startScheduler() {
      if (!ctx) return;
      if (schedulerTimer !== null) return;
      nextNoteTime = ctx.currentTime + 0.04;
      schedulerTimer = window.setInterval(schedulerTick, 35);
    }

    function stopScheduler() {
      if (schedulerTimer !== null) {
        window.clearInterval(schedulerTimer);
        schedulerTimer = null;
      }
    }

    function startBgm() {
      bgmPlaying = true;
      bgmPaused = false;
      stepIndex = 0;
      if (unlocked && ctx) {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(function () {});
        }
        startScheduler();
        updateWaveBedLevel();
      }
    }

    function stopBgm() {
      bgmPlaying = false;
      bgmPaused = false;
      stopScheduler();
      updateWaveBedLevel();
    }

    function setBgmPaused(paused) {
      bgmPaused = Boolean(paused);
      if (bgmPaused) {
        stopScheduler();
      } else if (bgmPlaying && unlocked && ctx) {
        startScheduler();
      }
      updateWaveBedLevel();
    }

    function setPinch(isPinch) {
      var next = Boolean(isPinch);
      if (pinchMode === next) return;
      pinchMode = next;
      currentTempoMult = pinchMode ? PINCH_TEMPO_MULT : 1.0;
      updateWaveBedLevel();
    }

    function setBgmMuted(muted) {
      bgmMuted = Boolean(muted);
      saveBool(STORAGE_KEY_BGM, bgmMuted);
      if (ctx && bgmGain) {
        bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : 0.42, ctx.currentTime, 0.04);
      }
      updateWaveBedLevel();
    }

    function setSeMuted(muted) {
      seMuted = Boolean(muted);
      saveBool(STORAGE_KEY_SE, seMuted);
      if (ctx && seGain) {
        seGain.gain.setTargetAtTime(seMuted ? 0 : 0.62, ctx.currentTime, 0.02);
      }
    }

    // ==================== Sound Effects ====================
    function canPlaySe() {
      if (seMuted || !unlocked) return false;
      var c = ensureContext();
      return Boolean(c && c.state === 'running');
    }

    function playTone(freqStart, freqEnd, duration, type, vol, delay) {
      if (!canPlaySe()) return;
      var t = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + duration);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol || 0.25, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
      osc.connect(g);
      g.connect(seGain);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    function playNoiseBurst(duration, cutoff, vol, delay) {
      if (!canPlaySe() || !noiseBuffer) return;
      var t = ctx.currentTime + (delay || 0);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(cutoff || 900, t);
      filter.Q.value = 1.2;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol || 0.22, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(filter);
      filter.connect(g);
      g.connect(seGain);
      src.start(t);
      src.stop(t + duration + 0.02);
    }

    function playMove() {
      playTone(540, 620, 0.032, 'triangle', 0.12, 0);
    }

    function playSwap() {
      playTone(390, 580, 0.055, 'sine', 0.18, 0);
      playTone(520, 660, 0.045, 'triangle', 0.12, 0.025);
    }

    // Pop chime: raises 1 semitone per chain step (+ slight climb per stone index)
    function playPop(chain, stoneIndex) {
      var c = Math.max(1, chain || 1);
      var idx = Math.max(0, stoneIndex || 0);
      var semitoneOffset = (c - 1) + Math.min(idx, 6) * 0.5;
      var baseMidi = 72 + semitoneOffset;
      var freq = midiToFreq(baseMidi);
      playTone(freq, freq * 1.18, 0.13, 'triangle', 0.26, 0);
      playTone(freq * 2, freq * 2.04, 0.09, 'sine', 0.12, 0.01);
    }

    function playTideFlip() {
      var notes = [60, 64, 67, 72, 76, 79];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] + 2), 0.18, 'sine', 0.2, i * 0.045);
      }
      playNoiseBurst(0.32, 650, 0.18, 0);
    }

    function playDamage() {
      // Punchy impact thud + comic crunch
      playTone(170, 52, 0.19, 'sawtooth', 0.28, 0);
      playTone(280, 110, 0.12, 'square', 0.14, 0.02);
      playNoiseBurst(0.16, 480, 0.25, 0);
    }

    function playSwell() {
      playTone(115, 68, 0.28, 'sine', 0.28, 0);
      playNoiseBurst(0.28, 320, 0.2, 0.02);
    }

    function playOffset() {
      playTone(880, 1175, 0.1, 'triangle', 0.2, 0);
      playTone(1318, 1568, 0.12, 'sine', 0.16, 0.045);
    }

    function playCountdown(isGo) {
      if (isGo) {
        playTone(880, 1046, 0.2, 'triangle', 0.26, 0);
      } else {
        playTone(523, 523, 0.09, 'triangle', 0.18, 0);
      }
    }

    function playWin() {
      var fanfare = [72, 76, 79, 84];
      for (var i = 0; i < fanfare.length; i++) {
        playTone(midiToFreq(fanfare[i]), midiToFreq(fanfare[i]), i === 3 ? 0.45 : 0.14, 'triangle', 0.26, i * 0.11);
      }
    }

    function playLose() {
      var notes = [69, 67, 64, 60];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] - 1), i === 3 ? 0.42 : 0.14, 'triangle', 0.22, i * 0.12);
      }
    }

    return {
      unlock: unlock,
      startBgm: startBgm,
      stopBgm: stopBgm,
      setBgmPaused: setBgmPaused,
      setPinch: setPinch,
      isBgmMuted: function () { return bgmMuted; },
      isSeMuted: function () { return seMuted; },
      setBgmMuted: setBgmMuted,
      setSeMuted: setSeMuted,
      isPinch: function () { return pinchMode; },
      getTempoMultiplier: function () { return currentTempoMult; },
      getState: function () {
        return {
          unlocked: unlocked,
          bgmPlaying: bgmPlaying,
          bgmPaused: bgmPaused,
          bgmMuted: bgmMuted,
          seMuted: seMuted,
          pinchMode: pinchMode,
          tempoMultiplier: currentTempoMult,
          contextState: ctx ? ctx.state : 'uninitialized'
        };
      },
      playMove: playMove,
      playSwap: playSwap,
      playPop: playPop,
      playTideFlip: playTideFlip,
      playDamage: playDamage,
      playSwell: playSwell,
      playOffset: playOffset,
      playCountdown: playCountdown,
      playWin: playWin,
      playLose: playLose
    };
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.Audio = {
    createAudioManager: createAudioManager
  };
})(window);
