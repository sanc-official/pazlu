(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;
  var Core = root.SHIO.Core;
  var Cpu = root.SHIO.Cpu;
  var Render = root.SHIO.Render;
  var Input = root.SHIO.Input;
  var AudioMod = root.SHIO.Audio;

  var STEP_SEC = 1 / CONFIG.FPS;

  var state = {
    screen: 'title',
    howToOpen: false,
    paused: false,
    difficulty: 'easy',
    match: null,
    cpu: null,
    lastRound: 1,
    lastCountdownSec: 0,
    matchCounter: 1,
    lastFrameMs: 0,
    accumulator: 0,
    resultShown: false,
    animTimeSec: 0
  };

  var els = {};
  var inputCtrl = null;
  var audio = null;

  function $(id) {
    return document.getElementById(id);
  }

  function unlockAudioOnce() {
    if (audio) audio.unlock();
  }

  function updateAudioButtons() {
    if (!audio) return;
    var bgmOff = audio.isBgmMuted();
    var seOff = audio.isSeMuted();
    var isPinch = audio.isPinch();

    if (els.btnBgm) {
      els.btnBgm.textContent = bgmOff ? '✕BGM' : (isPinch ? '♪速BGM' : '♪BGM');
      els.btnBgm.setAttribute('aria-pressed', String(!bgmOff));
      els.btnBgm.classList.toggle('is-muted', bgmOff);
      els.btnBgm.classList.toggle('is-pinch', !bgmOff && isPinch);
    }
    if (els.btnSe) {
      els.btnSe.textContent = seOff ? '✕SE' : '♪SE';
      els.btnSe.setAttribute('aria-pressed', String(!seOff));
      els.btnSe.classList.toggle('is-muted', seOff);
    }
    if (els.btnPauseBgm) {
      els.btnPauseBgm.textContent = bgmOff ? 'BGM: オフ' : 'BGM: オン';
    }
    if (els.btnPauseSe) {
      els.btnPauseSe.textContent = seOff ? '効果音: オフ' : '効果音: オン';
    }
  }

  function showScreen(name) {
    state.screen = name;
    var screens = ['title', 'select', 'battle'];
    for (var i = 0; i < screens.length; i++) {
      var el = $('screen-' + screens[i]);
      if (el) el.hidden = (screens[i] !== name);
    }
    if (name === 'title' && audio) {
      audio.setPinch(false);
      audio.stopBgm();
      updateAudioButtons();
    } else if (name === 'select' && audio) {
      audio.setPinch(false);
      updateAudioButtons();
    }
    if (name === 'title') {
      renderTitleShowcase();
    } else if (name === 'select') {
      renderSelectPortraits();
    }
  }

  function setHowToOpen(open) {
    state.howToOpen = open;
    els.howtoModal.hidden = !open;
    if (open) renderHowToSwatches();
  }

  function setPaused(paused) {
    if (state.screen !== 'battle' || !state.match || state.match.phase === 'matchOver') {
      state.paused = false;
      els.pauseOverlay.hidden = true;
      return;
    }
    state.paused = paused;
    els.pauseOverlay.hidden = !paused;
    if (audio) audio.setBgmPaused(paused);
    if (inputCtrl) inputCtrl.reset();
    updateAudioButtons();
  }

  function makeSeed() {
    var now = Date.now ? Date.now() : 12345;
    state.matchCounter++;
    return ((now & 0x7FFFFFFF) ^ Math.imul(state.matchCounter, 0x9E3779B1)) >>> 0;
  }

  function startMatch(difficulty) {
    unlockAudioOnce();
    var level = CONFIG.CPU_LEVELS[difficulty] || CONFIG.CPU_LEVELS.easy;
    state.difficulty = level.id;
    state.paused = false;
    state.resultShown = false;
    state.accumulator = 0;
    state.lastFrameMs = 0;
    state.lastCountdownSec = 4;

    var seed = makeSeed();
    state.match = Core.createMatch({
      seed: seed,
      numTypes: level.numTypes,
      targetWins: CONFIG.TARGET_WINS,
      countdownTicks: CONFIG.COUNTDOWN_TICKS
    });
    state.lastRound = 1;
    state.cpu = Cpu.createCpu(level.id, (seed ^ 0x45D9F3B) >>> 0);

    els.oppName.textContent = level.name;
    els.oppLevelBadge.textContent = level.label + '（' + level.numTypes + '種）';
    els.pauseOverlay.hidden = true;
    els.resultOverlay.hidden = true;
    els.roundBanner.hidden = true;

    if (audio) {
      audio.setPinch(false);
      audio.startBgm();
    }
    if (inputCtrl) inputCtrl.reset();
    showScreen('battle');
    updateHud();
    renderBattleFrame();
    updateAudioButtons();
  }

  function renderTitleShowcase() {
    Render.drawCharacterBust($('title-bust-nagi'), 'nagi', 'normal', state.animTimeSec);
    for (var i = 0; i < CONFIG.GLASS_TYPES.length; i++) {
      var c = $('title-gem-' + i);
      if (c) Render.drawGlassSwatch(c, i);
    }
  }

  function renderSelectPortraits() {
    Render.drawCharacterBust($('select-bust-easy'), 'easy', 'normal', state.animTimeSec);
    Render.drawCharacterBust($('select-bust-normal'), 'normal', 'normal', state.animTimeSec);
    Render.drawCharacterBust($('select-bust-hard'), 'hard', 'normal', state.animTimeSec);
  }

  function renderHowToSwatches() {
    for (var i = 0; i < CONFIG.GLASS_TYPES.length; i++) {
      var c = $('swatch-' + i);
      if (c) Render.drawGlassSwatch(c, i);
    }
  }

  function formatWinsDots(count, target) {
    var s = '';
    for (var i = 0; i < target; i++) {
      s += (i < count) ? '●' : '○';
    }
    return s;
  }

  function processAudioForBoard(board, isPlayer) {
    if (!audio || !board || !board.lastEvents) return;
    var events = board.lastEvents;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'move' && isPlayer) {
        audio.playMove();
      } else if (ev.type === 'swapStart' && isPlayer) {
        audio.playSwap();
      } else if (ev.type === 'pop') {
        if (isPlayer || ev.index === 0) {
          audio.playPop(ev.chain, ev.index);
        }
      } else if (ev.type === 'tideFlipStart') {
        audio.playTideFlip();
      } else if (ev.type === 'damage') {
        audio.playDamage();
      } else if (ev.type === 'swell') {
        audio.playSwell();
      } else if (ev.type === 'offset') {
        audio.playOffset();
      }
    }
  }

  function updateHud() {
    var m = state.match;
    if (!m) return;
    var b0 = m.boards[0];
    var b1 = m.boards[1];

    els.roundLabel.textContent = '第' + m.round + '本';
    els.p1Wins.textContent = formatWinsDots(m.wins[0], m.targetWins);
    els.p2Wins.textContent = formatWinsDots(m.wins[1], m.targetWins);

    var g0Pct = Math.round((b0.tideGauge / CONFIG.TIDE_GAUGE_MAX) * 100);
    var g1Pct = Math.round((b1.tideGauge / CONFIG.TIDE_GAUGE_MAX) * 100);
    els.p1TideFill.style.width = g0Pct + '%';
    els.p1TideText.textContent = b0.tideTimer > 0
      ? ('潮返し中 ' + (b0.tideTimer / CONFIG.FPS).toFixed(1) + 's')
      : ('潮 ' + b0.tideGauge + '/' + CONFIG.TIDE_GAUGE_MAX);
    els.p1TideFill.classList.toggle('is-ready', b0.tideGauge >= CONFIG.TIDE_GAUGE_MAX || b0.tideTimer > 0);

    els.p2TideFill.style.width = g1Pct + '%';
    els.p2TideText.textContent = b1.tideTimer > 0
      ? ('潮返し中 ' + (b1.tideTimer / CONFIG.FPS).toFixed(1) + 's')
      : ('潮 ' + b1.tideGauge + '/' + CONFIG.TIDE_GAUGE_MAX);

    var tideReady = (m.phase === 'playing') && b0.tideGauge >= CONFIG.TIDE_GAUGE_MAX && b0.tideTimer === 0;
    els.btnTide.disabled = !tideReady;
    els.btnTide.classList.toggle('is-ready', tideReady);

    if (b0.incomingAttack > 0) {
      var sec0 = (b0.incomingTimer / CONFIG.FPS).toFixed(1);
      var sw0 = Math.min(CONFIG.MAX_SWELL_ROWS, Math.floor(b0.incomingAttack / CONFIG.ATTACK_PER_SWELL));
      els.attackNotice.className = 'attack-notice is-incoming-p1';
      els.attackNotice.textContent = '◀ 予告 ' + b0.incomingAttack + '（封印' + (b0.incomingAttack * 2) +
        (sw0 > 0 ? '・うねり' + sw0 : '') + '）' + sec0 + 's';
    } else if (b1.incomingAttack > 0) {
      var sec1 = (b1.incomingTimer / CONFIG.FPS).toFixed(1);
      var sw1 = Math.min(CONFIG.MAX_SWELL_ROWS, Math.floor(b1.incomingAttack / CONFIG.ATTACK_PER_SWELL));
      els.attackNotice.className = 'attack-notice is-incoming-p2';
      els.attackNotice.textContent = '予告 ' + b1.incomingAttack + '（封印' + (b1.incomingAttack * 2) +
        (sw1 > 0 ? '・うねり' + sw1 : '') + '）' + sec1 + 's ▶';
    } else {
      els.attackNotice.className = 'attack-notice is-calm';
      els.attackNotice.textContent = (Core.isBoardPinch(b0) || Core.isBoardPinch(b1))
        ? '⚠ ピンチ！テンポUP'
        : '波おだやか';
    }

    var totalSec = Math.floor(b0.elapsedTicks / CONFIG.FPS);
    var mm = Math.floor(totalSec / 60);
    var ss = totalSec % 60;
    els.matchClock.textContent = mm + ':' + (ss < 10 ? '0' : '') + ss;

    if (m.phase === 'countdown') {
      var countNum = Math.ceil(m.phaseTimer / CONFIG.FPS);
      if (countNum !== state.lastCountdownSec && countNum > 0) {
        state.lastCountdownSec = countNum;
        if (audio) audio.playCountdown(false);
      }
      els.roundBanner.hidden = false;
      els.roundBannerTitle.textContent = '第' + m.round + '本';
      els.roundBannerSub.textContent = countNum > 0 ? String(countNum) : 'はじめ！';
    } else if (m.phase === 'roundOver') {
      var opp = CONFIG.CPU_LEVELS[state.difficulty];
      els.roundBanner.hidden = false;
      els.roundBannerTitle.textContent = '第' + m.round + '本 決着';
      if (m.roundWinner === 0) {
        els.roundBannerSub.textContent = CONFIG.PLAYER_CHAR.shortName + ' が1本先取！';
      } else if (m.roundWinner === 1) {
        els.roundBannerSub.textContent = opp.shortName + ' が1本取った';
      } else {
        els.roundBannerSub.textContent = '引き分け・やり直し';
      }
    } else {
      if (state.lastCountdownSec > 0) {
        state.lastCountdownSec = 0;
        if (audio) audio.playCountdown(true);
      }
      els.roundBanner.hidden = true;
    }

    if (m.phase === 'matchOver' && !state.resultShown) {
      state.resultShown = true;
      showResultOverlay();
    }
  }

  function showResultOverlay() {
    var m = state.match;
    var opp = CONFIG.CPU_LEVELS[state.difficulty];
    var playerWon = m.matchWinner === 0;

    if (audio) {
      audio.setPinch(false);
      audio.stopBgm();
      if (playerWon) audio.playWin();
      else audio.playLose();
      updateAudioButtons();
    }

    els.resultTitle.textContent = playerWon ? '勝ち！' : '負け…';
    els.resultTitle.className = 'result-title ' + (playerWon ? 'is-win' : 'is-lose');
    els.resultScore.textContent = CONFIG.PLAYER_CHAR.shortName + ' ' + m.wins[0] + ' - ' + m.wins[1] + ' ' + opp.shortName;
    els.resultStats.textContent = '最大連鎖: ' + m.boards[0].maxChainSeen + ' ／ 砕いたストーン: ' + m.boards[0].totalCleared + '個';

    els.resultOverlay.hidden = false;
    Render.drawCharacterBust(els.resultBustP1, 'nagi', playerWon ? 'win' : 'lose', state.animTimeSec);
    Render.drawCharacterBust(els.resultBustP2, state.difficulty, playerWon ? 'lose' : 'win', state.animTimeSec);
  }

  function renderBattleFrame(dtSec) {
    var m = state.match;
    if (!m) return;
    var b0 = m.boards[0];
    var b1 = m.boards[1];
    var isCompactCpu = window.innerWidth < 900;
    var dtScale = dtSec ? (dtSec * CONFIG.FPS) : 1;

    Render.drawBoard(els.canvasP1, b0, {
      showCursor: true,
      compact: false,
      showSwipeHints: isCompactCpu,
      touchFeedback: inputCtrl ? inputCtrl.getTouchFeedback() : null,
      dtScale: dtScale
    });
    Render.drawBoard(els.canvasP2, b1, {
      showCursor: !isCompactCpu,
      compact: isCompactCpu,
      dtScale: dtScale
    });
    Render.drawBattleStage(els.stageCanvas, m, state.difficulty, state.animTimeSec);

    if (state.resultShown) {
      var playerWon = m.matchWinner === 0;
      Render.drawCharacterBust(els.resultBustP1, 'nagi', playerWon ? 'win' : 'lose', state.animTimeSec);
      Render.drawCharacterBust(els.resultBustP2, state.difficulty, playerWon ? 'lose' : 'win', state.animTimeSec);
    }
  }

  function tickLogic() {
    var m = state.match;
    if (!m || state.paused || state.screen !== 'battle') return;
    if (m.phase === 'matchOver') return;

    if (m.round !== state.lastRound) {
      state.lastRound = m.round;
      state.lastCountdownSec = 4;
      state.cpu = Cpu.createCpu(state.difficulty, (m.seed ^ Math.imul(m.round, 0x45D9F3B)) >>> 0);
      if (inputCtrl) inputCtrl.reset();
    }

    var in0 = null;
    var in1 = null;
    if (m.phase === 'playing') {
      in0 = inputCtrl.consumeTickInput(m.boards[0]);
      in1 = Cpu.stepCpu(state.cpu, m.boards[1]);
    }
    Core.stepMatch(m, in0, in1);

    // Feed tick events into renderer particles & audio SE
    Render.ingestBoardEvents(els.canvasP1, m.boards[0]);
    Render.ingestBoardEvents(els.canvasP2, m.boards[1]);
    processAudioForBoard(m.boards[0], true);
    processAudioForBoard(m.boards[1], false);

    // Pinch tempo switch (1.2x when either player nears top!)
    if (audio && m.phase === 'playing') {
      var pinchNow = Core.isBoardPinch(m.boards[0]) || Core.isBoardPinch(m.boards[1]);
      if (pinchNow !== audio.isPinch()) {
        audio.setPinch(pinchNow);
        updateAudioButtons();
      }
    }

    updateHud();
  }

  function syncAudioDiagnostics() {
    if (!audio || !els.btnBgm) return;
    var st = audio.getState();
    els.btnBgm.setAttribute('data-audio-ctx', st.contextState);
    els.btnBgm.setAttribute('data-audio-notes', String(st.notesScheduled));
    els.btnBgm.setAttribute('data-audio-tempo', String(st.tempoMultiplier));
    els.btnBgm.setAttribute('data-audio-peak', st.signalPeak.toFixed(3));
  }

  function loop(nowMs) {
    state.animTimeSec = nowMs / 1000;
    if (audio && state.screen !== 'title') {
      syncAudioDiagnostics();
    }

    if (state.screen === 'battle' && state.match && !state.paused) {
      if (state.lastFrameMs === 0) state.lastFrameMs = nowMs;
      var dt = (nowMs - state.lastFrameMs) / 1000;
      state.lastFrameMs = nowMs;
      if (dt > 0.1) dt = 0.1;
      if (dt < 0) dt = 0;

      state.accumulator += dt;
      while (state.accumulator >= STEP_SEC) {
        tickLogic();
        state.accumulator -= STEP_SEC;
      }
      renderBattleFrame(dt);
    } else {
      state.lastFrameMs = 0;
      if (state.screen === 'title') {
        Render.drawCharacterBust($('title-bust-nagi'), 'nagi', 'normal', state.animTimeSec);
      } else if (state.screen === 'select') {
        renderSelectPortraits();
      }
    }
    root.requestAnimationFrame(loop);
  }

  function init() {
    audio = AudioMod ? AudioMod.createAudioManager() : null;

    els.howtoModal = $('modal-howto');
    els.pauseOverlay = $('overlay-pause');
    els.resultOverlay = $('overlay-result');
    els.roundBanner = $('overlay-banner');
    els.roundBannerTitle = $('banner-title');
    els.roundBannerSub = $('banner-sub');

    els.canvasP1 = $('canvas-p1');
    els.canvasP2 = $('canvas-p2');
    els.stageCanvas = $('battle-stage');

    els.oppName = $('opp-name');
    els.oppLevelBadge = $('opp-level-badge');
    els.roundLabel = $('round-label');
    els.p1Wins = $('p1-wins');
    els.p2Wins = $('p2-wins');
    els.p1TideFill = $('p1-tide-fill');
    els.p1TideText = $('p1-tide-text');
    els.p2TideFill = $('p2-tide-fill');
    els.p2TideText = $('p2-tide-text');
    els.attackNotice = $('attack-notice');
    els.matchClock = $('match-clock');

    els.btnTide = $('btn-tide');
    els.btnSwap = $('btn-swap');
    els.btnRaise = $('btn-raise');
    els.btnBgm = $('btn-bgm');
    els.btnSe = $('btn-se');
    els.btnPauseBgm = $('btn-pause-bgm');
    els.btnPauseSe = $('btn-pause-se');

    els.resultTitle = $('result-title');
    els.resultScore = $('result-score');
    els.resultStats = $('result-stats');
    els.resultBustP1 = $('result-bust-p1');
    els.resultBustP2 = $('result-bust-p2');

    // Unlock Web Audio on all standard desktop + iOS Safari user gestures
    window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
    window.addEventListener('touchend', unlockAudioOnce, { passive: true });
    window.addEventListener('click', unlockAudioOnce, { passive: true });
    window.addEventListener('keydown', unlockAudioOnce, { passive: true });

    inputCtrl = Input.createInputController({
      isGameplayActive: function () {
        return state.screen === 'battle' &&
          !state.paused &&
          state.match &&
          state.match.phase === 'playing';
      },
      getPlayerBoard: function () {
        return state.match ? state.match.boards[0] : null;
      },
      onPauseToggle: function () {
        if (state.howToOpen) {
          setHowToOpen(false);
          return;
        }
        if (state.screen === 'battle' && state.match && state.match.phase !== 'matchOver') {
          setPaused(!state.paused);
        }
      }
    });

    inputCtrl.bindCanvasPointer(els.canvasP1);
    inputCtrl.bindTouchButtons(els.btnTide, els.btnSwap, els.btnRaise);

    function toggleBgm() {
      unlockAudioOnce();
      if (!audio) return;
      audio.setBgmMuted(!audio.isBgmMuted());
      updateAudioButtons();
    }
    function toggleSe() {
      unlockAudioOnce();
      if (!audio) return;
      audio.setSeMuted(!audio.isSeMuted());
      updateAudioButtons();
    }

    if (els.btnBgm) els.btnBgm.addEventListener('click', toggleBgm);
    if (els.btnSe) els.btnSe.addEventListener('click', toggleSe);
    if (els.btnPauseBgm) els.btnPauseBgm.addEventListener('click', toggleBgm);
    if (els.btnPauseSe) els.btnPauseSe.addEventListener('click', toggleSe);

    $('btn-to-select').addEventListener('click', function () {
      unlockAudioOnce();
      if (audio) {
        audio.playUiClick();
        audio.startBgm();
      }
      showScreen('select');
    });
    $('btn-open-howto').addEventListener('click', function () {
      unlockAudioOnce();
      if (audio) audio.playUiClick();
      setHowToOpen(true);
    });
    $('btn-close-howto').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      setHowToOpen(false);
    });
    $('btn-back-title').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      showScreen('title');
    });

    var oppBtns = document.querySelectorAll('[data-difficulty]');
    for (var i = 0; i < oppBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          startMatch(btn.getAttribute('data-difficulty'));
        });
      })(oppBtns[i]);
    }

    $('btn-pause').addEventListener('click', function () { setPaused(!state.paused); });
    $('btn-resume').addEventListener('click', function () { setPaused(false); });
    $('btn-restart').addEventListener('click', function () { startMatch(state.difficulty); });
    $('btn-quit-select').addEventListener('click', function () {
      state.paused = false;
      els.pauseOverlay.hidden = true;
      showScreen('select');
    });
    $('btn-rematch').addEventListener('click', function () { startMatch(state.difficulty); });
    $('btn-change-opp').addEventListener('click', function () {
      els.resultOverlay.hidden = true;
      showScreen('select');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.screen === 'battle' &&
          state.match && state.match.phase !== 'matchOver') {
        setPaused(true);
      }
    });

    window.addEventListener('resize', function () {
      if (state.screen === 'battle') renderBattleFrame();
      else if (state.screen === 'select') renderSelectPortraits();
      else if (state.screen === 'title') renderTitleShowcase();
    });

    updateAudioButtons();
    showScreen('title');
    root.requestAnimationFrame(loop);
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.App = {
    getState: function () { return state; },
    getAudioState: function () { return audio ? audio.getState() : null; },
    startMatch: startMatch
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
