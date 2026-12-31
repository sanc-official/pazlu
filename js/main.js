(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;
  var Core = root.SHIO.Core;
  var Cpu = root.SHIO.Cpu;
  var Render = root.SHIO.Render;
  var Input = root.SHIO.Input;
  var AudioMod = root.SHIO.Audio;
  var OnlineMod = root.SHIO.Online;

  var STEP_SEC = 1 / CONFIG.FPS;
  var STORAGE_STORY_CLEARED = 'shiodama_story_cleared';

  var state = {
    screen: 'title', // 'title' | 'select' | 'story-cutscene' | 'ending' | 'online-lobby' | 'online-setup' | 'battle'
    mode: 'cpu',     // 'cpu' | 'story' | 'online'
    howToOpen: false,
    paused: false,

    // Battle participants
    difficulty: 'easy',
    p1CharId: 'nagi',
    p2CharId: 'easy',
    p1Speed: 'normal',
    p2Speed: 'normal',
    cpuRiseSpeed: 'normal',
    stageTheme: 'dawn',
    bgmMode: 'battle',

    // Story progression
    storyIndex: 0,
    storyCutscenePhase: 'intro', // 'intro' | 'win'
    storyTotals: { totalTicks: 0, maxChain: 0, totalCleared: 0 },

    // Online state
    onlineSelfChar: 'nagi',
    onlineSelfSpeed: 'normal',
    onlineSelfReady: false,
    onlineSeat: 0,
    onlineSyncTick: 0,
    onlineLostSentRound: -1,
    onlineMatchedBanner: false,

    // Core match runtime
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
  var online = null;

  function $(id) {
    return document.getElementById(id);
  }

  function unlockAudioOnce() {
    if (audio) audio.unlock();
  }

  function isStoryCleared() {
    try {
      return window.localStorage.getItem(STORAGE_STORY_CLEARED) === '1';
    } catch (_) {
      return false;
    }
  }

  function markStoryCleared() {
    try {
      window.localStorage.setItem(STORAGE_STORY_CLEARED, '1');
    } catch (_) {}
  }

  function formatClock(ticks) {
    var totalSec = Math.floor((ticks || 0) / CONFIG.FPS);
    var mm = Math.floor(totalSec / 60);
    var ss = totalSec % 60;
    return mm + ':' + (ss < 10 ? '0' : '') + ss;
  }

  function getSpeedLabel(speedId) {
    var sp = CONFIG.RISE_SPEEDS && CONFIG.RISE_SPEEDS[speedId];
    return sp ? sp.label : '中';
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
    var screens = ['title', 'select', 'story-cutscene', 'ending', 'online-lobby', 'online-setup', 'battle'];
    for (var i = 0; i < screens.length; i++) {
      var el = $('screen-' + screens[i]);
      if (el) {
        var isTarget = (screens[i] === name);
        el.hidden = !isTarget;
      }
    }

    if (name === 'title') {
      if (els.titleClearBadge) els.titleClearBadge.hidden = !isStoryCleared();
      if (audio) {
        audio.setPinch(false);
        audio.stopBgm();
        updateAudioButtons();
      }
      renderTitleShowcase();
    } else if (name === 'select') {
      if (audio) {
        audio.setPinch(false);
        audio.startBgm('lobby');
        updateAudioButtons();
      }
      renderSelectPortraits();
    } else if (name === 'story-cutscene') {
      if (audio) {
        audio.setPinch(false);
        audio.startBgm('lobby');
        updateAudioButtons();
      }
      renderStoryCutscenePortraits();
    } else if (name === 'ending') {
      if (audio) {
        audio.setPinch(false);
        audio.startBgm('ending');
        updateAudioButtons();
      }
      Render.drawEndingStage(els.endingStageCanvas, state.animTimeSec);
    } else if (name === 'online-lobby') {
      if (audio) {
        audio.setPinch(false);
        audio.startBgm('lobby');
        updateAudioButtons();
      }
      Render.drawLobbyStage(els.lobbyStageCanvas, state.onlineSelfChar, state.animTimeSec, false);
    } else if (name === 'online-setup') {
      if (audio) {
        audio.setPinch(false);
        audio.startBgm('lobby');
        updateAudioButtons();
      }
      renderOnlineSetupPortraits();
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
    // Online matches stay live in the background; overlay acts as menu/audio drawer
    state.paused = (state.mode === 'online') ? false : paused;
    els.pauseOverlay.hidden = !paused;
    if (els.pauseHeading) {
      els.pauseHeading.textContent = state.mode === 'online' ? 'オンライン対戦メニュー' : '一時停止';
    }
    if ($('btn-restart')) {
      $('btn-restart').hidden = (state.mode === 'online');
    }
    if (audio && state.mode !== 'online') audio.setBgmPaused(paused);
    if (inputCtrl && state.mode !== 'online') inputCtrl.reset();
    updateAudioButtons();
  }

  function makeSeed() {
    var now = Date.now ? Date.now() : 12345;
    state.matchCounter++;
    return ((now & 0x7FFFFFFF) ^ Math.imul(state.matchCounter, 0x9E3779B1)) >>> 0;
  }

  // =========================================================================
  // Match Startup (CPU Free / Story / Online)
  // =========================================================================
  function startMatch(difficulty, opts) {
    opts = opts || {};
    unlockAudioOnce();
    var level = CONFIG.CPU_LEVELS[difficulty] || CONFIG.CPU_LEVELS.easy;
    state.mode = opts.mode || 'cpu';
    state.difficulty = level.id;
    state.p1CharId = opts.p1CharId || 'nagi';
    state.p2CharId = opts.p2CharId || level.charId || level.id;
    state.p1Speed = opts.p1Speed || state.cpuRiseSpeed || 'normal';
    state.p2Speed = opts.p2Speed || 'normal';
    state.stageTheme = opts.stageTheme || 'dawn';
    state.bgmMode = opts.bgmMode || (level.id === 'hard' ? 'boss' : 'battle');
    state.paused = false;
    state.resultShown = false;
    state.accumulator = 0;
    state.lastFrameMs = 0;
    state.lastCountdownSec = 4;

    var seed = opts.seed !== undefined ? opts.seed : makeSeed();
    state.match = Core.createMatch({
      seed: seed,
      numTypes: opts.numTypes || level.numTypes,
      targetWins: CONFIG.TARGET_WINS,
      countdownTicks: CONFIG.COUNTDOWN_TICKS,
      riseSpeeds: [state.p1Speed, state.p2Speed]
    });
    state.lastRound = 1;
    state.cpu = (state.mode === 'online')
      ? null
      : Cpu.createCpu(level.id, (seed ^ 0x45D9F3B) >>> 0);

    var p1Char = CONFIG.getCharacter(state.p1CharId);
    var p2Char = CONFIG.getCharacter(state.p2CharId);

    if (els.selfName) els.selfName.textContent = p1Char.name;
    if (els.selfSpeedBadge) els.selfSpeedBadge.textContent = 'あなた・押上げ' + getSpeedLabel(state.p1Speed);
    els.oppName.textContent = p2Char.name;
    if (state.mode === 'online') {
      els.oppLevelBadge.textContent = '相手・押上げ' + getSpeedLabel(state.p2Speed);
      if (els.modeBadge) {
        els.modeBadge.hidden = false;
        els.modeBadge.textContent = 'ONLINE 2P';
      }
    } else if (state.mode === 'story') {
      els.oppLevelBadge.textContent = level.label + '（' + level.numTypes + '種）';
      if (els.modeBadge) {
        els.modeBadge.hidden = false;
        els.modeBadge.textContent = 'STORY ' + (state.storyIndex + 1) + '/5';
      }
    } else {
      els.oppLevelBadge.textContent = level.label + '（' + level.numTypes + '種）';
      if (els.modeBadge) els.modeBadge.hidden = true;
    }

    els.pauseOverlay.hidden = true;
    els.resultOverlay.hidden = true;
    els.roundBanner.hidden = true;

    if (audio) {
      audio.setPinch(false);
      audio.startBgm(state.bgmMode);
    }
    if (Render.clearCutIns) Render.clearCutIns(els.cutinCanvas);
    if (inputCtrl) inputCtrl.reset();
    showScreen('battle');
    updateHud();
    renderBattleFrame(0);
    updateAudioButtons();
  }

  // =========================================================================
  // Story Mode Flow (5 Chibi Characters -> Grand Ending)
  // =========================================================================
  function startStoryMode() {
    unlockAudioOnce();
    if (audio) audio.playUiClick();
    state.mode = 'story';
    state.storyIndex = 0;
    state.storyTotals = { totalTicks: 0, maxChain: 0, totalCleared: 0 };
    openStoryCutscene(0, 'intro');
  }

  function openStoryCutscene(stageIndex, phase) {
    var st = CONFIG.STORY_STAGES[stageIndex];
    if (!st) {
      showEndingScreen();
      return;
    }
    state.storyIndex = stageIndex;
    state.storyCutscenePhase = phase || 'intro';
    var oppChar = CONFIG.getCharacter(st.charId);

    if (els.storyStagePill) {
      els.storyStagePill.textContent = 'STAGE ' + st.stage + ' / ' + CONFIG.STORY_STAGES.length + (st.isBoss ? ' FINAL' : '');
    }
    if (els.storyLocation) {
      els.storyLocation.textContent = st.location;
    }
    if (els.storyOppName) {
      els.storyOppName.textContent = oppChar.name;
    }

    // Update 5-stage progress roadmap
    var items = document.querySelectorAll('#story-progress-dots li');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.remove('is-done', 'is-current');
      if (i < stageIndex || (i === stageIndex && phase === 'win')) {
        items[i].classList.add('is-done');
      } else if (i === stageIndex) {
        items[i].classList.add('is-current');
      }
    }

    // Render dialogue lines
    var lines = phase === 'win' ? st.winLines : st.introLines;
    if (els.storyDialogueBox) {
      els.storyDialogueBox.innerHTML = '';
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j];
        var sp = CONFIG.getCharacter(line.speaker);
        var p = document.createElement('p');
        p.className = 'dialogue-line';
        var tag = document.createElement('span');
        tag.className = 'dialogue-speaker' + (line.speaker !== 'nagi' ? ' is-opp' : '');
        tag.textContent = sp.shortName + '：';
        p.appendChild(tag);
        p.appendChild(document.createTextNode(line.text));
        els.storyDialogueBox.appendChild(p);
      }
    }

    if (els.btnStoryGo) {
      if (phase === 'intro') {
        els.btnStoryGo.textContent = 'STAGE ' + st.stage + ' 対戦開始！';
      } else if (stageIndex >= CONFIG.STORY_STAGES.length - 1) {
        els.btnStoryGo.textContent = 'エンディングを見る ✨';
      } else {
        els.btnStoryGo.textContent = 'STAGE ' + (st.stage + 1) + ' へすすむ →';
      }
    }

    showScreen('story-cutscene');
  }

  function advanceFromStoryCutscene() {
    unlockAudioOnce();
    if (audio) audio.playUiClick();
    var st = CONFIG.STORY_STAGES[state.storyIndex];
    if (!st) {
      showEndingScreen();
      return;
    }
    if (state.storyCutscenePhase === 'intro') {
      startMatch(st.difficulty, {
        mode: 'story',
        p1CharId: 'nagi',
        p2CharId: st.charId,
        p1Speed: 'normal',
        p2Speed: 'normal',
        stageTheme: st.theme,
        bgmMode: st.bgmMode
      });
    } else {
      if (state.storyIndex + 1 >= CONFIG.STORY_STAGES.length) {
        showEndingScreen();
      } else {
        openStoryCutscene(state.storyIndex + 1, 'intro');
      }
    }
  }

  function showEndingScreen() {
    markStoryCleared();
    if (els.endingTime) els.endingTime.textContent = formatClock(state.storyTotals.totalTicks);
    if (els.endingMaxChain) els.endingMaxChain.textContent = state.storyTotals.maxChain + '連鎖';
    if (els.endingCleared) els.endingCleared.textContent = state.storyTotals.totalCleared + '個';
    showScreen('ending');
  }

  // =========================================================================
  // Online 2-Player Matchmaking, Setup & Real-Time Battle Sync
  // =========================================================================
  function initOnlineClient() {
    if (!OnlineMod) return;
    online = OnlineMod.createOnlineClient({
      onStatus: function (phase) {
        if (state.screen !== 'online-lobby') return;
        if (phase === 'connecting') {
          els.lobbyStatusTitle.textContent = '対戦サーバーへ接続中…';
          els.lobbyStatusSub.textContent = 'まもなくオンラインロビーへログインします。';
          els.lobbyErrorActions.hidden = true;
        } else if (phase === 'waiting') {
          els.lobbyStatusTitle.textContent = '対戦相手を待っています…（ロビー待機中）';
          els.lobbyStatusSub.textContent = '別の端末・別IPから「オンライン対戦」へログインすると、自動でマッチングしてキャラ選択画面へ進みます。';
          els.lobbyErrorActions.hidden = true;
        }
      },
      onWaiting: function (msg) {
        if (state.screen !== 'online-lobby') return;
        var cnt = msg.waitingCount || 1;
        els.lobbyStatusTitle.textContent = '対戦相手を待っています…（現在 ' + cnt + '人待機中）';
        els.lobbyErrorActions.hidden = true;
      },
      onMatched: function (ost) {
        state.onlineSeat = ost.seat;
        state.onlineSelfReady = false;
        state.onlineMatchedBanner = true;
        if (audio) audio.playReady();
        updateOnlineSetupUI(ost);
        showScreen('online-setup');
      },
      onSetupUpdate: function (ost) {
        state.onlineSeat = ost.seat;
        updateOnlineSetupUI(ost);
      },
      onMatchStart: function (msg) {
        startOnlineBattle(msg);
      },
      onOpponentState: function (msg) {
        if (state.mode !== 'online' || !state.match || !msg.s) return;
        Core.applySyncSnapshot(state.match.boards[1], msg.s);
      },
      onOpponentFx: function (msg) {
        if (state.mode !== 'online' || !state.match || !msg.events) return;
        var b1 = state.match.boards[1];
        b1.lastEvents = msg.events;
        Render.ingestBoardEvents(els.canvasP2, b1);
        processAudioForBoard(b1, false);
        processCutInsForBoard(b1, 1);
        b1.lastEvents = [];
      },
      onIncomingAttack: function (msg) {
        if (state.mode !== 'online' || !state.match) return;
        var val = Math.max(0, Number(msg.value) || 0);
        if (val <= 0) return;
        var b0 = state.match.boards[0];
        if (b0.incomingAttack === 0) {
          b0.incomingTimer = CONFIG.ATTACK_WARNING_TICKS;
        }
        b0.incomingAttack += val;
      },
      onRoundResult: function (msg) {
        if (state.mode !== 'online' || !state.match) return;
        var m = state.match;
        var selfSeat = state.onlineSeat;
        var oppSeat = selfSeat === 0 ? 1 : 0;
        m.wins[0] = (msg.wins && msg.wins[selfSeat]) || 0;
        m.wins[1] = (msg.wins && msg.wins[oppSeat]) || 0;
        m.roundWinner = msg.winnerSeat === -1 ? -1 : (msg.winnerSeat === selfSeat ? 0 : 1);
        m.phase = 'roundOver';
        m.phaseTimer = 90;
        state.onlineNextRoundSeed = msg.nextSeed || makeSeed();
        updateHud();
      },
      onMatchOver: function (msg) {
        if (state.mode !== 'online' || !state.match) return;
        var m = state.match;
        var selfSeat = state.onlineSeat;
        var oppSeat = selfSeat === 0 ? 1 : 0;
        m.wins[0] = (msg.wins && msg.wins[selfSeat]) || 0;
        m.wins[1] = (msg.wins && msg.wins[oppSeat]) || 0;
        m.matchWinner = msg.winnerSeat === selfSeat ? 0 : 1;
        m.phase = 'matchOver';
        updateHud();
      },
      onReturnSetup: function (ost) {
        state.onlineSelfReady = false;
        els.resultOverlay.hidden = true;
        els.pauseOverlay.hidden = true;
        els.roundBanner.hidden = true;
        updateOnlineSetupUI(ost);
        showScreen('online-setup');
      },
      onOpponentLeft: function () {
        handleOnlineAbort('対戦相手が退出しました。もう一度ロビーで相手を探せます。');
      },
      onDisconnect: function () {
        if (state.screen === 'online-lobby' || state.screen === 'online-setup' || (state.screen === 'battle' && state.mode === 'online')) {
          handleOnlineAbort('対戦サーバーとの接続が切れました。');
        }
      },
      onError: function (text) {
        if (state.screen === 'online-lobby') {
          els.lobbyStatusTitle.textContent = '接続できませんでした';
          els.lobbyStatusSub.textContent = text;
          els.lobbyErrorActions.hidden = false;
        }
      }
    });
  }

  function handleOnlineAbort(message) {
    els.pauseOverlay.hidden = true;
    els.resultOverlay.hidden = true;
    els.roundBanner.hidden = true;
    showScreen('online-lobby');
    els.lobbyStatusTitle.textContent = '接続が終了しました';
    els.lobbyStatusSub.textContent = message;
    els.lobbyErrorActions.hidden = false;
  }

  function enterOnlineLobby() {
    unlockAudioOnce();
    if (audio) audio.playUiClick();
    state.mode = 'online';
    state.onlineSelfReady = false;
    showScreen('online-lobby');
    if (online) {
      online.connect(state.onlineSelfChar, state.onlineSelfSpeed);
    }
  }

  function updateOnlineSetupUI(ost) {
    if (!ost || !ost.players) return;
    var selfSeat = ost.seat === 1 ? 1 : 0;
    var oppSeat = selfSeat === 0 ? 1 : 0;
    var me = ost.players[selfSeat] || { charId: state.onlineSelfChar, speed: state.onlineSelfSpeed, ready: false };
    var opp = ost.players[oppSeat] || { charId: 'easy', speed: 'normal', ready: false };

    state.onlineSelfChar = me.charId || state.onlineSelfChar;
    state.onlineSelfSpeed = me.speed || state.onlineSelfSpeed;
    state.onlineSelfReady = Boolean(me.ready);
    state.p1CharId = state.onlineSelfChar;
    state.p2CharId = opp.charId || 'easy';

    var meChar = CONFIG.getCharacter(me.charId);
    var oppChar = CONFIG.getCharacter(opp.charId);

    if (els.setupSelfName) els.setupSelfName.textContent = meChar.name;
    if (els.setupSelfMeta) {
      els.setupSelfMeta.textContent = '押上げ：' + getSpeedLabel(me.speed) + ' ／ ' + (me.ready ? '★ START準備OK!' : '選択中');
    }
    if (els.onlineSlotSelf) els.onlineSlotSelf.classList.toggle('is-ready', Boolean(me.ready));

    if (els.setupOppName) els.setupOppName.textContent = oppChar.name;
    if (els.setupOppMeta) {
      els.setupOppMeta.textContent = '押上げ：' + getSpeedLabel(opp.speed) + ' ／ ' + (opp.ready ? '★ START準備OK!' : '選択中');
    }
    if (els.onlineSlotOpp) els.onlineSlotOpp.classList.toggle('is-ready', Boolean(opp.ready));

    // Sync active highlight on character cards
    var charBtns = document.querySelectorAll('[data-char]');
    for (var i = 0; i < charBtns.length; i++) {
      var active = charBtns[i].getAttribute('data-char') === state.onlineSelfChar;
      charBtns[i].classList.toggle('is-selected', active);
      charBtns[i].setAttribute('aria-pressed', String(active));
    }

    // Sync active highlight on speed buttons
    var spBtns = document.querySelectorAll('[data-online-speed]');
    for (var j = 0; j < spBtns.length; j++) {
      var spActive = spBtns[j].getAttribute('data-online-speed') === state.onlineSelfSpeed;
      spBtns[j].classList.toggle('is-selected', spActive);
      spBtns[j].setAttribute('aria-pressed', String(spActive));
    }

    if (els.btnOnlineStart) {
      els.btnOnlineStart.textContent = me.ready ? '準備OK！（押すと変更にもどる）' : 'START（準備OK）';
      els.btnOnlineStart.classList.toggle('is-waiting', Boolean(me.ready));
    }
    if (els.setupWaitHint) {
      if (me.ready && !opp.ready) {
        els.setupWaitHint.textContent = '相手がSTARTを押すのを待っています…';
      } else if (!me.ready && opp.ready) {
        els.setupWaitHint.textContent = '相手は準備OKです！あなたもSTARTを押してください';
      } else {
        els.setupWaitHint.textContent = 'キャラと押上げスピード（遅・中・早）をえらんでSTART！';
      }
    }
    renderOnlineSetupPortraits();
  }

  function startOnlineBattle(msg) {
    var selfSeat = state.onlineSeat === 1 ? 1 : 0;
    var oppSeat = selfSeat === 0 ? 1 : 0;
    var me = (msg.players && msg.players[selfSeat]) || { charId: state.onlineSelfChar, speed: state.onlineSelfSpeed };
    var opp = (msg.players && msg.players[oppSeat]) || { charId: state.p2CharId, speed: 'normal' };

    state.onlineSyncTick = 0;
    state.onlineLostSentRound = -1;
    state.onlineNextRoundSeed = msg.seed || makeSeed();

    var seedForSelf = ((msg.seed || 12345) ^ (selfSeat === 0 ? 0x11111111 : 0x22222222)) >>> 0;
    startMatch('normal', {
      mode: 'online',
      seed: seedForSelf,
      numTypes: msg.numTypes || CONFIG.NORMAL_TYPES,
      p1CharId: me.charId || 'nagi',
      p2CharId: opp.charId || 'easy',
      p1Speed: me.speed || 'normal',
      p2Speed: opp.speed || 'normal',
      stageTheme: 'online',
      bgmMode: 'battle'
    });
  }

  // =========================================================================
  // Portrait & Showcase Renderers
  // =========================================================================
  function renderTitleShowcase() {
    Render.drawCharacterBust($('title-bust-nagi'), 'nagi', 'normal', state.animTimeSec);
    for (var i = 0; i < CONFIG.GLASS_TYPES.length; i++) {
      var c = $('title-gem-' + i);
      if (c) Render.drawGlassSwatch(c, i);
    }
  }

  function renderSelectPortraits() {
    var ids = ['easy', 'goro', 'normal', 'lulu', 'hard'];
    for (var i = 0; i < ids.length; i++) {
      Render.drawCharacterBust($('select-bust-' + ids[i]), ids[i], 'normal', state.animTimeSec + i * 0.3);
    }
  }

  function renderStoryCutscenePortraits() {
    var st = CONFIG.STORY_STAGES[state.storyIndex];
    if (!st) return;
    var p1Expr = state.storyCutscenePhase === 'win' ? 'win' : 'normal';
    var p2Expr = state.storyCutscenePhase === 'win' ? 'lose' : 'normal';
    Render.drawCharacterBust($('story-bust-p1'), 'nagi', p1Expr, state.animTimeSec);
    Render.drawCharacterBust($('story-bust-p2'), st.charId, p2Expr, state.animTimeSec + 0.35);
  }

  function renderOnlineSetupPortraits() {
    var ost = online ? online.getState() : null;
    var selfSeat = state.onlineSeat === 1 ? 1 : 0;
    var oppSeat = selfSeat === 0 ? 1 : 0;
    var me = ost && ost.players ? ost.players[selfSeat] : { charId: state.onlineSelfChar, ready: state.onlineSelfReady };
    var opp = ost && ost.players ? ost.players[oppSeat] : { charId: state.p2CharId, ready: false };

    Render.drawCharacterBust($('setup-bust-self'), me.charId || 'nagi', me.ready ? 'win' : 'normal', state.animTimeSec);
    Render.drawCharacterBust($('setup-bust-opp'), opp.charId || 'easy', opp.ready ? 'win' : 'normal', state.animTimeSec + 0.4);

    var ids = ['nagi', 'easy', 'goro', 'normal', 'lulu', 'hard'];
    for (var i = 0; i < ids.length; i++) {
      Render.drawCharacterBust($('pick-bust-' + ids[i]), ids[i], 'normal', state.animTimeSec + i * 0.25);
    }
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

  // =========================================================================
  // Audio Event Routing (Movement, Landing, Pop, Chain, Attacks)
  // =========================================================================
  function processAudioForBoard(board, isPlayer) {
    if (!audio || !board || !board.lastEvents) return;
    var events = board.lastEvents;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'move' && isPlayer) {
        audio.playMove();
      } else if (ev.type === 'swapStart' && isPlayer) {
        audio.playSwap();
      } else if (ev.type === 'swapBlocked' && isPlayer) {
        audio.playSwapBlocked();
      } else if (ev.type === 'land' && isPlayer) {
        audio.playLand();
      } else if (ev.type === 'rise' && ev.manual && isPlayer) {
        audio.playManualRise();
      } else if (ev.type === 'match' && isPlayer) {
        audio.playMatchLock(ev.chain);
      } else if (ev.type === 'pop') {
        if (isPlayer || ev.index === 0) {
          audio.playPop(ev.chain, ev.index);
        }
      } else if (ev.type === 'seaweedUnwrapTotal' && isPlayer) {
        audio.playSeaweedUnwrap();
      } else if (ev.type === 'garbageLand') {
        audio.playGarbageLand(ev.width);
      } else if (ev.type === 'garbageThawStart') {
        if (audio.playGarbageThawStart && isPlayer) {
          audio.playGarbageThawStart();
        }
      } else if (ev.type === 'garbageThawPop') {
        if (isPlayer || ev.index === 0) {
          audio.playGarbageThawPop(ev.index);
        }
      } else if (ev.type === 'tideFlipStart') {
        audio.playTideFlip();
      } else if (ev.type === 'damage') {
        audio.playDamage();
      } else if (ev.type === 'swell') {
        audio.playSwell();
      } else if (ev.type === 'offset') {
        audio.playOffset();
      } else if (ev.type === 'stopExtend' && isPlayer) {
        audio.playStopExtend();
      }
    }
  }

  function processCutInsForBoard(board, side) {
    if (!board || !board.lastEvents || !els.cutinCanvas || !Render.triggerCutIn) return;
    var isMobile = window.innerWidth < 900;
    var events = board.lastEvents;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'match' && ev.chain >= 2) {
        if (isMobile && side === 1 && ev.chain < 3) continue;
        var charId = side === 0 ? state.p1CharId : state.p2CharId;
        Render.triggerCutIn(els.cutinCanvas, side, charId, ev.chain);
        if (audio && audio.playSpecialCutIn) {
          audio.playSpecialCutIn(ev.chain, side === 0);
        }
      }
    }
  }

  // =========================================================================
  // HUD & Result Overlay
  // =========================================================================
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

    if (els.btnTideProgress) {
      els.btnTideProgress.style.height = g0Pct + '%';
    }

    els.p2TideFill.style.width = g1Pct + '%';
    els.p2TideText.textContent = b1.tideTimer > 0
      ? ('潮返し中 ' + (b1.tideTimer / CONFIG.FPS).toFixed(1) + 's')
      : ('潮 ' + b1.tideGauge + '/' + CONFIG.TIDE_GAUGE_MAX);

    var tideReady = (m.phase === 'playing') && b0.tideGauge >= CONFIG.TIDE_GAUGE_MAX && b0.tideTimer === 0;
    els.btnTide.disabled = !tideReady;
    els.btnTide.classList.toggle('is-ready', tideReady);

    function formatIncomingBarsLabel(atkVal) {
      var bars = Core.calcGarbageBarsForAttack ? Core.calcGarbageBarsForAttack(atkVal) : [];
      if (bars.length === 0) return 'お邪魔バー';
      var fullCount = 0;
      var halfCount = 0;
      for (var bi = 0; bi < bars.length; bi++) {
        if (bars[bi] >= CONFIG.COLS) fullCount++;
        else halfCount++;
      }
      if (fullCount > 0 && halfCount > 0) {
        return 'お邪魔 ' + fullCount + '行+バー(' + (CONFIG.GARBAGE_HALF_WIDTH || 4) + ')';
      }
      if (fullCount > 0) {
        return 'お邪魔 ' + fullCount + '行バー';
      }
      return 'お邪魔 バー(' + bars[0] + ')';
    }

    if (b0.incomingAttack > 0) {
      var sec0 = (b0.incomingTimer / CONFIG.FPS).toFixed(1);
      els.attackNotice.className = 'attack-notice is-incoming-p1';
      els.attackNotice.textContent = '◀ ' + formatIncomingBarsLabel(b0.incomingAttack) + ' ' + sec0 + 's';
    } else if (b1.incomingAttack > 0) {
      var sec1 = (b1.incomingTimer / CONFIG.FPS).toFixed(1);
      els.attackNotice.className = 'attack-notice is-incoming-p2';
      els.attackNotice.textContent = formatIncomingBarsLabel(b1.incomingAttack) + ' ' + sec1 + 's ▶';
    } else {
      els.attackNotice.className = 'attack-notice is-calm';
      els.attackNotice.textContent = (Core.isBoardPinch(b0) || Core.isBoardPinch(b1))
        ? '⚠ ピンチ！テンポUP'
        : '波おだやか';
    }

    els.matchClock.textContent = formatClock(b0.elapsedTicks);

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
      var p1C = CONFIG.getCharacter(state.p1CharId);
      var p2C = CONFIG.getCharacter(state.p2CharId);
      els.roundBanner.hidden = false;
      els.roundBannerTitle.textContent = '第' + m.round + '本 決着';
      if (m.roundWinner === 0) {
        els.roundBannerSub.textContent = p1C.shortName + ' が1本先取！';
      } else if (m.roundWinner === 1) {
        els.roundBannerSub.textContent = p2C.shortName + ' が1本取った';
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
    var p1Char = CONFIG.getCharacter(state.p1CharId);
    var p2Char = CONFIG.getCharacter(state.p2CharId);
    var playerWon = m.matchWinner === 0;

    if (audio) {
      audio.setPinch(false);
      audio.stopBgm();
      if (playerWon) audio.playWin();
      else audio.playLose();
      updateAudioButtons();
    }

    if (state.mode === 'story') {
      state.storyTotals.totalTicks += m.boards[0].elapsedTicks;
      state.storyTotals.maxChain = Math.max(state.storyTotals.maxChain, m.boards[0].maxChainSeen);
      state.storyTotals.totalCleared += m.boards[0].totalCleared;
    }

    els.resultTitle.textContent = playerWon ? '勝ち！' : '負け…';
    els.resultTitle.className = 'result-title ' + (playerWon ? 'is-win' : 'is-lose');
    els.resultScore.textContent = p1Char.shortName + ' ' + m.wins[0] + ' - ' + m.wins[1] + ' ' + p2Char.shortName;
    els.resultStats.textContent = '最大連鎖: ' + m.boards[0].maxChainSeen + ' ／ 砕いたストーン: ' + m.boards[0].totalCleared + '個';

    var btnPrimary = $('btn-rematch');
    var btnSecondary = $('btn-change-opp');
    if (state.mode === 'story') {
      if (playerWon) {
        btnPrimary.textContent = (state.storyIndex >= CONFIG.STORY_STAGES.length - 1)
          ? '最終決着へ ✨'
          : '勝利会話・次の相手へ →';
        btnSecondary.textContent = 'TOPへもどる';
      } else {
        btnPrimary.textContent = 'このステージに再挑戦';
        btnSecondary.textContent = 'TOPへもどる';
      }
    } else if (state.mode === 'online') {
      btnPrimary.textContent = 'もう一度対戦（キャラ選択へ）';
      btnSecondary.textContent = '退出してTOPへ';
    } else {
      btnPrimary.textContent = 'もう一度';
      btnSecondary.textContent = '相手を変える';
    }

    els.resultOverlay.hidden = false;
    Render.drawCharacterBust(els.resultBustP1, state.p1CharId, playerWon ? 'win' : 'lose', state.animTimeSec);
    Render.drawCharacterBust(els.resultBustP2, state.p2CharId, playerWon ? 'lose' : 'win', state.animTimeSec);
  }

  function renderBattleFrame(dtSec) {
    var m = state.match;
    if (!m) return;
    var b0 = m.boards[0];
    var b1 = m.boards[1];
    var isCompactOpp = window.innerWidth < 900;
    var dtScale = dtSec ? (dtSec * CONFIG.FPS) : 1;

    Render.drawBoard(els.canvasP1, b0, {
      showCursor: true,
      compact: false,
      showSwipeHints: isCompactOpp,
      touchFeedback: inputCtrl ? inputCtrl.getTouchFeedback() : null,
      garbageCharId: state.p2CharId,
      dtScale: dtScale
    });
    Render.drawBoard(els.canvasP2, b1, {
      showCursor: !isCompactOpp,
      compact: isCompactOpp,
      garbageCharId: state.p1CharId,
      dtScale: dtScale
    });
    Render.drawBattleStage(els.stageCanvas, m, {
      p1CharId: state.p1CharId,
      p2CharId: state.p2CharId,
      theme: state.stageTheme
    }, state.animTimeSec);

    if (state.resultShown) {
      var playerWon = m.matchWinner === 0;
      Render.drawCharacterBust(els.resultBustP1, state.p1CharId, playerWon ? 'win' : 'lose', state.animTimeSec);
      Render.drawCharacterBust(els.resultBustP2, state.p2CharId, playerWon ? 'lose' : 'win', state.animTimeSec);
    }

    if (els.cutinCanvas && Render.drawCutIns) {
      var lr = els.cutinCanvas.getBoundingClientRect();
      var p1r = els.canvasP1.getBoundingClientRect();
      var p2r = els.canvasP2.getBoundingClientRect();
      Render.drawCutIns(els.cutinCanvas, {
        timeSec: state.animTimeSec,
        dtSec: dtSec || 0,
        rects: [
          { x: p1r.left - lr.left, y: p1r.top - lr.top, w: p1r.width, h: p1r.height },
          { x: p2r.left - lr.left, y: p2r.top - lr.top, w: p2r.width, h: p2r.height }
        ],
        isMobile: isCompactOpp
      });
    }
  }

  // =========================================================================
  // 60Hz Fixed Logic Loop (Offline CPU / Story & Real-Time Online)
  // =========================================================================
  function tickOnlineLogic() {
    var m = state.match;
    if (!m || m.phase === 'matchOver') return;
    m.totalTicks++;

    if (m.phase === 'countdown') {
      m.phaseTimer--;
      if (m.phaseTimer <= 0) {
        m.phase = 'playing';
      }
      updateHud();
      return;
    }

    if (m.phase === 'roundOver') {
      m.phaseTimer--;
      if (m.phaseTimer <= 0) {
        m.round++;
        state.lastRound = m.round;
        state.lastCountdownSec = 4;
        state.onlineLostSentRound = -1;
        var baseSeed = state.onlineNextRoundSeed || makeSeed();
        var selfSeed = (baseSeed ^ (state.onlineSeat === 0 ? 0x11111111 : 0x22222222)) >>> 0;
        var oppSeed = (baseSeed ^ (state.onlineSeat === 0 ? 0x22222222 : 0x11111111)) >>> 0;
        m.boards = [
          Core.createBoard({ seed: selfSeed, numTypes: m.numTypes, riseSpeed: state.p1Speed }),
          Core.createBoard({ seed: oppSeed, numTypes: m.numTypes, riseSpeed: state.p2Speed })
        ];
        m.roundWinner = -1;
        m.phase = 'countdown';
        m.phaseTimer = CONFIG.COUNTDOWN_TICKS;
        if (Render.clearCutIns) Render.clearCutIns(els.cutinCanvas);
        if (inputCtrl) inputCtrl.reset();
      }
      updateHud();
      return;
    }

    var b0 = m.boards[0];
    var b1 = m.boards[1];
    var in0 = inputCtrl.consumeTickInput(b0);
    var atk0 = Core.stepBoard(b0, in0);

    // Local offset against own pending incoming attacks; send excess immediately to opponent!
    if (atk0 > 0 && b0.incomingAttack > 0) {
      var cancel = Math.min(atk0, b0.incomingAttack);
      b0.incomingAttack -= cancel;
      atk0 -= cancel;
      if (b0.incomingAttack === 0) b0.incomingTimer = 0;
      b0.counterAnimTimer = Math.max(b0.counterAnimTimer || 0, 28);
      b0.lastEvents.push({ type: 'offset', value: cancel });
    }
    if (atk0 > 0 && online) {
      online.sendAttack(atk0);
    }

    // Deliver pending incoming attack to self once warning timer completes
    if (b0.incomingAttack > 0) {
      if (b0.incomingTimer > 0) b0.incomingTimer--;
      if (b0.incomingTimer === 0 && b0.matchGroups.length === 0 &&
          (!b0.thawGroups || b0.thawGroups.length === 0) && b0.tideTimer === 0) {
        var deliver = b0.incomingAttack;
        b0.incomingAttack = 0;
        Core.applyAttackToBoard(b0, deliver);
      }
    }

    Render.ingestBoardEvents(els.canvasP1, b0);
    processAudioForBoard(b0, true);
    processCutInsForBoard(b0, 0);

    // Relay notable visual/audio events to opponent's mini board immediately
    if (online && b0.lastEvents.length > 0) {
      var relay = [];
      for (var i = 0; i < b0.lastEvents.length; i++) {
        var ev = b0.lastEvents[i];
        if (ev.type === 'pop' || ev.type === 'match' || ev.type === 'tideFlipStart' ||
            ev.type === 'damage' || ev.type === 'swell' || ev.type === 'offset' ||
            ev.type === 'stopExtend' || ev.type === 'garbageLand' ||
            ev.type === 'garbageThawStart' || ev.type === 'garbageThawPop') {
          relay.push(ev);
        }
      }
      if (relay.length > 0) online.sendFx(relay);
    }

    // Report loss once per round to authoritative room coordinator
    if (b0.lost && state.onlineLostSentRound !== m.round && online) {
      state.onlineLostSentRound = m.round;
      online.sendRoundLost(m.round);
    }

    // Stream compact board snapshot at ~15Hz (every 4 ticks)
    state.onlineSyncTick++;
    if (online && (state.onlineSyncTick % 4 === 0 || b0.lost)) {
      online.sendBoardState(Core.exportSyncSnapshot(b0));
    }

    if (audio && m.phase === 'playing') {
      var pinchNow = Core.isBoardPinch(b0) || Core.isBoardPinch(b1);
      if (pinchNow !== audio.isPinch()) {
        audio.setPinch(pinchNow);
        updateAudioButtons();
      }
    }
    updateHud();
  }

  function tickLogic() {
    var m = state.match;
    if (!m || state.screen !== 'battle') return;
    if (m.phase === 'matchOver') return;

    if (state.mode === 'online') {
      tickOnlineLogic();
      return;
    }

    if (state.paused) return;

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

    Render.ingestBoardEvents(els.canvasP1, m.boards[0]);
    Render.ingestBoardEvents(els.canvasP2, m.boards[1]);
    processAudioForBoard(m.boards[0], true);
    processAudioForBoard(m.boards[1], false);
    processCutInsForBoard(m.boards[0], 0);
    processCutInsForBoard(m.boards[1], 1);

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
    els.btnBgm.setAttribute('data-audio-mode', st.bgmMode || '');
  }

  function loop(nowMs) {
    state.animTimeSec = nowMs / 1000;
    if (audio && state.screen !== 'title') {
      syncAudioDiagnostics();
    }

    if (state.screen === 'battle' && state.match && (!state.paused || state.mode === 'online')) {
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
      } else if (state.screen === 'story-cutscene') {
        renderStoryCutscenePortraits();
      } else if (state.screen === 'ending') {
        Render.drawEndingStage(els.endingStageCanvas, state.animTimeSec);
      } else if (state.screen === 'online-lobby') {
        Render.drawLobbyStage(els.lobbyStageCanvas, state.onlineSelfChar, state.animTimeSec, false);
      } else if (state.screen === 'online-setup') {
        renderOnlineSetupPortraits();
      }
    }
    root.requestAnimationFrame(loop);
  }

  // =========================================================================
  // Initialization & Event Wiring
  // =========================================================================
  function init() {
    audio = AudioMod ? AudioMod.createAudioManager() : null;
    initOnlineClient();

    els.titleClearBadge = $('title-clear-badge');
    els.howtoModal = $('modal-howto');
    els.pauseOverlay = $('overlay-pause');
    els.pauseHeading = $('pause-heading');
    els.resultOverlay = $('overlay-result');
    els.roundBanner = $('overlay-banner');
    els.roundBannerTitle = $('banner-title');
    els.roundBannerSub = $('banner-sub');

    els.storyStagePill = $('story-stage-pill');
    els.storyLocation = $('story-location');
    els.storyOppName = $('story-opp-name');
    els.storyDialogueBox = $('story-dialogue-box');
    els.btnStoryGo = $('btn-story-go');

    els.endingStageCanvas = $('ending-stage-canvas');
    els.endingTime = $('ending-time');
    els.endingMaxChain = $('ending-max-chain');
    els.endingCleared = $('ending-cleared');

    els.lobbyStageCanvas = $('lobby-stage-canvas');
    els.lobbyStatusTitle = $('lobby-status-title');
    els.lobbyStatusSub = $('lobby-status-sub');
    els.lobbyErrorActions = $('lobby-error-actions');

    els.onlineSlotSelf = $('online-slot-self');
    els.onlineSlotOpp = $('online-slot-opp');
    els.setupSelfName = $('setup-self-name');
    els.setupSelfMeta = $('setup-self-meta');
    els.setupOppName = $('setup-opp-name');
    els.setupOppMeta = $('setup-opp-meta');
    els.btnOnlineStart = $('btn-online-start');
    els.setupWaitHint = $('setup-wait-hint');

    els.canvasP1 = $('canvas-p1');
    els.canvasP2 = $('canvas-p2');
    els.stageCanvas = $('battle-stage');
    els.cutinCanvas = $('cutin-canvas');

    els.modeBadge = $('mode-badge');
    els.selfName = $('self-name');
    els.selfSpeedBadge = $('self-speed-badge');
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
    els.btnTideProgress = $('btn-tide-progress');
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
          (!state.paused || state.mode === 'online') &&
          state.match &&
          state.match.phase === 'playing';
      },
      isBattleScreen: function () {
        return state.screen === 'battle';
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
          var isCurrentlyOpen = !els.pauseOverlay.hidden;
          setPaused(!isCurrentlyOpen);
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

    // ---- TOP Buttons ----
    $('btn-start-story').addEventListener('click', startStoryMode);
    $('btn-start-online').addEventListener('click', enterOnlineLobby);
    $('btn-to-select').addEventListener('click', function () {
      unlockAudioOnce();
      if (audio) audio.playUiClick();
      state.mode = 'cpu';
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

    // ---- Story Buttons ----
    $('btn-story-go').addEventListener('click', advanceFromStoryCutscene);
    $('btn-story-quit').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      showScreen('title');
    });
    $('btn-ending-replay').addEventListener('click', startStoryMode);
    $('btn-ending-title').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      showScreen('title');
    });

    // ---- CPU Free Select Buttons ----
    var cpuSpeedBtns = document.querySelectorAll('[data-cpu-speed]');
    for (var s = 0; s < cpuSpeedBtns.length; s++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          unlockAudioOnce();
          if (audio) audio.playUiClick();
          state.cpuRiseSpeed = btn.getAttribute('data-cpu-speed');
          for (var k = 0; k < cpuSpeedBtns.length; k++) {
            var sel = cpuSpeedBtns[k] === btn;
            cpuSpeedBtns[k].classList.toggle('is-selected', sel);
            cpuSpeedBtns[k].setAttribute('aria-pressed', String(sel));
          }
        });
      })(cpuSpeedBtns[s]);
    }

    var oppBtns = document.querySelectorAll('[data-difficulty]');
    for (var i = 0; i < oppBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var diff = btn.getAttribute('data-difficulty');
          var st = CONFIG.STORY_STAGES.find(function (x) { return x.difficulty === diff; });
          startMatch(diff, {
            mode: 'cpu',
            p1Speed: state.cpuRiseSpeed,
            stageTheme: st ? st.theme : 'dawn'
          });
        });
      })(oppBtns[i]);
    }

    // ---- Online Lobby & Setup Buttons ----
    $('btn-online-cancel').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      if (online) online.disconnect();
      showScreen('title');
    });
    $('btn-online-retry').addEventListener('click', enterOnlineLobby);
    $('btn-online-leave').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      if (online) online.disconnect();
      showScreen('title');
    });

    var charPickBtns = document.querySelectorAll('[data-char]');
    for (var c = 0; c < charPickBtns.length; c++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          unlockAudioOnce();
          if (audio) audio.playUiClick();
          state.onlineSelfChar = btn.getAttribute('data-char');
          state.onlineSelfReady = false;
          if (online) {
            online.sendSelect(state.onlineSelfChar, state.onlineSelfSpeed);
            online.sendReady(false);
          }
        });
      })(charPickBtns[c]);
    }

    var onlineSpeedBtns = document.querySelectorAll('[data-online-speed]');
    for (var sp = 0; sp < onlineSpeedBtns.length; sp++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          unlockAudioOnce();
          if (audio) audio.playUiClick();
          state.onlineSelfSpeed = btn.getAttribute('data-online-speed');
          state.onlineSelfReady = false;
          if (online) {
            online.sendSelect(state.onlineSelfChar, state.onlineSelfSpeed);
            online.sendReady(false);
          }
        });
      })(onlineSpeedBtns[sp]);
    }

    $('btn-online-start').addEventListener('click', function () {
      unlockAudioOnce();
      state.onlineSelfReady = !state.onlineSelfReady;
      if (audio) {
        if (state.onlineSelfReady) audio.playReady();
        else audio.playUiClick();
      }
      if (online) {
        online.sendSelect(state.onlineSelfChar, state.onlineSelfSpeed);
        online.sendReady(state.onlineSelfReady);
      }
    });

    // ---- Battle Overlays ----
    $('btn-pause').addEventListener('click', function () {
      var isCurrentlyOpen = !els.pauseOverlay.hidden;
      setPaused(!isCurrentlyOpen);
    });
    $('btn-resume').addEventListener('click', function () { setPaused(false); });
    $('btn-restart').addEventListener('click', function () {
      if (state.mode === 'story') {
        var st = CONFIG.STORY_STAGES[state.storyIndex];
        startMatch(st.difficulty, {
          mode: 'story',
          p1CharId: 'nagi',
          p2CharId: st.charId,
          stageTheme: st.theme,
          bgmMode: st.bgmMode
        });
      } else {
        startMatch(state.difficulty, { mode: 'cpu', p1Speed: state.cpuRiseSpeed, stageTheme: state.stageTheme });
      }
    });
    $('btn-quit-select').addEventListener('click', function () {
      state.paused = false;
      els.pauseOverlay.hidden = true;
      if (state.mode === 'online') {
        if (online) online.disconnect();
        showScreen('title');
      } else if (state.mode === 'story') {
        showScreen('title');
      } else {
        showScreen('select');
      }
    });

    $('btn-rematch').addEventListener('click', function () {
      unlockAudioOnce();
      if (audio) audio.playUiClick();
      els.resultOverlay.hidden = true;
      var m = state.match;
      var playerWon = m && m.matchWinner === 0;
      if (state.mode === 'story') {
        if (playerWon) {
          openStoryCutscene(state.storyIndex, 'win');
        } else {
          var st = CONFIG.STORY_STAGES[state.storyIndex];
          startMatch(st.difficulty, {
            mode: 'story',
            p1CharId: 'nagi',
            p2CharId: st.charId,
            stageTheme: st.theme,
            bgmMode: st.bgmMode
          });
        }
      } else if (state.mode === 'online') {
        if (online) online.sendRematch();
      } else {
        startMatch(state.difficulty, { mode: 'cpu', p1Speed: state.cpuRiseSpeed, stageTheme: state.stageTheme });
      }
    });

    $('btn-change-opp').addEventListener('click', function () {
      if (audio) audio.playUiClick();
      els.resultOverlay.hidden = true;
      if (state.mode === 'online') {
        if (online) online.disconnect();
        showScreen('title');
      } else if (state.mode === 'story') {
        showScreen('title');
      } else {
        showScreen('select');
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.screen === 'battle' && state.mode !== 'online' &&
          state.match && state.match.phase !== 'matchOver') {
        setPaused(true);
      }
    });

    window.addEventListener('resize', function () {
      if (state.screen === 'battle') renderBattleFrame(0);
      else if (state.screen === 'select') renderSelectPortraits();
      else if (state.screen === 'title') renderTitleShowcase();
      else if (state.screen === 'story-cutscene') renderStoryCutscenePortraits();
      else if (state.screen === 'ending') Render.drawEndingStage(els.endingStageCanvas, state.animTimeSec);
      else if (state.screen === 'online-lobby') Render.drawLobbyStage(els.lobbyStageCanvas, state.onlineSelfChar, state.animTimeSec, false);
      else if (state.screen === 'online-setup') renderOnlineSetupPortraits();
    });

    updateAudioButtons();
    var previewMode = null;
    try {
      previewMode = new URLSearchParams(window.location.search || '').get('preview');
    } catch (_) {}
    if (previewMode === 'ending') {
      state.storyTotals = { totalTicks: 18420, maxChain: 5, totalCleared: 312 };
      showScreen('ending');
      if (els.endingTime) els.endingTime.textContent = formatClock(state.storyTotals.totalTicks);
      if (els.endingMaxChain) els.endingMaxChain.textContent = state.storyTotals.maxChain + '連鎖';
      if (els.endingCleared) els.endingCleared.textContent = state.storyTotals.totalCleared + '個';
    } else if (previewMode === 'battle-fx') {
      startMatch('goro', { mode: 'cpu', p1Speed: 'slow', stageTheme: 'forge' });
      state.match.phase = 'playing';
      state.match.phaseTimer = 0;
      var pb0 = state.match.boards[0];
      var pb1 = state.match.boards[1];
      var gLower = pb0.nextGarbageId++;
      var gUpper = pb0.nextGarbageId++;
      for (var pc = 0; pc < CONFIG.COLS; pc++) {
        pb0.grid[5][pc] = Core.createCell((pc * 2 + 1) % 5, { seaweed: true, garbageId: gUpper });
        pb0.grid[6][pc] = Core.createCell((pc + 2) % 5, { seaweed: true, garbageId: gLower });
      }
      pb0.grid[7][0] = Core.createCell(0);
      pb0.grid[7][1] = Core.createCell(0);
      pb0.grid[7][2] = Core.createCell(0);
      pb0.chainCount = 3;
      pb0.attackAnimTimer = 42;
      pb0.attackStrength = 3;
      pb1.incomingAttack = 6;
      pb1.incomingTimer = 78;
      pb1.counterAnimTimer = 26;
      updateHud();
    } else if (previewMode === 'cutin') {
      startMatch('hard', { mode: 'cpu', p1Speed: 'slow', stageTheme: 'storm' });
      state.match.phase = 'playing';
      state.match.phaseTimer = 0;
      updateHud();
      if (Render.triggerCutIn) {
        Render.triggerCutIn(els.cutinCanvas, 0, 'nagi', 2);
        window.setTimeout(function () {
          Render.triggerCutIn(els.cutinCanvas, 0, 'nagi', 3);
        }, 500);
        window.setTimeout(function () {
          Render.triggerCutIn(els.cutinCanvas, 1, 'hard', 4);
        }, 2400);
      }
    } else {
      showScreen('title');
    }
    root.requestAnimationFrame(loop);
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.App = {
    getState: function () { return state; },
    getAudioState: function () { return audio ? audio.getState() : null; },
    startMatch: startMatch,
    startStoryMode: startStoryMode,
    showEndingScreen: showEndingScreen
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
