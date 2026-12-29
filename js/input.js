(function (root) {
  'use strict';

  var CONFIG = root.SHIO.CONFIG;

  function createInputController(options) {
    options = options || {};
    var onPauseToggle = options.onPauseToggle || function () {};
    var isGameplayActive = options.isGameplayActive || function () { return false; };
    var getPlayerBoard = options.getPlayerBoard || function () { return null; };

    var DAS_TICKS = 11;
    var ARR_TICKS = 4;

    var heldDirs = { left: 0, right: 0, up: 0, down: 0 };
    var raiseKeyHeld = false;
    var raiseBtnHeld = false;

    var queued = {
      dx: 0,
      dy: 0,
      swap: false,
      tideFlip: false,
      setCursor: null
    };

    var pointerDrag = null;

    function reset() {
      heldDirs.left = 0;
      heldDirs.right = 0;
      heldDirs.up = 0;
      heldDirs.down = 0;
      raiseKeyHeld = false;
      raiseBtnHeld = false;
      queued.dx = 0;
      queued.dy = 0;
      queued.swap = false;
      queued.tideFlip = false;
      queued.setCursor = null;
      pointerDrag = null;
    }

    function onKeyDown(e) {
      var code = e.code;

      if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) onPauseToggle();
        return;
      }

      if (!isGameplayActive()) return;

      if (code === 'ArrowLeft' || code === 'ArrowRight' ||
          code === 'ArrowUp' || code === 'ArrowDown' ||
          code === 'Space') {
        e.preventDefault();
      }

      if (e.repeat) return;

      if (code === 'ArrowLeft') {
        heldDirs.left = 1;
        queued.dx = -1;
      } else if (code === 'ArrowRight') {
        heldDirs.right = 1;
        queued.dx = 1;
      } else if (code === 'ArrowUp') {
        heldDirs.up = 1;
        queued.dy = -1;
      } else if (code === 'ArrowDown') {
        heldDirs.down = 1;
        queued.dy = 1;
      } else if (code === 'KeyZ' || code === 'Space') {
        queued.swap = true;
      } else if (code === 'KeyX') {
        queued.tideFlip = true;
      } else if (code === 'KeyC') {
        raiseKeyHeld = true;
      }
    }

    function onKeyUp(e) {
      var code = e.code;
      if (code === 'ArrowLeft') heldDirs.left = 0;
      else if (code === 'ArrowRight') heldDirs.right = 0;
      else if (code === 'ArrowUp') heldDirs.up = 0;
      else if (code === 'ArrowDown') heldDirs.down = 0;
      else if (code === 'KeyC') raiseKeyHeld = false;
    }

    // Smartphone & Mouse direct stone manipulation:
    // - Swipe/drag left or right on any stone to swap with its neighbor immediately
    // - Tap an already-highlighted pair to swap it, or tap elsewhere to move cursor
    function bindCanvasPointer(canvas) {
      if (!canvas) return;

      function getCellFromPointer(e) {
        var m = canvas._boardMetrics;
        if (!m) return null;
        var rect = canvas.getBoundingClientRect();
        var px = e.clientX - rect.left;
        var py = e.clientY - rect.top;
        var col = Math.floor((px - m.originX) / m.cellSize);
        var row = Math.floor((py - m.originY + (m.risePx || 0)) / m.cellSize);
        if (col < 0 || col >= CONFIG.COLS || row < 0 || row >= CONFIG.ROWS) {
          return null;
        }
        return { col: col, row: row, px: px, py: py, cellSize: m.cellSize };
      }

      canvas.addEventListener('contextmenu', function (e) {
        e.preventDefault();
      });

      canvas.addEventListener('pointerdown', function (e) {
        if (!isGameplayActive()) return;
        var pos = getCellFromPointer(e);
        if (!pos) return;
        e.preventDefault();
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }

        var b = getPlayerBoard();
        var targetCurX = Math.min(CONFIG.COLS - 2, pos.col);
        var alreadyInCursor = b &&
          b.cursorY === pos.row &&
          (pos.col === b.cursorX || pos.col === b.cursorX + 1);

        pointerDrag = {
          pointerId: e.pointerId,
          startCol: pos.col,
          startRow: pos.row,
          startPx: pos.px,
          cellSize: pos.cellSize,
          swapped: false,
          alreadyInCursor: alreadyInCursor
        };

        if (!alreadyInCursor) {
          queued.setCursor = { x: targetCurX, y: pos.row };
        }
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!pointerDrag || pointerDrag.pointerId !== e.pointerId || pointerDrag.swapped) return;
        if (!isGameplayActive()) {
          pointerDrag = null;
          return;
        }
        var rect = canvas.getBoundingClientRect();
        var px = e.clientX - rect.left;
        var deltaX = px - pointerDrag.startPx;
        var threshold = pointerDrag.cellSize * 0.26;

        if (deltaX >= threshold && pointerDrag.startCol < CONFIG.COLS - 1) {
          queued.setCursor = { x: pointerDrag.startCol, y: pointerDrag.startRow };
          queued.swap = true;
          pointerDrag.swapped = true;
        } else if (deltaX <= -threshold && pointerDrag.startCol > 0) {
          queued.setCursor = { x: pointerDrag.startCol - 1, y: pointerDrag.startRow };
          queued.swap = true;
          pointerDrag.swapped = true;
        }
      });

      function endDrag(e) {
        if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
        // Quick tap on already-selected cursor pair triggers swap cleanly on touch screens
        if (!pointerDrag.swapped && pointerDrag.alreadyInCursor && isGameplayActive()) {
          queued.swap = true;
        }
        pointerDrag = null;
      }
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
    }

    function bindTouchButtons(tideBtn, swapBtn, raiseBtn) {
      if (tideBtn) {
        tideBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        tideBtn.addEventListener('click', function () {
          if (!isGameplayActive()) return;
          queued.tideFlip = true;
        });
      }
      if (swapBtn) {
        swapBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        swapBtn.addEventListener('click', function () {
          if (!isGameplayActive()) return;
          queued.swap = true;
        });
      }
      if (raiseBtn) {
        raiseBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        var startRaise = function (e) {
          if (!isGameplayActive()) return;
          e.preventDefault();
          raiseBtnHeld = true;
          raiseBtn.classList.add('is-pressed');
        };
        var stopRaise = function () {
          raiseBtnHeld = false;
          raiseBtn.classList.remove('is-pressed');
        };
        raiseBtn.addEventListener('pointerdown', startRaise);
        raiseBtn.addEventListener('pointerup', stopRaise);
        raiseBtn.addEventListener('pointercancel', stopRaise);
        raiseBtn.addEventListener('pointerleave', stopRaise);
      }
    }

    function consumeTickInput(board) {
      var dx = queued.dx;
      var dy = queued.dy;

      if (queued.setCursor && board) {
        dx = queued.setCursor.x - board.cursorX;
        dy = queued.setCursor.y - board.cursorY;
        queued.setCursor = null;
      } else {
        var dirs = ['left', 'right', 'up', 'down'];
        for (var i = 0; i < dirs.length; i++) {
          var key = dirs[i];
          if (heldDirs[key] > 0) {
            heldDirs[key]++;
            if (heldDirs[key] > DAS_TICKS && ((heldDirs[key] - DAS_TICKS) % ARR_TICKS === 0)) {
              if (key === 'left') dx = -1;
              else if (key === 'right') dx = 1;
              else if (key === 'up') dy = -1;
              else if (key === 'down') dy = 1;
            }
          }
        }
      }

      var result = {
        dx: dx,
        dy: dy,
        swap: queued.swap,
        tideFlip: queued.tideFlip,
        raise: raiseKeyHeld || raiseBtnHeld
      };

      queued.dx = 0;
      queued.dy = 0;
      queued.swap = false;
      queued.tideFlip = false;
      return result;
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', reset);

    return {
      bindCanvasPointer: bindCanvasPointer,
      bindTouchButtons: bindTouchButtons,
      consumeTickInput: consumeTickInput,
      reset: reset
    };
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.Input = {
    createInputController: createInputController
  };
})(window);
