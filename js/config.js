(function (root) {
  'use strict';

  var FPS = 60;

  var CONFIG = {
    FPS: FPS,
    COLS: 7,
    ROWS: 12,
    INITIAL_ROWS: 5,
    NORMAL_TYPES: 5,
    HARD_TYPES: 6,

    // Timings (in ticks at 60Hz)
    SWAP_TICKS: 4,
    FLASH_TICKS: 36,
    POP_INTERVAL_TICKS: 6,
    FALL_DELAY_TICKS: 8,

    // Rising (せり上がり)
    RISE_INITIAL_TICKS: 9 * FPS,            // 9秒 = 540刻み
    RISE_SPEEDUP_INTERVAL_TICKS: 30 * FPS,  // 30秒 = 1800刻み
    RISE_SPEEDUP_RATE: 0.08,                // 8%速くなる
    RISE_MIN_TICKS: Math.round(2.5 * FPS),  // 最短2.5秒 = 150刻み
    MANUAL_RISE_TICKS: 12,                  // せり上げ長押し時（0.2秒/段）

    // Tide-flip (潮返し)
    TIDE_GAUGE_MAX: 30,
    TIDE_DURATION_TICKS: 6 * FPS,           // 6秒 = 360刻み

    // Attack (攻撃)
    ATTACK_WARNING_TICKS: 2 * FPS,          // 2秒 = 120刻み
    SEAWEED_PER_ATTACK: 2,
    ATTACK_PER_SWELL: 4,
    MAX_SWELL_ROWS: 3,

    // Simultaneous clear attack table
    SIM_ATTACK_4: 1,
    SIM_ATTACK_5: 2,
    SIM_ATTACK_6_PLUS: 3,

    // Chain attack table (cumulative for chain level N)
    CHAIN_ATTACK_TABLE: {
      2: 2,
      3: 4,
      4: 6
    },
    CHAIN_ATTACK_5PLUS_STEP: 3,

    // Win / Lose
    DANGER_GRACE_TICKS: 3 * FPS,            // 3秒 = 180刻み
    TARGET_WINS: 2,
    COUNTDOWN_TICKS: 3 * FPS,               // 開始前の3カウント
    PINCH_TOP_ROW: 2,                       // 上から3段目(index 2)到達でピンチ表現

    // Visual effects
    SWELL_SHAKE_TICKS: 18,
    TIDE_WAVE_TICKS: 24,

    // CPU budget & difficulty table (仕様書3章)
    CPU_TIME_BUDGET_MS: 8,
    CPU_LEVELS: {
      easy: {
        id: 'easy',
        label: 'やさしい',
        name: 'ウミウシのモロ',
        shortName: 'モロ',
        tagline: 'のんびり浜辺を歩く工房仲間',
        thinkInterval: 50,
        moveInterval: 12,
        depth: 1,
        checkChain: false,
        missRate: 0.35,
        tidePolicy: 'never',
        numTypes: 5,
        raiseMaxHeight: 3,
        raiseProb: 0.08,
        raiseOnlyWhenNoMatch: true,
        weights: {
          cleared: 12,
          chain: 0,
          attack: 2,
          seaweedUnwrap: 2,
          heightPenalty: 0.8,
          dangerRelief: 3,
          pairBonus: 0.4,
          flatness: 0.1,
          tideBonus: 0
        }
      },
      normal: {
        id: 'normal',
        label: 'ふつう',
        name: '灯台守のハクト',
        shortName: 'ハクト',
        tagline: '潮目を読む落ち着いた番人',
        thinkInterval: 24,
        moveInterval: 7,
        depth: 1,
        checkChain: true,
        missRate: 0.12,
        tidePolicy: 'danger',
        numTypes: 5,
        raiseMaxHeight: 7,
        raiseProb: 0.85,
        raiseOnlyWhenNoMatch: false,
        dangerTideRow: 3,
        weights: {
          cleared: 10,
          chain: 52,
          attack: 42,
          seaweedUnwrap: 20,
          heightPenalty: 8,
          dangerRelief: 30,
          pairBonus: 4.5,
          flatness: 1.4,
          tideBonus: 30
        }
      },
      hard: {
        id: 'hard',
        label: 'つよい',
        name: '嵐鳥のガラン',
        shortName: 'ガラン',
        tagline: '大波と連鎖を操る凄腕',
        thinkInterval: 10,
        moveInterval: 4,
        depth: 2,
        checkChain: true,
        missRate: 0.02,
        tidePolicy: 'chain',
        numTypes: 6,
        raiseMaxHeight: 7,
        raiseProb: 0.9,
        raiseOnlyWhenNoMatch: false,
        dangerTideRow: 3,
        weights: {
          cleared: 9,
          chain: 72,
          attack: 58,
          seaweedUnwrap: 26,
          heightPenalty: 11,
          dangerRelief: 42,
          pairBonus: 6,
          flatness: 1.8,
          tideBonus: 60
        }
      }
    },

    PLAYER_CHAR: {
      id: 'nagi',
      name: '見習い職人ナギ',
      shortName: 'ナギ'
    },

    // Palette & Glass types (仕様書4章)
    PALETTE: {
      bgDeep: '#12303A',
      bgPanel: '#193E4A',
      sand: '#E9DCC3',
      text: '#F6F0E2',
      textMuted: '#B8C9C4',
      wood: '#5A4130',
      woodLight: '#7D5C43',
      danger: '#E85A4F',
      tide: '#6FD3CE',
      seaweed: '#2D6B45',
      seaweedLight: '#58A36D'
    },

    GLASS_TYPES: [
      { id: 'shell',  name: '貝', color: '#E85D4A', light: '#FFB5A6', mid: '#D14533', dark: '#7D1E14', glow: '#FFE2D9', cut: 'oct' },
      { id: 'anchor', name: '錨', color: '#2B74D8', light: '#8EC9FF', mid: '#1E5AB0', dark: '#0E2D63', glow: '#D9EEFF', cut: 'square' },
      { id: 'fish',   name: '魚', color: '#22B37D', light: '#92F7CE', mid: '#158C60', dark: '#0A4D35', glow: '#D8FFF0', cut: 'diamond' },
      { id: 'moon',   name: '月', color: '#F0B829', light: '#FFF2A6', mid: '#CF9212', dark: '#7A4F04', glow: '#FFF9D6', cut: 'cushion' },
      { id: 'bell',   name: '鈴', color: '#9352CA', light: '#E0B5FF', mid: '#7135A6', dark: '#3E1766', glow: '#F2E0FF', cut: 'hex' },
      { id: 'wave',   name: '波', color: '#DCE9EE', light: '#FFFFFF', mid: '#B0C8D2', dark: '#5A7886', glow: '#FFFFFF', cut: 'prism' }
    ]
  };

  if (root && typeof root === 'object') {
    root.SHIO = root.SHIO || {};
    root.SHIO.CONFIG = CONFIG;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
