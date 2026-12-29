(function (root) {
  'use strict';

  // Pure Web Audio API synthesizer for "しおだま"
  // - Loud, clear, punchy 4-part arcade coastal BGM (lead + chords + bass + drums + subtle wave bed)
  // - Smooth 1.2x pinch tempo acceleration + urgent rhythm boost when either board nears the top
  // - Bulletproof desktop + iOS Safari unlock (click / touchend / pointerdown / keydown + silent buffer)
  // - Built-in AnalyserNode metering for live output verification

  var STORAGE_KEY_BGM = 'shiodama_bgm_muted';
  var STORAGE_KEY_SE = 'shiodama_se_muted';

  // Original 8-bar (64 eighth-note steps) C-major pentatonic upbeat arcade melody
  var MELODY_STEPS = [
    // Bar 1
    72, 0, 76, 79, 76, 79, 84, 0,
    // Bar 2
    81, 0, 79, 76, 74, 76, 79, 0,
    // Bar 3
    84, 0, 81, 79, 76, 79, 81, 0,
    // Bar 4
    79, 76, 74, 72, 74, 0, 79, 0,
    // Bar 5
    72, 0, 74, 76, 79, 0, 81, 79,
    // Bar 6
    84, 0, 86, 84, 81, 0, 79, 0,
    // Bar 7
    86, 0, 84, 81, 79, 76, 74, 76,
    // Bar 8
    79, 76, 74, 72, 72, 0, 0, 0
  ];

  // Warm rhythmic chord stabs on offbeats (MIDI note arrays, 8 bars = 8 chord changes)
  var BAR_CHORDS = [
    [60, 64, 67], // C
    [62, 67, 71], // G/D
    [57, 60, 64], // Am
    [55, 59, 62], // G
    [60, 64, 67], // C
    [57, 60, 64], // Am
    [53, 57, 60], // F
    [55, 60, 64]  // C/G
  ];

  // Bouncy arcade bassline (64 eighth-note steps)
  var BASS_STEPS = [
    48, 0, 55, 0, 48, 0, 52, 55,
    50, 0, 55, 0, 50, 0, 55, 57,
    45, 0, 52, 0, 45, 0, 52, 55,
    43, 0, 50, 0, 43, 47, 50, 55,
    48, 0, 55, 0, 52, 0, 55, 0,
    45, 0, 52, 0, 48, 0, 52, 55,
    41, 0, 48, 0, 43, 0, 50, 0,
    48, 0, 55, 0, 48, 0, 55, 0
  ];

  // Extra energetic high-octave sparkle notes played during pinch (1.2x tempo)
  var PINCH_HIGH_STEPS = [
    0, 84, 0, 88, 0, 91, 0, 88,
    0, 86, 0, 91, 0, 88, 0, 86,
    0, 88, 0, 91, 0, 93, 0, 91,
    0, 86, 0, 88, 0, 91, 0, 86,
    0, 84, 0, 88, 0, 91, 0, 93,
    0, 96, 0, 93, 0, 91, 0, 88,
    0, 93, 0, 91, 0, 88, 0, 86,
    0, 88, 0, 91, 0, 84, 0, 0
  ];

  var BASE_BPM = 128;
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
    var analyser = null;
    var analyserBuf = null;
    var waveNode = null;
    var waveGain = null;
    var waveLfo = null;
    var noiseBuffer = null;
    var iosBufferUnlocked = false;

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
    var notesScheduled = 0;

    function ensureContext() {
      if (ctx) return ctx;
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      ctx = new AudioCtx();

      // Master dynamics chain for loud, clear, non-clipping playback on PC & phones
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.95;

      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserBuf = new Float32Array(analyser.fftSize);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : 0.78;

      seGain = ctx.createGain();
      seGain.gain.value = seMuted ? 0 : 0.85;

      bgmGain.connect(compressor);
      seGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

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
      filter.frequency.value = 320;
      filter.Q.value = 0.6;

      waveGain = ctx.createGain();
      waveGain.gain.value = 0;

      waveLfo = ctx.createOscillator();
      waveLfo.type = 'sine';
      waveLfo.frequency.value = 0.16;
      var lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 110;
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
      var target = (bgmPlaying && !bgmPaused && !bgmMuted) ? 0.055 : 0;
      waveGain.gain.cancelScheduledValues(now);
      waveGain.gain.setTargetAtTime(target, now, 0.1);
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

      // Play a 1-sample silent buffer synchronously inside user gesture (unlocks iOS Safari reliably)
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

    // ---- BGM Voices ----
    // Bright arcade marimba-synth lead (clearly audible on phone & laptop speakers!)
    function playLeadVoice(time, freq, duration, volume) {
      if (!ctx || !bgmGain) return;
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();

      osc1.type = 'square';
      osc1.frequency.setValueAtTime(freq, time);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq, time);
      osc2.detune.setValueAtTime(6, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, time);
      filter.frequency.exponentialRampToValueAtTime(1100, time + duration);

      var g1 = ctx.createGain();
      g1.gain.value = 0.35;
      var g2 = ctx.createGain();
      g2.gain.value = 0.75;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.01);
      gain.gain.setValueAtTime(volume * 0.72, time + Math.min(0.05, duration * 0.35));
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

      osc1.connect(g1);
      osc2.connect(g2);
      g1.connect(filter);
      g2.connect(filter);
      filter.connect(gain);
      gain.connect(bgmGain);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + duration + 0.02);
      osc2.stop(time + duration + 0.02);
    }

    // Punchy arcade bass voice
    function playBassVoice(time, freq, duration, volume) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var sub = ctx.createOscillator();
      var filter = ctx.createBiquadFilter();
      var gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, time);
      filter.frequency.exponentialRampToValueAtTime(280, time + duration);

      var gOsc = ctx.createGain();
      gOsc.gain.value = 0.38;
      var gSub = ctx.createGain();
      gSub.gain.value = 0.85;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.008);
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

    // Soft rhythmic chord pluck
    function playChordVoice(time, midis, duration, volume) {
      if (!ctx || !bgmGain) return;
      for (var i = 0; i < midis.length; i++) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midis[i]), time);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.linearRampToValueAtTime(volume, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
        osc.connect(gain);
        gain.connect(bgmGain);
        osc.start(time);
        osc.stop(time + duration + 0.02);
      }
    }

    // Soft kick drum
    function playKick(time, volume) {
      if (!ctx || !bgmGain) return;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.1);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      osc.connect(gain);
      gain.connect(bgmGain);
      osc.start(time);
      osc.stop(time + 0.15);
    }

    // Crisp hi-hat / snare noise
    function playHat(time, isSnare, volume) {
      if (!ctx || !bgmGain || !noiseBuffer) return;
      var src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      var filter = ctx.createBiquadFilter();
      filter.type = isSnare ? 'bandpass' : 'highpass';
      filter.frequency.setValueAtTime(isSnare ? 1900 : 6200, time);
      var dur = isSnare ? 0.09 : 0.04;
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(bgmGain);
      src.start(time);
      src.stop(time + dur + 0.02);
    }

    function scheduleStep(step, time) {
      if (bgmMuted || !bgmPlaying || bgmPaused) return;
      var stepDur = 60 / (BASE_BPM * currentTempoMult) / 2;
      notesScheduled++;

      // 1. Lead melody
      var mel = MELODY_STEPS[step];
      if (mel > 0) {
        playLeadVoice(time, midiToFreq(mel), stepDur * 1.35, 0.34);
      }

      // 2. Bassline
      var bass = BASS_STEPS[step];
      if (bass > 0) {
        playBassVoice(time, midiToFreq(bass), stepDur * 1.55, 0.34);
      }

      // 3. Chord stabs on offbeats (steps 2 and 6 of each bar)
      var barIdx = Math.floor(step / 8);
      var posInBar = step % 8;
      if (posInBar === 2 || posInBar === 6) {
        playChordVoice(time, BAR_CHORDS[barIdx], stepDur * 1.1, 0.08);
      }

      // 4. Drums (intensifies in pinch mode!)
      if (posInBar === 0 || posInBar === 4 || (pinchMode && posInBar === 6)) {
        playKick(time, pinchMode ? 0.34 : 0.26);
      }
      if (posInBar === 2 || posInBar === 6) {
        playHat(time, true, pinchMode ? 0.16 : 0.11);
      }
      if (pinchMode || posInBar % 2 === 1) {
        playHat(time, false, pinchMode ? 0.09 : 0.055);
      }

      // 5. Extra urgent high-octave sparkle during pinch mode!
      if (pinchMode) {
        var hi = PINCH_HIGH_STEPS[step];
        if (hi > 0) {
          playLeadVoice(time, midiToFreq(hi), stepDur * 0.72, 0.16);
        }
      }
    }

    function schedulerTick() {
      if (!ctx || !bgmPlaying || bgmPaused || ctx.state !== 'running') return;
      var now = ctx.currentTime;
      // Guard against stale nextNoteTime after resume/pause/lag
      if (nextNoteTime < now - 0.15) {
        nextNoteTime = now + 0.03;
      }
      var lookAhead = 0.16;
      while (nextNoteTime < now + lookAhead) {
        scheduleStep(stepIndex, nextNoteTime);
        var stepDur = 60 / (BASE_BPM * currentTempoMult) / 2;
        nextNoteTime += stepDur;
        stepIndex = (stepIndex + 1) % MELODY_STEPS.length;
      }
    }

    function startScheduler() {
      if (!ctx) return;
      if (schedulerTimer !== null) return;
      nextNoteTime = ctx.currentTime + 0.03;
      schedulerTimer = window.setInterval(schedulerTick, 30);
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
      var c = ensureContext();
      if (!c) return;
      if (c.state !== 'running') {
        unlock();
      } else {
        nextNoteTime = c.currentTime + 0.03;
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
        bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : 0.78, ctx.currentTime, 0.03);
      }
      updateWaveBedLevel();
    }

    function setSeMuted(muted) {
      seMuted = Boolean(muted);
      saveBool(STORAGE_KEY_SE, seMuted);
      if (ctx && seGain) {
        seGain.gain.setTargetAtTime(seMuted ? 0 : 0.85, ctx.currentTime, 0.02);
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
      g.gain.linearRampToValueAtTime(vol || 0.3, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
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
      g.gain.linearRampToValueAtTime(vol || 0.28, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(filter);
      filter.connect(g);
      g.connect(seGain);
      src.start(t);
      src.stop(t + duration + 0.02);
    }

    function playUiClick() {
      playTone(660, 880, 0.06, 'triangle', 0.22, 0);
    }

    function playMove() {
      playTone(540, 620, 0.035, 'triangle', 0.16, 0);
    }

    function playSwap() {
      playTone(400, 600, 0.055, 'sine', 0.24, 0);
      playTone(540, 700, 0.045, 'triangle', 0.18, 0.025);
    }

    function playPop(chain, stoneIndex) {
      var c = Math.max(1, chain || 1);
      var idx = Math.max(0, stoneIndex || 0);
      var semitoneOffset = (c - 1) + Math.min(idx, 6) * 0.5;
      var baseMidi = 72 + semitoneOffset;
      var freq = midiToFreq(baseMidi);
      playTone(freq, freq * 1.18, 0.14, 'triangle', 0.34, 0);
      playTone(freq * 2, freq * 2.04, 0.1, 'sine', 0.18, 0.01);
    }

    function playTideFlip() {
      var notes = [60, 64, 67, 72, 76, 79];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] + 2), 0.18, 'sine', 0.26, i * 0.045);
      }
      playNoiseBurst(0.32, 650, 0.22, 0);
    }

    function playDamage() {
      playTone(180, 50, 0.21, 'sawtooth', 0.36, 0);
      playTone(290, 110, 0.13, 'square', 0.2, 0.02);
      playNoiseBurst(0.18, 520, 0.32, 0);
    }

    function playSwell() {
      playTone(120, 66, 0.28, 'sine', 0.34, 0);
      playNoiseBurst(0.28, 340, 0.26, 0.02);
    }

    function playOffset() {
      playTone(880, 1175, 0.11, 'triangle', 0.26, 0);
      playTone(1318, 1568, 0.13, 'sine', 0.22, 0.045);
    }

    function playCountdown(isGo) {
      if (isGo) {
        playTone(880, 1046, 0.22, 'triangle', 0.34, 0);
      } else {
        playTone(523, 523, 0.1, 'triangle', 0.24, 0);
      }
    }

    function playWin() {
      var fanfare = [72, 76, 79, 84];
      for (var i = 0; i < fanfare.length; i++) {
        playTone(midiToFreq(fanfare[i]), midiToFreq(fanfare[i]), i === 3 ? 0.45 : 0.15, 'triangle', 0.34, i * 0.11);
      }
    }

    function playLose() {
      var notes = [69, 67, 64, 60];
      for (var i = 0; i < notes.length; i++) {
        playTone(midiToFreq(notes[i]), midiToFreq(notes[i] - 1), i === 3 ? 0.42 : 0.15, 'triangle', 0.3, i * 0.12);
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
        var lvl = measureOutputLevel();
        return {
          unlocked: unlocked,
          bgmPlaying: bgmPlaying,
          bgmPaused: bgmPaused,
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
