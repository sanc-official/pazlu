(function (root) {
  'use strict';

  var FPS = 60;

  var RISE_SPEEDS = {
    slow: {
      id: 'slow',
      label: '遅',
      desc: 'ゆったり',
      detail: '約12秒/段',
      rateMultiplier: 0.72,
      manualRiseTicks: 15
    },
    normal: {
      id: 'normal',
      label: '中',
      desc: '標準',
      detail: '約9秒/段',
      rateMultiplier: 1.0,
      manualRiseTicks: 12
    },
    fast: {
      id: 'fast',
      label: '早',
      desc: 'ハイスピード',
      detail: '約5.8秒/段',
      rateMultiplier: 1.55,
      manualRiseTicks: 8
    }
  };

  var CHARACTERS = [
    {
      id: 'nagi',
      name: 'パンダ職人ナギ',
      shortName: 'ナギ',
      title: '見習いシーグラス職人',
      tagline: '浜辺の工房で石を磨く元気なパンダ',
      accent: '#E85D4A',
      garbagePalette: { base: '#EC5E84', light: '#FFA3BC', dark: '#9C244A', dot: '#C93861', mark: '#FFE566' },
      specialMoves: { lv2: '翡翠パンダ掌！', lv3: 'しおだま大旋風！！' },
      role: 'protagonist'
    },
    {
      id: 'easy',
      alias: 'moro',
      name: 'ウミウシのモロ',
      shortName: 'モロ',
      title: '浜辺ののんびり案内人',
      tagline: 'のんびり浜辺を歩く工房仲間',
      accent: '#6AC8B9',
      garbagePalette: { base: '#8ED442', light: '#CEFA93', dark: '#4B8217', dot: '#6BB226', mark: '#FFF06B' },
      specialMoves: { lv2: 'ぷるぷるバブル♪', lv3: 'さんごバブル・ハリケーン！！' },
      role: 'opponent'
    },
    {
      id: 'goro',
      alias: 'goro',
      name: 'ヤドカリ鍛冶のゴロ',
      shortName: 'ゴロ',
      title: '頑固な貝殻クラフトマン',
      tagline: '巻貝の兜が自慢の熱血ヤドカリ鍛冶',
      accent: '#E66E45',
      garbagePalette: { base: '#F07E3E', light: '#FFC196', dark: '#9C3E14', dot: '#CF5B21', mark: '#FFF07A' },
      specialMoves: { lv2: '鍛冶ハンマー一撃！', lv3: '灼熱・巻貝大鉄槌！！' },
      role: 'opponent'
    },
    {
      id: 'normal',
      alias: 'hakuto',
      name: '灯台守のハクト',
      shortName: 'ハクト',
      title: '岬の潮目読み',
      tagline: '潮目を読む落ち着いた番人',
      accent: '#2B74D8',
      garbagePalette: { base: '#4492E8', light: '#9ACEFF', dark: '#1A4E8F', dot: '#2872C7', mark: '#FFE970' },
      specialMoves: { lv2: '灯台フラッシュ！', lv3: '大灯台・千里光線！！' },
      role: 'opponent'
    },
    {
      id: 'lulu',
      alias: 'lulu',
      name: 'クラゲ歌姫のルル',
      shortName: 'ルル',
      title: '月夜入り江の歌い手',
      tagline: '光る傘で潮のリズムを奏でる歌姫',
      accent: '#A96CE6',
      garbagePalette: { base: '#DF64C8', light: '#FFB5F0', dark: '#872478', dot: '#BA3EA3', mark: '#FFED75' },
      specialMoves: { lv2: 'オーロラ・メロディ♪', lv3: '月夜のクラゲ大合唱！！' },
      role: 'opponent'
    },
    {
      id: 'hard',
      alias: 'garan',
      name: '嵐鳥のガラン',
      shortName: 'ガラン',
      title: '伝説の大波使い',
      tagline: '大波と連鎖を操る凄腕',
      accent: '#4F89A6',
      garbagePalette: { base: '#46B6CC', light: '#9DF0FC', dark: '#1B6175', dot: '#2B93AA', mark: '#FFE96E' },
      specialMoves: { lv2: '嵐翼スラッシュ！', lv3: '大嵐・雷鳴の羽ばたき！！' },
      role: 'opponent'
    }
  ];

  function getCharacter(charId) {
    for (var i = 0; i < CHARACTERS.length; i++) {
      if (CHARACTERS[i].id === charId || CHARACTERS[i].alias === charId) {
        return CHARACTERS[i];
      }
    }
    return CHARACTERS[0];
  }

  var CPU_LEVELS = {
    easy: {
      id: 'easy',
      charId: 'easy',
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
    goro: {
      id: 'goro',
      charId: 'goro',
      label: 'やややさしい',
      name: 'ヤドカリ鍛冶のゴロ',
      shortName: 'ゴロ',
      tagline: '巻貝の兜が自慢の熱血ヤドカリ鍛冶',
      thinkInterval: 34,
      moveInterval: 9,
      depth: 1,
      checkChain: true,
      missRate: 0.22,
      tidePolicy: 'danger',
      numTypes: 5,
      raiseMaxHeight: 5,
      raiseProb: 0.45,
      raiseOnlyWhenNoMatch: false,
      dangerTideRow: 3,
      weights: {
        cleared: 11,
        chain: 34,
        attack: 24,
        seaweedUnwrap: 14,
        heightPenalty: 5,
        dangerRelief: 20,
        pairBonus: 2.5,
        flatness: 0.8,
        tideBonus: 18
      }
    },
    normal: {
      id: 'normal',
      charId: 'normal',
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
    lulu: {
      id: 'lulu',
      charId: 'lulu',
      label: 'ややつよい',
      name: 'クラゲ歌姫のルル',
      shortName: 'ルル',
      tagline: '光る傘で潮のリズムを奏でる歌姫',
      thinkInterval: 16,
      moveInterval: 5,
      depth: 2,
      checkChain: true,
      missRate: 0.06,
      tidePolicy: 'chain',
      numTypes: 6,
      raiseMaxHeight: 7,
      raiseProb: 0.85,
      raiseOnlyWhenNoMatch: false,
      dangerTideRow: 3,
      weights: {
        cleared: 9.5,
        chain: 64,
        attack: 50,
        seaweedUnwrap: 24,
        heightPenalty: 9.5,
        dangerRelief: 36,
        pairBonus: 5.2,
        flatness: 1.6,
        tideBonus: 48
      }
    },
    hard: {
      id: 'hard',
      charId: 'hard',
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
  };

  // 5-stage Story Mode progression leading to the Grand Ending
  var STORY_STAGES = [
    {
      stage: 1,
      difficulty: 'easy',
      charId: 'easy',
      location: '朝焼けの浜辺工房',
      theme: 'dawn',
      bgmMode: 'battle',
      introLines: [
        { speaker: 'easy', text: 'ナギくん、朝一番の波で宝石ストーンがいっぱい流れ着いたよ〜！' },
        { speaker: 'nagi', text: 'よし！伝説の「しおだま」を磨き上げる旅、まずはモロと肩慣らしだ！' }
      ],
      winLines: [
        { speaker: 'easy', text: 'うわぁ、キラキラ光ってきれい〜！この先の鍛冶場でゴロが待ってるよ。' },
        { speaker: 'nagi', text: 'ありがとうモロ！次はヤドカリ鍛冶のゴロに挑むぞ！' }
      ]
    },
    {
      stage: 2,
      difficulty: 'goro',
      charId: 'goro',
      location: '潮風のヤドカリ鍛冶場',
      theme: 'forge',
      bgmMode: 'battle',
      introLines: [
        { speaker: 'goro', text: 'ガハハ！見習いパンダか！俺の貝殻ハンマーより硬い石が磨けるかな？' },
        { speaker: 'nagi', text: '見た目より手ごわそう…でも連鎖と潮返しなら負けないよ！' }
      ],
      winLines: [
        { speaker: 'goro', text: 'ぐぬぬ、見事な腕前だ！岬の灯台守ハクトにも通用するかもしれんぞ！' },
        { speaker: 'nagi', text: 'やった！岬の灯台が見えてきた…ハクトさん、勝負だ！' }
      ]
    },
    {
      stage: 3,
      difficulty: 'normal',
      charId: 'normal',
      location: '白波の岬灯台',
      theme: 'lighthouse',
      bgmMode: 'battle',
      introLines: [
        { speaker: 'normal', text: 'ほう、ここまで勝ち上がってきたか。だが潮目を読めぬ者に先はないぞ。' },
        { speaker: 'nagi', text: 'ハクトさんの灯台みたいに、盤面ぜんぶを見渡して勝ち切ってみせる！' }
      ],
      winLines: [
        { speaker: 'normal', text: '見事じゃ…良い潮の響きを持っておる。月影の入り江へ進むがよい。' },
        { speaker: 'nagi', text: 'あと二人！夜の入り江からきれいな歌声が聞こえてくる…！' }
      ]
    },
    {
      stage: 4,
      difficulty: 'lulu',
      charId: 'lulu',
      location: '月影のしおだま入り江',
      theme: 'moonlight',
      bgmMode: 'battle',
      introLines: [
        { speaker: 'lulu', text: 'ふふ、可愛いお客さま♪ 6色の宝石と月の潮返し、踊りきれるかしら？' },
        { speaker: 'nagi', text: '6種類のストーン…！でもリズムに乗って必ず崩してみせるよ！' }
      ],
      winLines: [
        { speaker: 'lulu', text: 'すてきな輝き…♪ 嵐の岩場で待つガランにも、あなたの光が届くわ。' },
        { speaker: 'nagi', text: 'いよいよ最終決戦だ！嵐鳥のガラン、伝説のしおだまを懸けて勝負！' }
      ]
    },
    {
      stage: 5,
      difficulty: 'hard',
      charId: 'hard',
      location: '嵐を呼ぶ伝説の岩場',
      theme: 'storm',
      bgmMode: 'boss',
      isBoss: true,
      introLines: [
        { speaker: 'hard', text: 'よくぞ嵐の頂まで辿り着いた、パンダ職人。我が大波と連鎖に耐えてみせよ！' },
        { speaker: 'nagi', text: 'みんなの想いを乗せて磨き上げる！これが工房いちばんの「しおだま」だ！' }
      ],
      winLines: [
        { speaker: 'hard', text: '…見事だ！嵐が晴れ、海ぜんたいが黄金のしおだまで満ちてゆく…！' },
        { speaker: 'nagi', text: 'やったぁ！！ついに伝説のしおだまが完成したよ！！' }
      ]
    }
  ];

  var CONFIG = {
    FPS: FPS,
    COLS: 7,
    ROWS: 12,
    INITIAL_ROWS: 5,
    NORMAL_TYPES: 5,
    HARD_TYPES: 6,

    // Online matchmaking Worker endpoint (Cloudflare Workers + Durable Objects)
    ONLINE_WS_URL: 'wss://pazlu-match.sanc-lifework.workers.dev/ws',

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

    RISE_SPEEDS: RISE_SPEEDS,

    // Tide-flip (潮返し)
    TIDE_GAUGE_MAX: 30,
    TIDE_DURATION_TICKS: 6 * FPS,           // 6秒 = 360刻み

    // Attack & Garbage Bars (パネルでポン式の1行お邪魔バー)
    ATTACK_WARNING_TICKS: 2 * FPS,          // 2秒 = 120刻み
    SEAWEED_PER_ATTACK: 2,
    ATTACK_PER_SWELL: 4,
    MAX_SWELL_ROWS: 3,
    GARBAGE_HALF_WIDTH: 4,                  // 奇数攻撃値（4個消し等）の1行バー幅
    GARBAGE_THAW_FLASH_TICKS: 42,           // 解凍開始フラッシュ＆ひび割れタメ（0.70秒）
    GARBAGE_THAW_STEP_TICKS: 10,            // 左から右へ1マスずつパカッと開く間隔（約0.17秒/マス）
    GARBAGE_THAW_SETTLE_TICKS: 26,          // 全マス開いた後に色を見せて留まる猶予（約0.43秒）
    GARBAGE_THAW_ROW_STAGGER_TICKS: 24,     // 多段同時接触時に下段から順解凍する時間差（0.40秒/段）
    GARBAGE_MAX_PENDING: 6,                 // 待機キューの最大バー本数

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

    // Win / Lose & STOP time (パネルでポン式の攻撃消しによるSTOP延長)
    DANGER_GRACE_TICKS: 3 * FPS,            // 3秒 = 180刻み
    STOP_SIM_4_TICKS: Math.round(2.0 * FPS),
    STOP_SIM_5_TICKS: Math.round(3.0 * FPS),
    STOP_SIM_6PLUS_TICKS: Math.round(4.5 * FPS),
    STOP_CHAIN_2_TICKS: Math.round(2.5 * FPS),
    STOP_CHAIN_3_TICKS: Math.round(3.5 * FPS),
    STOP_CHAIN_4PLUS_TICKS: Math.round(4.5 * FPS),
    STOP_PINCH_MULT: 1.25,                  // ピンチ時は1.25倍
    STOP_TOP_MULT: 1.5,                     // 天井タッチ時は1.5倍
    STOP_MAX_TICKS: 15 * FPS,               // STOP最大15秒
    TARGET_WINS: 2,
    COUNTDOWN_TICKS: 3 * FPS,               // 開始前の3カウント
    PINCH_TOP_ROW: 2,                       // 上から3段目(index 2)到達でピンチ表現

    // Visual effects
    SWELL_SHAKE_TICKS: 18,
    TIDE_WAVE_TICKS: 24,

    // CPU budget & difficulty table (仕様書3章 + ストーリー用2キャラ追加)
    CPU_TIME_BUDGET_MS: 8,
    CPU_LEVELS: CPU_LEVELS,
    CHARACTERS: CHARACTERS,
    getCharacter: getCharacter,
    STORY_STAGES: STORY_STAGES,

    PLAYER_CHAR: {
      id: 'nagi',
      name: 'パンダ職人ナギ',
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
