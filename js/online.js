(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;

  function resolveWsUrl() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      var override = params.get('ws');
      if (override && (/^wss?:\/\//i.test(override))) {
        return override;
      }
    } catch (_) {}
    return CONFIG.ONLINE_WS_URL;
  }

  function createOnlineClient(callbacks) {
    callbacks = callbacks || {};
    var ws = null;
    var pingTimer = null;
    var state = {
      connected: false,
      phase: 'idle', // 'idle' | 'connecting' | 'waiting' | 'setup' | 'playing' | 'disconnected'
      roomId: null,
      seat: -1,
      waitingCount: 0,
      players: [
        { charId: 'nagi', speed: 'normal', ready: false },
        { charId: 'easy', speed: 'normal', ready: false }
      ]
    };

    function clearPing() {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    }

    function send(obj) {
      if (!ws || ws.readyState !== 1) return false;
      try {
        ws.send(JSON.stringify(obj));
        return true;
      } catch (_) {
        return false;
      }
    }

    function disconnect() {
      clearPing();
      if (ws) {
        var old = ws;
        ws = null;
        old.onopen = null;
        old.onmessage = null;
        old.onerror = null;
        old.onclose = null;
        try { old.close(1000, 'leave'); } catch (_) {}
      }
      state.connected = false;
      state.phase = 'idle';
      state.roomId = null;
      state.seat = -1;
      state.waitingCount = 0;
    }

    function connect(initialCharId, initialSpeed) {
      disconnect();
      var url = resolveWsUrl();
      state.phase = 'connecting';
      if (callbacks.onStatus) callbacks.onStatus('connecting', state);

      try {
        ws = new WebSocket(url);
      } catch (err) {
        state.phase = 'disconnected';
        if (callbacks.onError) callbacks.onError('通信の初期化に失敗しました。');
        return;
      }

      ws.onopen = function () {
        state.connected = true;
        state.phase = 'waiting';
        send({
          type: 'join',
          charId: initialCharId || 'nagi',
          speed: initialSpeed || 'normal'
        });
        if (callbacks.onStatus) callbacks.onStatus('waiting', state);

        clearPing();
        pingTimer = window.setInterval(function () {
          send({ type: 'ping', t: Date.now() });
        }, 18000);
      };

      ws.onmessage = function (ev) {
        var msg;
        try {
          msg = JSON.parse(ev.data);
        } catch (_) {
          return;
        }
        if (!msg || !msg.type) return;

        if (msg.type === 'waiting') {
          state.phase = 'waiting';
          state.waitingCount = msg.waitingCount || 1;
          if (callbacks.onWaiting) callbacks.onWaiting(msg);
        } else if (msg.type === 'matched' || msg.type === 'setupUpdate') {
          state.phase = 'setup';
          if (msg.roomId) state.roomId = msg.roomId;
          if (msg.seat !== undefined) state.seat = msg.seat;
          if (msg.players) state.players = msg.players;
          if (msg.type === 'matched' && callbacks.onMatched) {
            callbacks.onMatched(state);
          }
          if (callbacks.onSetupUpdate) {
            callbacks.onSetupUpdate(state);
          }
        } else if (msg.type === 'matchStart') {
          state.phase = 'playing';
          if (msg.players) state.players = msg.players;
          if (callbacks.onMatchStart) callbacks.onMatchStart(msg);
        } else if (msg.type === 'state') {
          if (callbacks.onOpponentState) callbacks.onOpponentState(msg);
        } else if (msg.type === 'attack') {
          if (callbacks.onIncomingAttack) callbacks.onIncomingAttack(msg);
        } else if (msg.type === 'fx') {
          if (callbacks.onOpponentFx) callbacks.onOpponentFx(msg);
        } else if (msg.type === 'roundResult') {
          if (callbacks.onRoundResult) callbacks.onRoundResult(msg);
        } else if (msg.type === 'matchOver') {
          state.phase = 'setup';
          if (callbacks.onMatchOver) callbacks.onMatchOver(msg);
        } else if (msg.type === 'returnSetup') {
          state.phase = 'setup';
          if (msg.players) state.players = msg.players;
          if (callbacks.onReturnSetup) callbacks.onReturnSetup(state);
        } else if (msg.type === 'opponentLeft') {
          state.phase = 'disconnected';
          if (callbacks.onOpponentLeft) callbacks.onOpponentLeft(msg);
        }
      };

      ws.onerror = function () {
        if (callbacks.onError) {
          callbacks.onError('オンライン対戦サーバーへ接続できませんでした。ネットワークを確認してください。');
        }
      };

      ws.onclose = function () {
        clearPing();
        var wasActive = state.phase === 'waiting' || state.phase === 'setup' || state.phase === 'playing';
        state.connected = false;
        if (wasActive) {
          state.phase = 'disconnected';
          if (callbacks.onDisconnect) callbacks.onDisconnect();
        }
      };
    }

    function sendSelect(charId, speed) {
      return send({ type: 'select', charId: charId, speed: speed });
    }

    function sendReady(ready) {
      return send({ type: 'ready', ready: Boolean(ready) });
    }

    function sendBoardState(snap) {
      return send({ type: 'state', s: snap });
    }

    function sendAttack(value) {
      return send({ type: 'attack', value: value });
    }

    function sendFx(events) {
      return send({ type: 'fx', events: events });
    }

    function sendRoundLost(round) {
      return send({ type: 'roundLost', round: round });
    }

    function sendRematch() {
      return send({ type: 'rematch' });
    }

    return {
      connect: connect,
      disconnect: disconnect,
      sendSelect: sendSelect,
      sendReady: sendReady,
      sendBoardState: sendBoardState,
      sendAttack: sendAttack,
      sendFx: sendFx,
      sendRoundLost: sendRoundLost,
      sendRematch: sendRematch,
      getState: function () { return state; },
      getWsUrl: resolveWsUrl
    };
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.Online = {
    createOnlineClient: createOnlineClient,
    resolveWsUrl: resolveWsUrl
  };
})(window);
