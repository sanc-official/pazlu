# しおだま (pazlu)

ブラウザで遊べるオリジナル対戦パズル（PC・スマホ対応 / ストーリー・CPU対戦・オンライン2人対戦）。

- 公開URL: https://sanc-official.github.io/pazlu/
- オンライン対戦Worker: https://pazlu-match.sanc-lifework.workers.dev
- 外部ライブラリ・外部画像・外部音源・外部フォント不使用（HTML / CSS / Canvas 2D / Web Audio API / Cloudflare Workers + Durable Objects）
- テスト実行: `node --test tests/core.test.js tests/cpu.test.js`
- Worker デプロイ: `wrangler deploy --config worker/wrangler.toml`
