(function (root) {
  'use strict';

  // Pure Web Audio API Spatial Synthesizer for "しおだま"
  // - Algorithmic stereo convolution reverb + stereo ping-pong delay for genuine puzzle-game depth
  // - 16-bar (128 eighth-note steps) A/B structured BGM with 6 layered stereo parts
  // - Dedicated modes: 'battle' (coastal upbeat), 'boss' (storm finale), 'lobby' (chill workshop), 'ending' (warm epilogue)
  // - Crisp tactile puzzle movement SE (move, swap slide+click, landing thump, manual raise lift)
  // - Multi-layered crystal-pop clearing SE (bubble snap + glass bell harmonics + stereo sparkle + chain harmony)

  var STORAGE_KEY_BGM = 'shiodama_bgm_muted';
  var STORAGE_KEY_SE = 'shiodama_se_muted';

  // =========================================================================
  // 16-Bar (128 eighth-note steps) Original Battle Theme (A Section + B Chorus)
  // =========================================================================
  var BATTLE_MELODY = [
    // --- A Section (Bars 1-8): Bright coastal puzzle motif ---
    // Bar 1 (Cmaj7)
    72, 0, 76, 79, 76, 79, 84, 0,
    // Bar 2 (G/B)
    83, 0, 79, 76, 74, 76, 79, 0,
    // Bar 3 (Am7)
    81, 0, 79, 76, 72, 76, 79, 81,
    // Bar 4 (Em7 -> G)
    79, 76, 74, 71, 74, 0, 79, 0,
    // Bar 5 (Fmaj7)
    77, 0, 76, 77, 81, 0, 84, 81,
    // Bar 6 (C/E)
    79, 0, 76, 79, 84, 0, 79, 0,
    // Bar 7 (Dm7)
    81, 0, 79, 77, 74, 77, 79, 81,
    // Bar 8 (G7)
    79, 0, 76, 74, 79, 0, 83, 0,

    // --- B Section / Chorus (Bars 9-16): Soaring upbeat puzzle hook ---
    // Bar 9 (Fmaj7)
    84, 0, 81, 84, 86, 0, 84, 81,
    // Bar 10 (G7)
    83, 0, 79, 83, 86, 0, 83, 0,
    // Bar 11 (Em7)
    88, 0, 86, 83, 79, 83, 86, 83,
    // Bar 12 (Am7)
    84, 0, 81, 79, 76, 0, 81, 0,
    // Bar 13 (Dm7)
    86, 0, 84, 81, 77, 81, 84, 86,
    // Bar 14 (G9)
    83, 0, 86, 88, 86, 83, 79, 83,
    // Bar 15 (Cmaj7 -> Am7)
    84, 0, 88, 86, 84, 81, 79, 76,
    // Bar 16 (Dm7 -> G7 turnaround)
    77, 79, 81, 83, 84, 0, 79, 0
  ];

  var BATTLE_CHORDS = [
    [60, 64, 67, 71], // Bar 1: Cmaj7
    [59, 62, 67, 71], // Bar 2: G/B
    [57, 60, 64, 67], // Bar 3: Am7
    [55, 59, 62, 67], // Bar 4: G
    [53, 57, 60, 64], // Bar 5: Fmaj7
    [52, 55, 60, 64], // Bar 6: C/E
    [50, 53, 57, 60], // Bar 7: Dm7
    [55, 59, 62, 65], // Bar 8: G7
    [53, 57, 60, 64], // Bar 9: Fmaj7
    [55, 59, 62, 65], // Bar 10: G7
    [52, 55, 59, 62], // Bar 11: Em7
    [57, 60, 64, 67], // Bar 12: Am7
    [50, 53, 57, 60], // Bar 13: Dm7
    [55, 59, 62, 69], // Bar 14: G9
    [60, 64, 67, 71], // Bar 15: Cmaj7
    [55, 60, 62, 67]  // Bar 16: G7sus4
  ];

  var BATTLE_BASS = [
    48, 0, 55, 0, 48, 0, 52, 55,
    47, 0, 55, 0, 47, 0, 50, 55,
    45, 0, 52, 0, 45, 0, 48, 52,
    43, 0, 50, 0, 43, 47, 50, 55,
    41, 0, 48, 0, 41, 0, 45, 48,
    40, 0, 48, 0, 40, 0, 43, 48,
    38, 0, 45, 0, 38, 0, 41, 45,
    43, 0, 50, 0, 43, 47, 50, 53,
    41, 0, 48, 0, 45, 0, 48, 53,
    43, 0, 50, 0, 47, 0, 50, 55,
    40, 0, 47, 0, 43, 0, 47, 52,
    45, 0, 52, 0, 48, 0, 52, 55,
    38, 0, 45, 0, 41, 0, 45, 50,
    43, 0, 50, 0, 47, 50, 55, 50,
    48, 0, 55, 0, 45, 0, 52, 0,
    38, 0, 43, 0, 43, 47, 50, 55
  ];

  // Sparkling stereo arpeggio pattern indices into active bar chord
  var ARP_PATTERN = [0, 2, 1, 3, 2, 3, 1, 2];

  // =========================================================================
  // 16-Bar Boss Battle Theme (Story Stage 5: Storm Bird Garan — Energetic A-minor)
  // =========================================================================
  var BOSS_MELODY = [
    69, 0, 72, 76, 79, 0, 76, 72,
    74, 0, 76, 74, 72, 71, 69, 0,
    76, 0, 79, 81, 83, 0, 81, 79,
    76, 74, 72, 71, 76, 0, 71, 0,
    77, 0, 76, 77, 81, 0, 84, 81,
    79, 0, 76, 79, 83, 0, 79, 0,
    81, 0, 79, 77, 76, 74, 72, 74,
    76, 0, 79, 83, 81, 0, 76, 0,
    81, 0, 84, 88, 86, 0, 84, 81,
    83, 0, 79, 83, 86, 0, 83, 0,
    84, 0, 81, 79, 77, 81, 84, 81,
    79, 0, 76, 79, 83, 0, 76, 0,
    86, 0, 84, 81, 83, 0, 79, 76,
    81, 0, 79, 76, 74, 76, 79, 81,
    83, 0, 86, 88, 83, 0, 79, 76,
    81, 79, 76, 72, 69, 0, 0, 0
  ];

  var BOSS_CHORDS = [
    [57, 60, 64, 67], // Am7
    [55, 59, 62, 67], // G
    [53, 57, 60, 64], // Fmaj7
    [52, 56, 59, 64], // E7
    [53, 57, 60, 64], // Fmaj7
    [55, 59, 62, 67], // G
    [50, 53, 57, 60], // Dm7
    [52, 56, 59, 64], // E7
    [57, 60, 64, 69], // Am
    [55, 59, 62, 67], // G
    [53, 57, 60, 64], // Fmaj7
    [52, 55, 59, 64], // Em
    [50, 53, 57, 62], // Dm
    [57, 60, 64, 67], // Am7
    [52, 56, 59, 64], // E7
    [57, 60, 64, 67]  // Am7
  ];

  var BOSS_BASS = [
    45, 45, 52, 0, 45, 0, 48, 52,
    43, 43, 50, 0, 43, 0, 47, 50,
    41, 41, 48, 0, 41, 0, 45, 48,
    40, 40, 47, 0, 40, 44, 47, 52,
    41, 41, 48, 0, 41, 0, 45, 48,
    43, 43, 50, 0, 43, 0, 47, 50,
    38, 38, 45, 0, 38, 0, 41, 45,
    40, 40, 47, 0, 40, 44, 47, 52,
    45, 45, 52, 45, 55, 0, 52, 48,
    43, 43, 50, 43, 55, 0, 50, 47,
    41, 41, 48, 41, 53, 0, 48, 45,
    40, 40, 47, 40, 52, 0, 47, 44,
    38, 38, 45, 38, 50, 0, 45, 41,
    45, 45, 52, 45, 48, 0, 52, 55,
    40, 40, 47, 40, 52, 47, 44, 40,
    45, 0, 52, 0, 45, 0, 52, 0
  ];

  // =========================================================================
  // 8-Bar Warm Ending Theme (Music Box + Harp + Warm Pad)
  // =========================================================================
  var ENDING_MELODY = [
    72, 0, 76, 0, 79, 0, 84, 0,
    83, 0, 79, 0, 76, 0, 74, 0,
    77, 0, 81, 0, 84, 0, 81, 0,
    79, 0, 76, 74, 72, 0, 0, 0,
    84, 0, 86, 0, 88, 0, 84, 0,
    81, 0, 84, 0, 79, 0, 76, 0,
    77, 0, 79, 0, 81, 0, 83, 0,
    84, 0, 0, 79, 84, 0, 0, 0
  ];

  var ENDING_CHORDS = [
    [60, 64, 67, 71], // Cmaj7
    [59, 62, 67, 71], // G/B
    [53, 57, 60, 64], // Fmaj7
    [60, 64, 67, 72], // C
    [57, 60, 64, 67], // Am7
    [52, 55, 59, 64], // Em7
    [50, 53, 57, 60], // Dm7
    [60, 64, 67, 71]  // Cmaj7
  ];

  var BASE_BPM_BY_MODE = {
    battle: 128,
    boss: 136,
    lobby: 112,
    ending: 96
  };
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
    var compressor = null;
    var masterGain = null;
    var bgmGain = null;
    var seGain = null;
    var reverbNode = null;
    var reverbSendBgm = null;
    var reverbSendSe = null;
    var delaySendBgm = null;
    var delaySendSe = null;
    var analyser = null;
    var analyserBuf = null;
    var waveNodeL = null;
    var waveNodeR = null;
    var waveGain = null;
    var noiseBuffer = null;
    var iosBufferUnlocked = false;

    var unlocked = false;
    var bgmMuted = loadBool(STORAGE_KEY_BGM);
    var seMuted = loadBool(STORAGE_KEY_SE);

    var bgmPlaying = false;
    var bgmPaused = false;
    var bgmMode = 'battle';
    var pinchMode = false;
    var currentTempoMult = 1.0;

    var stepIndex = 0;
    var nextNoteTime = 0;
    var schedulerTimer = null;
    var notesScheduled = 0;

    // Rate limiters so simultaneous drops/swipes stay crisp and never muddy
    var lastLandSeTime = 0;
    var lastMoveSeTime = 0;
    var lastRiseSeTime = 0;
    var lastSwapComboTime = 0;
    var swapComboStep = 0;

    function createStereoPanner(panVal) {
      if (ctx && typeof ctx.createStereoPanner === 'function') {
        var p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, panVal || 0));
        return p;
      }
      var dummy = ctx.createGain();
      dummy.gain.value = 1;
      return dummy;
    }

    // Algorithmic lush coastal-hall stereo Impulse Response (zero external audio files)
    function buildStereoReverbImpulse(c, seconds, decay) {
      var rate = c.sampleRate;
      var length = Math.floor(rate * seconds);
      var impulse = c.createBuffer(2, length, rate);
      for (var ch = 0; ch < 2; ch++) {
        var data = impulse.getChannelData(ch);
        var prev = 0;
        for (var i = 0; i < length; i++) {
          var t = i / length;
          // Early reflections burst + smooth warm low-passed reverb tail
          var env = Math.pow(1 - t, decay);
          var early = (i < rate * 0.045 && (i % Math.floor(rate * (ch === 0 ? 0.011 : 0.013)) < 16)) ? 0.35 : 0;
          var white = Math.random() * 2 - 1;
          // Gentle one-pole lowpass so tail sounds silky, never harsh
          prev = prev * 0.62 + white * 0.38;
          data[i] = (prev * env + early * (1 - t * 4) * 0.3) * 0.55;
        }
      }
      return impulse;
    }

    function ensureContext() {
      if (ctx) return ctx;
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      ctx = new AudioCtx();

      // Master compressor + limiter stage for rich, loud, distortion-free playback
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -13;
      compressor.knee.value = 14;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.96;

      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserBuf = new Float32Array(analyser.fftSize);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : 0.80;

      seGain = ctx.createGain();
      seGain.gain.value = seMuted ? 0 : 0.88;

      // ---- Spatial Reverb Send Bus ----
      reverbNode = ctx.createConvolver();
      reverbNode.buffer = buildStereoReverbImpulse(ctx, 1.45, 2.7);
      var reverbFilter = ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 3800;
      var reverbReturn = ctx.createGain();
      reverbReturn.gain.value = 0.55;

      reverbSendBgm = ctx.createGain();
      reverbSendBgm.gain.value = 0.36;
      reverbSendSe = ctx.createGain();
      reverbSendSe.gain.value = 0.22;

      reverbSendBgm.connect(reverbNode);
      reverbSendSe.connect(reverbNode);
      reverbNode.connect(reverbFilter);
      reverbFilter.connect(reverbReturn);
      reverbReturn.connect(compressor);

      // ---- Stereo Ping-Pong Delay Send Bus (creates deep puzzle-game shimmer) ----
      var delayL = ctx.createDelay(1.0);
      var delayR = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.175;
      delayR.delayTime.value = 0.262;
      var fbL = ctx.createGain();
      var fbR = ctx.createGain();
      fbL.gain.value = 0.26;
      fbR.gain.value = 0.26;
      var delayLp = ctx.createBiquadFilter();
      delayLp.type = 'lowpass';
      delayLp.frequency.value = 2400;
      var panDelayL = createStereoPanner(-0.68);
      var panDelayR = createStereoPanner(0.68);
      var delayReturn = ctx.createGain();
      delayReturn.gain.value = 0.42;

      delaySendBgm = ctx.createGain();
      delaySendBgm.gain.value = 0.30;
      delaySendSe = ctx.createGain();
      delaySendSe.gain.value = 0.22;

      delaySendBgm.connect(delayLp);
      delaySendSe.connect(delayLp);
      delayLp.connect(delayL);
      delayL.connect(panDelayL);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(panDelayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      panDelayL.connect(delayReturn);
      panDelayR.connect(delayReturn);
      delayReturn.connect(compressor);

      // Dry connections
      bgmGain.connect(compressor);
      seGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      // Shared white noise buffer
      var sampleRate = ctx.sampleRate;
      noiseBuffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      setupStereoOceanWaveBed();
      return ctx;
    }

    // Gentle stereo coastal ambience breathing beneath the music
    function setupStereoOceanWaveBed() {
      if (!ctx || !noiseBuffer || waveNodeL) return;
      waveGain = ctx.createGain();
      waveGain.gain.value = 0;
      waveGain.connect(bgmGain);

      function buildChannel(panVal, lfoFreq, baseCutoff) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;

        var filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = baseCutoff;
        filter.Q.value = 0.5;

        var lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = lfoFreq;
        var depth = ctx.createGain();
        depth.gain.value = 120;
        lfo.connect(depth);
        depth.connect(filter.frequency);

        var pan = createStereoPanner(panVal);
        src.connect(filter);
        filter.connect(pan);
        pan.connect(waveGain);
        src.start();
        lfo.start();
        return src;
      }

      waveNodeL = buildChannel(-0.55, 0.14, 290);
      waveNodeR = buildChannel(0.55, 0.17, 330);
    }

    function updateWaveBedLevel() {
      if (!ctx || !waveGain) return;
      var now = ctx.currentTime;
      var target = 0;
      if (bgmPlaying && !bgmPaused && !bgmMuted) {
        target = bgmMode === 'lobby' || bgmMode === 'ending' ? 0.055 : 0.038;
      }
      waveGain.gain.cancelScheduledValues(now);
      waveGain.gain.setTargetAtTime(target, now, 0.14);
    }

    function kickSchedulerIfReady() {
      if (!ctx || ctx.state !== 'running') return;
      if (bgmPlaying && !bgmPaused) {
        startScheduler();
        schedulerTick();
        updateWaveBedLevel();
      }
    }

    function unlock() {
      var c = ensureContext();
      if (!c) return;
      unlocked = true;

      if (!iosBufferUnlocked) {
        try {
          var silentBuf = c.createBuffer(1, 1, 22050);
          var src = c.createBufferSource();
          src.buffer = silentBuf;
          src.connect(c.destination);
          src.start(0);
          iosBufferUnlocked = true;
        } catch (_) {}
      }

      if (c.state !== 'running') {
        try {
          var p = c.resume();
          if (p && typeof p.then === 'function') {
            p.then(function () {
              kickSchedulerIfReady();
            }).catch(function () {});
          }
        } catch (_) {}
      } else {
        kickSchedulerIfReady();
      }
    }

    // =========================================================================
    // Spatial BGM Voices
    // =========================================================================

    // Layered coastal marimba + crystal bell lead (rich, clear, spacious)
    function playLeadVoice(time, freq, duration, volume, panVal, isBell) {
      if (!ctx || !bgmGain) return;
      var pan = createStereoPanner(panVal || 0.06);
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isBell ? 5200 : 3400, time);
      filter.frequency.exponentialRampToValueAtTime(isBell ? 2200 : 1250, time + duration);

      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(volume, time + 0.008);
      env.gain.exponentialRampToValueAtTime(volume * 0.52, time + Math.min(0.08, duration * 0.42));
      env.gain.exponentialRampToValueAtTime(0.0008, time + duration);

      // Fundamental warm triangle
      var osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, time);
      var g1 = ctx.createGain();
      g1.gain.value = 0.72;

      // Presence overtone (soft square or octave sine shimmer)
      var osc2 = ctx.createOscillator();
      osc2.type = isBell ? 'sine' : 'square';
      osc2.frequency.setValueAtTime(isBell ? freq * 2 : freq, time);
      osc2.detune.setValueAtTime(isBell ? 4 : 5, time);
      var g2 = ctx.createGain();
      g2.gain.value = isBell ? 0.34 : 0.18;

      // Crisp woody mallet / crystal chime transient
      var osc3 = ctx.createOscillator();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(freq * (isBell ? 3.0 : 4.0), time);
      var g3 = ctx.createGain();
      g3.gain.setValueAtTime(0.22, time);
      g3.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

      osc1.connect(g1);
      osc2.connect(g2);
      osc3.connect(g3);
      g1.connect(filter);
      g2.connect(filter);
      g3.connect(filter);
      filter.connect(env);
      env.connect(pan);
      pan.connect(bgmGain);

      if (reverbSendBgm && !bgmMuted) {
        var rSend = ctx.createGain();
        rSend.gain.value = isBell ? 0.55 : 0.32;
        pan.connect(rSend);
        rSend.connect(reverbSendBgm);
      }
      if (delaySendBgm && !bgmMuted) {
        var dSend = ctx.createGain();
        dSend.gain.value = isBell ? 0.42 : 0.25;
        pan.connect(dSend);
        dSend.connect(delaySendBgm);
      }

      osc1.start(time);
      osc2.start(time);
      osc3.start(time);
      osc1.stop(time + duration + 0.03);
      osc2.stop(time + duration + 0.03);
      osc3.stop(time + 0.06);
    }

    // Sparkling water-drop stereo arpeggio pluck (adds depth & motion)
    function playArpVoice(time, freq, duration, volume, panVal) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var oscHi = ctx.createOscillator();
      var env = ctx.createGain();
      var pan = createStereoPanner(panVal);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      oscHi.type = 'triangle';
      oscHi.frequency.setValueAtTime(freq * 2, time);

      var gHi = ctx.createGain();
      gHi.gain.value = 0.24;

      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(volume, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0008, time + duration);

      osc.connect(env);
      oscHi.connect(gHi);
      gHi.connect(env);
      env.connect(pan);
      pan.connect(bgmGain);

      if (delaySendBgm && !bgmMuted) {
        var dSend = ctx.createGain();
        dSend.gain.value = 0.46;
        pan.connect(dSend);
        dSend.connect(delaySendBgm);
      }
      if (reverbSendBgm && !bgmMuted) {
        var rSend = ctx.createGain();
        rSend.gain.value = 0.38;
        pan.connect(rSend);
        rSend.connect(reverbSendBgm);
      }

      osc.start(time);
      oscHi.start(time);
      osc.stop(time + duration + 0.02);
      oscHi.stop(time + duration + 0.02);
    }

    // Warm stereo Rhodes / electric piano pad chord
    function playPadChord(time, midis, duration, volume, softAttack) {
      if (!ctx || !bgmGain) return;
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(softAttack ? 1500 : 1900, time);
      filter.frequency.exponentialRampToValueAtTime(920, time + duration);

      var env = ctx.createGain();
      var atk = softAttack ? 0.08 : 0.014;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(volume, time + atk);
      env.gain.setValueAtTime(volume * 0.78, time + duration * 0.6);
      env.gain.exponentialRampToValueAtTime(0.0008, time + duration);

      filter.connect(env);
      env.connect(bgmGain);
      if (reverbSendBgm && !bgmMuted) {
        var rSend = ctx.createGain();
        rSend.gain.value = 0.48;
        env.connect(rSend);
        rSend.connect(reverbSendBgm);
      }

      for (var i = 0; i < midis.length; i++) {
        var osc = ctx.createOscillator();
        var panVal = midis.length > 1 ? ((i / (midis.length - 1)) * 0.7 - 0.35) : 0;
        var pan = createStereoPanner(panVal);
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(midiToFreq(midis[i]), time);
        osc.detune.setValueAtTime((i - 1.5) * 3.5, time);
        osc.connect(pan);
        pan.connect(filter);
        osc.start(time);
        osc.stop(time + duration + 0.04);
      }
    }

    // Punchy warm bassline
    function playBassVoice(time, freq, duration, volume) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var sub = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(680, time);
      filter.frequency.exponentialRampToValueAtTime(240, time + duration);

      var gOsc = ctx.createGain();
      gOsc.gain.value = 0.32;
      var gSub = ctx.createGain();
      gSub.gain.value = 0.92;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

      osc.connect(gOsc);
      sub.connect(gSub);
      gOsc.connect(filter);
      gSub.connect(filter);
      filter.connect(gain);
      gain.connect(bgmGain);

      osc.start(time);
      sub.start(time);
      osc.stop(time + duration + 0.02);
      sub.stop(time + duration + 0.02);
    }

    // Tight acoustic-electronic kick
    function playKick(time, volume) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(148, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
      osc.connect(gain);
      gain.connect(bgmGain);
      osc.start(time);
      osc.stop(time + 0.16);
    }

    // Crisp stereo percussion (snare / shaker / hi-hat)
    function playPerc(time, kind, volume, panVal) {
      if (!ctx || !bgmGain || !noiseBuffer) return;
      var pan = createStereoPanner(panVal || 0);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      var dur = 0.04;

      if (kind === 'snare') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2100, time);
        filter.Q.value = 0.85;
        dur = 0.10;
        // Snare tonal snap body
        var body = ctx.createOscillator();
        var bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(220, time);
        body.frequency.exponentialRampToValueAtTime(120, time + 0.05);
        bGain.gain.setValueAtTime(volume * 0.55, time);
        bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
        body.connect(bGain);
        bGain.connect(pan);
        body.start(time);
        body.stop(time + 0.07);
      } else if (kind === 'openhat') {
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(6400, time);
        dur = 0.11;
      } else {
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(7200, time);
        dur = 0.032;
      }

      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(pan);
      pan.connect(bgmGain);

      if (kind === 'snare' && reverbSendBgm && !bgmMuted) {
        var rSend = ctx.createGain();
        rSend.gain.value = 0.28;
        pan.connect(rSend);
        rSend.connect(reverbSendBgm);
      }

      src.start(time);
      src.stop(time + dur + 0.02);
    }

    // Melodic tom fill at bar transitions
    function playTom(time, freq, volume, panVal) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var pan = createStereoPanner(panVal || 0);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.45, time);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.11);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      osc.connect(gain);
      gain.connect(pan);
      pan.connect(bgmGain);
      osc.start(time);
      osc.stop(time + 0.15);
    }

    function scheduleStep(step, time) {
      if (bgmMuted || !bgmPlaying || bgmPaused) return;
      var baseBpm = BASE_BPM_BY_MODE[bgmMode] || 128;
      var stepDur = 60 / (baseBpm * currentTempoMult) / 2;
      notesScheduled++;

      if (bgmMode === 'ending') {
        var eIdx = step % ENDING_MELODY.length;
        var eBar = Math.floor(eIdx / 8);
        var ePos = eIdx % 8;
        var eChord = ENDING_CHORDS[eBar];
        // Sustained lush pad on bar downbeat
        if (ePos === 0) {
          playPadChord(time, eChord, stepDur * 7.6, 0.12, true);
        }
        // Gentle stereo harp arpeggio
        var harpMidi = eChord[ARP_PATTERN[ePos] % eChord.length] + 12;
        playArpVoice(time, midiToFreq(harpMidi), stepDur * 2.2, 0.095, ePos % 2 === 0 ? -0.42 : 0.42);
        // Music-box bell melody
        var eMel = ENDING_MELODY[eIdx];
        if (eMel > 0) {
          playLeadVoice(time, midiToFreq(eMel), stepDur * 2.6, 0.28, 0.04, true);
        }
        return;
      }

      var isBoss = bgmMode === 'boss';
      var isLobby = bgmMode === 'lobby';
      var melArr = isBoss ? BOSS_MELODY : BATTLE_MELODY;
      var chordArr = isBoss ? BOSS_CHORDS : BATTLE_CHORDS;
      var bassArr = isBoss ? BOSS_BASS : BATTLE_BASS;

      var idx = step % melArr.length;
      var barIdx = Math.floor(idx / 8);
      var posInBar = idx % 8;
      var chord = chordArr[barIdx];
      var inChorus = barIdx >= 8;

      // 1. Lead melody (slightly softer & sweeter in lobby, bold & sparkling in chorus)
      var mel = melArr[idx];
      if (mel > 0) {
        var leadVol = isLobby ? 0.22 : (inChorus ? 0.34 : 0.30);
        playLeadVoice(time, midiToFreq(mel), stepDur * (isLobby ? 1.5 : 1.38), leadVol, 0.06, isLobby);
      }

      // 2. Warm stereo electric-piano pad (downbeat sustain + energetic offbeat stab in battle)
      if (posInBar === 0) {
        playPadChord(time, chord, stepDur * (isLobby ? 7.2 : 3.8), isLobby ? 0.11 : (inChorus ? 0.10 : 0.085), isLobby);
      } else if (!isLobby && (posInBar === 4 || (pinchMode && posInBar === 6))) {
        playPadChord(time, chord, stepDur * 1.4, inChorus ? 0.075 : 0.06, false);
      }

      // 3. Stereo sparkling water-drop arpeggio (gives genuine depth & motion!)
      var arpMidi = chord[ARP_PATTERN[posInBar] % chord.length] + 12;
      if (!isLobby || posInBar % 2 === 0) {
        var arpPan = (posInBar % 2 === 0) ? -0.48 : 0.48;
        var arpVol = isLobby ? 0.065 : (inChorus ? 0.10 : 0.075);
        playArpVoice(time, midiToFreq(arpMidi), stepDur * 1.15, arpVol, arpPan);
      }

      // 4. Bouncy groove bassline
      var bass = bassArr[idx];
      if (bass > 0 && (!isLobby || posInBar === 0 || posInBar === 4)) {
        playBassVoice(time, midiToFreq(bass), stepDur * 1.6, isLobby ? 0.22 : 0.34);
      }

      // 5. Layered stereo drums + bar-end tom fills
      if (!isLobby) {
        if (posInBar === 0 || posInBar === 4 || (isBoss && posInBar === 3) || (pinchMode && posInBar === 6)) {
          playKick(time, pinchMode ? 0.34 : 0.27);
        }
        if (posInBar === 2 || posInBar === 6) {
          playPerc(time, 'snare', pinchMode ? 0.16 : 0.12, -0.08);
        }
        if (pinchMode || inChorus || posInBar % 2 === 1) {
          var isOpen = inChorus && posInBar === 7;
          playPerc(time, isOpen ? 'openhat' : 'hat', pinchMode ? 0.09 : 0.055, posInBar % 2 === 0 ? 0.24 : -0.24);
        }
        // Subtle 16th-note shaker pulse during pinch or chorus
        if (pinchMode || inChorus) {
          playPerc(time + stepDur * 0.5, 'hat', pinchMode ? 0.065 : 0.032, 0.3);
        }
        // Energetic stereo tom fill at the end of bar 8 and bar 16
        if ((barIdx === 7 || barIdx === 15) && posInBar >= 5) {
          var tomFreqs = [195, 160, 128];
          var tomPans = [-0.45, 0.0, 0.45];
          playTom(time, tomFreqs[posInBar - 5], 0.22, tomPans[posInBar - 5]);
        }
      } else {
        // Soft relaxed brush shaker in lobby
        if (posInBar === 0 || posInBar === 4) playKick(time, 0.12);
        if (posInBar % 2 === 1) playPerc(time, 'hat', 0.03, posInBar === 1 || posInBar === 5 ? -0.2 : 0.2);
      }

      // 6. High-octave urgent sparkle counter-melody during pinch (1.2x tempo)
      if (pinchMode && !isLobby) {
        var pinchNote = chord[(posInBar + 1) % chord.length] + 24;
        if (posInBar % 2 === 1) {
          playLeadVoice(time, midiToFreq(pinchNote), stepDur * 0.65, 0.15, posInBar === 1 || posInBar === 5 ? -0.35 : 0.35, true);
        }
      }
    }

    function schedulerTick() {
      if (!ctx || !bgmPlaying || bgmPaused || ctx.state !== 'running') return;
      var now = ctx.currentTime;
      if (nextNoteTime < now - 0.15) {
        nextNoteTime = now + 0.03;
      }
      var lookAhead = 0.16;
      var baseBpm = BASE_BPM_BY_MODE[bgmMode] || 128;
      while (nextNoteTime < now + lookAhead) {
        scheduleStep(stepIndex, nextNoteTime);
        var stepDur = 60 / (baseBpm * currentTempoMult) / 2;
        nextNoteTime += stepDur;
        stepIndex = (stepIndex + 1) % 128;
      }
    }

    function startScheduler() {
      if (!ctx) return;
      if (schedulerTimer !== null) return;
      nextNoteTime = ctx.currentTime + 0.03;
      schedulerTimer = window.setInterval(schedulerTick, 25);
    }

    function stopScheduler() {
      if (schedulerTimer !== null) {
        window.clearInterval(schedulerTimer);
        schedulerTimer = null;
      }
    }

    function startBgm(mode) {
      var nextMode = mode || bgmMode || 'battle';
      var modeChanged = (nextMode !== bgmMode) || !bgmPlaying;
      bgmMode = nextMode;
      bgmPlaying = true;
      bgmPaused = false;
      if (modeChanged) {
        stepIndex = 0;
      }
      if (bgmMode === 'lobby' || bgmMode === 'ending') {
        pinchMode = false;
        currentTempoMult = 1.0;
      }
      var c = ensureContext();
      if (!c) return;
      if (c.state !== 'running') {
        unlock();
      } else {
        if (modeChanged) nextNoteTime = c.currentTime + 0.03;
        startScheduler();
        schedulerTick();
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
      } else if (bgmPlaying && ctx) {
        if (ctx.state !== 'running') {
          unlock();
        } else {
          nextNoteTime = ctx.currentTime + 0.03;
          startScheduler();
          schedulerTick();
        }
      }
      updateWaveBedLevel();
    }

    function setPinch(isPinch) {
      var next = Boolean(isPinch) && (bgmMode === 'battle' || bgmMode === 'boss');
      if (pinchMode === next) return;
      pinchMode = next;
      currentTempoMult = pinchMode ? PINCH_TEMPO_MULT : 1.0;
      updateWaveBedLevel();
    }

    function setBgmMuted(muted) {
      bgmMuted = Boolean(muted);
      saveBool(STORAGE_KEY_BGM, bgmMuted);
      if (ctx && bgmGain) {
        bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : 0.80, ctx.currentTime, 0.03);
      }
      updateWaveBedLevel();
    }

    function setSeMuted(muted) {
      seMuted = Boolean(muted);
      saveBool(STORAGE_KEY_SE, seMuted);
      if (ctx && seGain) {
        seGain.gain.setTargetAtTime(seMuted ? 0 : 0.88, ctx.currentTime, 0.02);
      }
    }

    function measureOutputLevel() {
      if (!analyser || !analyserBuf) return { rms: 0, peak: 0 };
      analyser.getFloatTimeDomainData(analyserBuf);
      var sum = 0;
      var peak = 0;
      for (var i = 0; i < analyserBuf.length; i++) {
        var v = Math.abs(analyserBuf[i]);
        sum += v * v;
        if (v > peak) peak = v;
      }
      return {
        rms: Math.sqrt(sum / analyserBuf.length),
        peak: peak
      };
    }

    // =========================================================================
    // Tactile & Juicy Sound Effects
    // =========================================================================
    function canPlaySe() {
      if (seMuted || !unlocked) return false;
      var c = ensureContext();
      return Boolean(c && c.state === 'running');
    }

    function playTone(freqStart, freqEnd, duration, type, vol, delay, opts) {
      if (!canPlaySe()) return;
      opts = opts || {};
      var t = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      var pan = createStereoPanner(opts.pan || 0);

      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + duration);
      }
      if (opts.detune) osc.detune.setValueAtTime(opts.detune, t);

      var attack = opts.attack || 0.004;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol || 0.3, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0008, t + duration);

      osc.connect(g);
      g.connect(pan);
      pan.connect(seGain);

      if (opts.reverb && reverbSendSe) {
        var r = ctx.createGain();
        r.gain.value = opts.reverb;
        pan.connect(r);
        r.connect(reverbSendSe);
      }
      if (opts.delaySend && delaySendSe) {
        var d = ctx.createGain();
        d.gain.value = opts.delaySend;
        pan.connect(d);
        d.connect(delaySendSe);
      }

      osc.start(t);
      osc.stop(t + duration + 0.025);
    }

    function playNoiseBurst(duration, cutoffStart, cutoffEnd, vol, delay, opts) {
      if (!canPlaySe() || !noiseBuffer) return;
      opts = opts || {};
      var t = ctx.currentTime + (delay || 0);
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      filter.type = opts.filterType || 'bandpass';
      filter.frequency.setValueAtTime(cutoffStart || 900, t);
      if (cutoffEnd && cutoffEnd !== cutoffStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoffEnd), t + duration);
      }
      filter.Q.value = opts.q || 1.4;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol || 0.28, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);

      var pan = createStereoPanner(opts.pan || 0);
      src.connect(filter);
      filter.connect(g);
      g.connect(pan);
      pan.connect(seGain);
      src.start(t);
      src.stop(t + duration + 0.02);
    }

    function playUiClick() {
      playTone(680, 960, 0.055, 'triangle', 0.22, 0, { reverb: 0.22 });
      playTone(1360, 1520, 0.035, 'sine', 0.10, 0.01);
    }

    function playReady() {
      var notes = [72, 76, 79, 84];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i]), 0.16, 'triangle', 0.24, i * 0.045, {
          reverb: 0.35,
          delaySend: 0.25,
          pan: (i - 1.5) * 0.22
        });
      }
    }

    // Crisp tactile cursor move / touch pick tick
    function playMove() {
      if (!canPlaySe()) return;
      var now = ctx.currentTime;
      if (now - lastMoveSeTime < 0.028) return;
      lastMoveSeTime = now;
      playTone(640, 820, 0.032, 'triangle', 0.17, 0);
      playNoiseBurst(0.016, 2600, 3800, 0.09, 0, { filterType: 'bandpass', q: 2.2 });
    }

    // Satisfying gem-slide + crystal-click swap sound!
    function playSwap() {
      if (!canPlaySe()) return;
      var now = ctx.currentTime;
      if (now - lastSwapComboTime < 0.28) {
        swapComboStep = Math.min(5, swapComboStep + 1);
      } else {
        swapComboStep = 0;
      }
      lastSwapComboTime = now;
      var pitchLift = Math.pow(1.045, swapComboStep);

      // 1. Crisp friction whoosh ("shu!")
      playNoiseBurst(0.046, 950 * pitchLift, 3100 * pitchLift, 0.16, 0, {
        filterType: 'bandpass',
        q: 1.8
      });
      // 2. First stone slide pop ("ko!")
      playTone(460 * pitchLift, 720 * pitchLift, 0.048, 'sine', 0.24, 0, { reverb: 0.16 });
      // 3. Second stone tactile lock click ("chi!")
      playTone(760 * pitchLift, 980 * pitchLift, 0.042, 'triangle', 0.22, 0.022, { reverb: 0.22 });
      playTone(1520 * pitchLift, 1680 * pitchLift, 0.026, 'sine', 0.10, 0.024);
    }

    function playSwapBlocked() {
      playTone(210, 150, 0.06, 'triangle', 0.18, 0);
    }

    // Soft tactile landing thump when stones drop into place
    function playLand() {
      if (!canPlaySe()) return;
      var now = ctx.currentTime;
      if (now - lastLandSeTime < 0.045) return;
      lastLandSeTime = now;
      playTone(240, 130, 0.042, 'sine', 0.15, 0);
      playNoiseBurst(0.018, 700, 420, 0.07, 0, { filterType: 'bandpass', q: 1.5 });
    }

    // Satisfying upward mechanical lift click when holding manual raise
    function playManualRise() {
      if (!canPlaySe()) return;
      var now = ctx.currentTime;
      if (now - lastRiseSeTime < 0.09) return;
      lastRiseSeTime = now;
      playTone(310, 490, 0.055, 'triangle', 0.17, 0);
      playNoiseBurst(0.04, 650, 1600, 0.09, 0, { filterType: 'bandpass', q: 1.6 });
    }

    // Subtle shimmering lock-in chime right when a 3+ match forms
    function playMatchLock(chain) {
      if (!canPlaySe()) return;
      var c = Math.max(1, chain || 1);
      var base = 76 + Math.min(10, (c - 1) * 2);
      playTone(midiToFreq(base), midiToFreq(base + 4), 0.11, 'sine', 0.16, 0, { reverb: 0.35 });
      if (c >= 2) {
        playTone(midiToFreq(base + 7), midiToFreq(base + 12), 0.14, 'triangle', 0.18, 0.03, {
          reverb: 0.45,
          delaySend: 0.30
        });
      }
    }

    // SUPER JUICY Multi-Layer Crystal Burst Pop Sound!
    // Layer 1: Bubble/gem snap ("pachin!")
    // Layer 2: Crisp percussive crackle transient
    // Layer 3: Resonant crystal bell body (fundamental + octave + glass 2.756x partial)
    // Layer 4: Sparkling stereo chime harmony escalating with chain & combo index
    function playPop(chain, stoneIndex) {
      if (!canPlaySe()) return;
      var c = Math.max(1, chain || 1);
      var idx = Math.max(0, stoneIndex || 0);
      // Musical major-pentatonic / ascending scale escalation
      var scaleOffsets = [0, 2, 4, 7, 9, 12, 14, 16];
      var idxSemi = scaleOffsets[Math.min(idx, scaleOffsets.length - 1)];
      var chainSemi = (c - 1) * 2;
      var baseMidi = 72 + Math.min(20, chainSemi + idxSemi * 0.5);
      var freq = midiToFreq(baseMidi);
      var pan = ((idx % 3) - 1) * 0.28;

      // Layer 1: Punchy bubble-crystal pop snap (fast upward-then-down pitch punch!)
      playTone(freq * 1.95, freq * 0.92, 0.032, 'sine', 0.36, 0, { pan: pan, attack: 0.002 });

      // Layer 2: Tiny sparkling shatter crisp transient
      playNoiseBurst(0.026, 3600, 6800, 0.22, 0, {
        filterType: 'highpass',
        q: 1.8,
        pan: pan
      });

      // Layer 3: Resonant jewel bell body + shimmering glass overtone
      playTone(freq, freq * 1.03, 0.17, 'triangle', 0.32, 0.004, {
        pan: pan,
        reverb: 0.42,
        delaySend: 0.28
      });
      playTone(freq * 2.0, freq * 2.01, 0.13, 'sine', 0.20, 0.008, {
        pan: -pan * 0.7,
        detune: 7,
        reverb: 0.50
      });
      // Inharmonic crystal bell sparkle partial (gives real gemstone chime character!)
      playTone(freq * 2.756, freq * 2.76, 0.085, 'sine', 0.12, 0.005, {
        pan: pan * 0.8,
        reverb: 0.45
      });

      // Layer 4: Chain glory harmony (2-chain adds 5th sparkle, 3+ adds dazzling octave chord!)
      if (c >= 2) {
        var fifth = midiToFreq(baseMidi + 7);
        playTone(fifth, fifth * 1.01, 0.20, 'sine', 0.20, 0.022, {
          pan: -pan,
          reverb: 0.55,
          delaySend: 0.38
        });
      }
      if (c >= 3) {
        var oct = midiToFreq(baseMidi + 12);
        playTone(oct, oct * 1.02, 0.24, 'triangle', 0.18, 0.042, {
          pan: pan * 0.9,
          reverb: 0.65,
          delaySend: 0.48
        });
      }
    }

    function playSeaweedUnwrap() {
      if (!canPlaySe()) return;
      playNoiseBurst(0.06, 1800, 4200, 0.18, 0, { filterType: 'bandpass', q: 1.5 });
      playTone(620, 980, 0.09, 'triangle', 0.20, 0.01, { reverb: 0.3 });
    }

    // Heavy slab thud when a Panel-de-Pon style garbage bar lands on the stack
    function playGarbageLand(width) {
      if (!canPlaySe()) return;
      var heavy = (width || 4) >= 6;
      playTone(heavy ? 128 : 158, heavy ? 52 : 68, heavy ? 0.18 : 0.13, 'triangle', heavy ? 0.30 : 0.22, 0, {
        reverb: 0.22
      });
      playNoiseBurst(heavy ? 0.11 : 0.075, 420, 140, heavy ? 0.22 : 0.15, 0, {
        filterType: 'lowpass',
        q: 0.9
      });
    }

    // Crisp stone-shell crack shimmer right when an adjacent clear starts thawing a garbage bar
    function playGarbageThawStart() {
      if (!canPlaySe()) return;
      playNoiseBurst(0.065, 1600, 3900, 0.16, 0, { filterType: 'bandpass', q: 1.7 });
      playTone(440, 740, 0.085, 'triangle', 0.20, 0, { reverb: 0.30, pan: -0.15 });
      playTone(880, 1240, 0.095, 'sine', 0.13, 0.025, { reverb: 0.38, pan: 0.15 });
    }

    // Crisp cascading shell-cracking sound as a garbage bar thaws cell-by-cell
    function playGarbageThawPop(index) {
      if (!canPlaySe()) return;
      var step = Math.min(8, index || 0);
      var freq = midiToFreq(66 + step * 2);
      var pan = Math.max(-0.55, Math.min(0.55, (step - 3) * 0.16));
      playNoiseBurst(0.035, 2200 + step * 220, 4600, 0.12, 0, { filterType: 'bandpass', q: 1.8 });
      playTone(freq, freq * 1.18, 0.095, 'triangle', 0.19, 0.004, {
        pan: pan,
        reverb: 0.36
      });
      playTone(freq * 2, freq * 2.04, 0.065, 'sine', 0.10, 0.008, {
        pan: -pan * 0.6,
        reverb: 0.42
      });
    }

    function playTideFlip() {
      var notes = [60, 64, 67, 72, 76, 79, 84];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] + 2), 0.22, 'sine', 0.24, i * 0.04, {
          pan: (i / 6) * 1.0 - 0.5,
          reverb: 0.55,
          delaySend: 0.35
        });
      }
      playNoiseBurst(0.36, 480, 1400, 0.22, 0, { filterType: 'bandpass', q: 1.0 });
    }

    function playDamage() {
      playTone(190, 48, 0.22, 'sawtooth', 0.34, 0, { reverb: 0.2 });
      playTone(300, 105, 0.14, 'square', 0.18, 0.02);
      playNoiseBurst(0.18, 620, 260, 0.30, 0, { filterType: 'bandpass', q: 1.2 });
    }

    function playSwell() {
      playTone(125, 62, 0.30, 'sine', 0.34, 0, { reverb: 0.3 });
      playNoiseBurst(0.30, 320, 680, 0.24, 0.02, { filterType: 'lowpass', q: 0.8 });
    }

    function playOffset() {
      playTone(880, 1175, 0.11, 'triangle', 0.26, 0, { reverb: 0.35, pan: -0.2 });
      playTone(1318, 1568, 0.15, 'sine', 0.24, 0.04, { reverb: 0.45, delaySend: 0.3, pan: 0.2 });
    }

    function playStopExtend() {
      playTone(988, 1318, 0.09, 'sine', 0.17, 0, { reverb: 0.32, pan: 0.12 });
      playTone(1568, 1760, 0.11, 'triangle', 0.13, 0.035, { reverb: 0.42, pan: -0.12 });
    }

    function playSpecialCutIn(level, isPlayer) {
      if (!canPlaySe()) return;
      var v = isPlayer ? 1 : 0.6;
      playNoiseBurst(0.22, 600, 4200, 0.20 * v, 0, { filterType: 'bandpass', q: 1.2 });
      if (level >= 3) {
        playTone(90, 40, 0.30, 'sine', 0.32 * v, 0, { reverb: 0.25 });
      }
      var chord = [72, 76, 79];
      if (level >= 3) chord.push(84);
      if (level >= 4) chord.push(88);
      for (var i = 0; i < chord.length; i++) {
        var f = midiToFreq(chord[i]);
        playTone(f, f * 1.01, 0.28, 'triangle', 0.20 * v, 0.06 + i * 0.025, {
          reverb: 0.5,
          delaySend: 0.3,
          pan: (i - 1.5) * 0.2
        });
      }
    }

    function playCountdown(isGo) {
      if (isGo) {
        playTone(880, 1046, 0.24, 'triangle', 0.34, 0, { reverb: 0.4 });
        playTone(1318, 1568, 0.22, 'sine', 0.20, 0.02, { reverb: 0.45, delaySend: 0.25 });
      } else {
        playTone(523, 523, 0.11, 'triangle', 0.24, 0, { reverb: 0.25 });
      }
    }

    function playWin() {
      var fanfare = [72, 76, 79, 84, 88];
      for (var i = 0; i < fanfare.length; i++) {
        playTone(midiToFreq(fanfare[i]), midiToFreq(fanfare[i]), i === 4 ? 0.55 : 0.15, 'triangle', 0.30, i * 0.095, {
          pan: (i - 2) * 0.22,
          reverb: 0.55,
          delaySend: 0.35
        });
      }
    }

    function playLose() {
      var notes = [69, 67, 64, 60];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] - 1), i === 3 ? 0.48 : 0.16, 'triangle', 0.28, i * 0.12, {
          reverb: 0.45
        });
      }
    }

    return {
      unlock: unlock,
      startBgm: startBgm,
      stopBgm: stopBgm,
      setBgmPaused: setBgmPaused,
      setPinch: setPinch,
      getBgmMode: function () { return bgmMode; },
      isBgmMuted: function () { return bgmMuted; },
      isSeMuted: function () { return seMuted; },
      setBgmMuted: setBgmMuted,
      setSeMuted: setSeMuted,
      isPinch: function () { return pinchMode; },
      getTempoMultiplier: function () { return currentTempoMult; },
      getState: function () {
        var lvl = measureOutputLevel();
        return {
          unlocked: unlocked,
          bgmPlaying: bgmPlaying,
          bgmPaused: bgmPaused,
          bgmMode: bgmMode,
          bgmMuted: bgmMuted,
          seMuted: seMuted,
          pinchMode: pinchMode,
          tempoMultiplier: currentTempoMult,
          notesScheduled: notesScheduled,
          signalRms: lvl.rms,
          signalPeak: lvl.peak,
          contextState: ctx ? ctx.state : 'uninitialized'
        };
      },
      playUiClick: playUiClick,
      playReady: playReady,
      playMove: playMove,
      playSwap: playSwap,
      playSwapBlocked: playSwapBlocked,
      playLand: playLand,
      playManualRise: playManualRise,
      playMatchLock: playMatchLock,
      playPop: playPop,
      playSeaweedUnwrap: playSeaweedUnwrap,
      playGarbageLand: playGarbageLand,
      playGarbageThawStart: playGarbageThawStart,
      playGarbageThawPop: playGarbageThawPop,
      playTideFlip: playTideFlip,
      playDamage: playDamage,
      playSwell: playSwell,
      playOffset: playOffset,
      playStopExtend: playStopExtend,
      playSpecialCutIn: playSpecialCutIn,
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
