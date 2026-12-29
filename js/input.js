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

    // Short FIFO swap queue so rapid multi-cell touch swipes execute smoothly across 4-tick swaps
    var swapQueue = []; // [{ x, y }]
    var queued = {
      dx: 0,
      dy: 0,
      swap: false,
      tideFlip: false,
      setCursor: null
    };

    var pointerDrag = null;
    var touchFeedback = null; // { col, row, dir } rendered subtly on canvas while dragging

    function reset() {
      heldDirs.left = 0;
      heldDirs.right = 0;
      heldDirs.up = 0;
      heldDirs.down = 0;
      raiseKeyHeld = false;
      raiseBtnHeld = false;
      swapQueue.length = 0;
      queued.dx = 0;
      queued.dy = 0;
      queued.swap = false;
      queued.tideFlip = false;
      queued.setCursor = null;
      pointerDrag = null;
      touchFeedback = null;
    }

    function enqueueTouchSwap(x, y) {
      var cx = Math.max(0, Math.min(CONFIG.COLS - 2, x));
      var cy = Math.max(0, Math.min(CONFIG.ROWS - 1, y));
      if (swapQueue.length < 3) {
        swapQueue.push({ x: cx, y: cy });
      }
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

    // Smartphone & Mouse direct manipulation:
    // 1. Continuous horizontal finger drag: carry a stone 1, 2, or 3+ cells left/right in a single swipe!
    // 2. Tap an already-highlighted pair to swap immediately.
    // 3. Tap another cell to move the cursor cleanly (can also press bottom Swap button).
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
          col: pos.col,
          row: pos.row,
          anchorPx: pos.px,
          anchorPy: pos.py,
          cellSize: pos.cellSize,
          movedCount: 0,
          alreadyInCursor: alreadyInCursor
        };

        touchFeedback = { col: pos.col, row: pos.row, dir: 0 };

        if (!alreadyInCursor) {
          queued.setCursor = { x: targetCurX, y: pos.row };
        }
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
        if (!isGameplayActive()) {
          pointerDrag = null;
          touchFeedback = null;
          return;
        }
        e.preventDefault();
        var m = canvas._boardMetrics;
        var rect = canvas.getBoundingClientRect();
        var px = e.clientX - rect.left;
        var py = e.clientY - rect.top;
        var cellSize = m ? m.cellSize : pointerDrag.cellSize;

        // Track row smoothly if finger moves vertically to a different row before swapping
        if (m && Math.abs(py - pointerDrag.anchorPy) >= cellSize * 0.72) {
          var newRow = Math.max(0, Math.min(CONFIG.ROWS - 1,
            Math.floor((py - m.originY + (m.risePx || 0)) / cellSize)));
          if (newRow !== pointerDrag.row) {
            pointerDrag.row = newRow;
            pointerDrag.anchorPy = py;
            pointerDrag.alreadyInCursor = false;
            queued.setCursor = {
              x: Math.min(CONFIG.COLS - 2, pointerDrag.col),
              y: newRow
            };
          }
        }

        var deltaX = px - pointerDrag.anchorPx;
        // First swap triggers super responsively at 30% cell width; subsequent chained swaps at 75%
        var threshold = pointerDrag.movedCount === 0 ? cellSize * 0.30 : cellSize * 0.72;

        if (deltaX >= threshold && pointerDrag.col < CONFIG.COLS - 1) {
          enqueueTouchSwap(pointerDrag.col, pointerDrag.row);
          pointerDrag.col += 1;
          pointerDrag.anchorPx += (pointerDrag.movedCount === 0 ? threshold : cellSize);
          pointerDrag.movedCount += 1;
          touchFeedback = { col: pointerDrag.col, row: pointerDrag.row, dir: 1 };
        } else if (deltaX <= -threshold && pointerDrag.col > 0) {
          enqueueTouchSwap(pointerDrag.col - 1, pointerDrag.row);
          pointerDrag.col -= 1;
          pointerDrag.anchorPx -= (pointerDrag.movedCount === 0 ? threshold : cellSize);
          pointerDrag.movedCount += 1;
          touchFeedback = { col: pointerDrag.col, row: pointerDrag.row, dir: -1 };
        } else {
          touchFeedback = {
            col: pointerDrag.col,
            row: pointerDrag.row,
            dir: deltaX > 4 ? 1 : (deltaX < -4 ? -1 : 0)
          };
        }
      });

      function endDrag(e) {
        if (!pointerDrag || pointerDrag.pointerId !== e.pointerId) return;
        // Quick tap on already-selected cursor pair swaps immediately
        if (pointerDrag.movedCount === 0 && pointerDrag.alreadyInCursor && isGameplayActive()) {
          queued.swap = true;
        }
        pointerDrag = null;
        touchFeedback = null;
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
        swapBtn.addEventListener('pointerdown', function (e) {
          if (!isGameplayActive()) return;
          e.preventDefault();
          queued.swap = true;
        });
      }
      if (raiseBtn) {
        raiseBtn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        var startRaise = function (e) {
          if (!isGameplayActive()) return;
          e.preventDefault();
          if (raiseBtn.setPointerCapture && e.pointerId !== undefined) {
            try { raiseBtn.setPointerCapture(e.pointerId); } catch (_) {}
          }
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
        raiseBtn.addEventListener('lostpointercapture', stopRaise);
      }
    }

    function consumeTickInput(board) {
      var dx = queued.dx;
      var dy = queued.dy;
      var doSwap = queued.swap;

      // Process FIFO continuous-swipe queue smoothly once prior swap finishes
      if (swapQueue.length > 0 && board && board.activeSwaps.length === 0) {
        var nextSw = swapQueue.shift();
        dx = nextSw.x - board.cursorX;
        dy = nextSw.y - board.cursorY;
        doSwap = true;
        queued.setCursor = null;
      } else if (queued.setCursor && board) {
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
        swap: doSwap,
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
      getTouchFeedback: function () { return touchFeedback; },
      reset: reset
    };
  }

  root.SHIO = root.SHIO || {};
  root.SHIO.Input = {
    createInputController: createInputController
  };
})(window);
