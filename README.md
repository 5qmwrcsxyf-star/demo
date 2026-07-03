# Hash Collision Lab

**ハッシュ衝突・原像探索の実測実験サイト**

https://username.github.io/hash-collision-lab/

---

## 概要

SHA-256 の出力を **8 / 16 / 24 ビット**に切り詰めた短いハッシュを使い、
「衝突探索」と「原像探索」の試行回数を実測してグラフ化します。

理論値（誕生日のパラドックス 2^(n/2) と総当たり 2^n）と実測が一致することを視覚的に示し、
**ハッシュ関数の 2 つの安全性レベルの違い**を体験できます。

---

## 学習ゴール

| # | ゴール |
|---|--------|
| 1 | 衝突耐性（2^(n/2)）と原像計算困難性（2^n）が桁違いであることを直感する |
| 2 | n ビットの衝突耐性を確保するには 2n ビットのハッシュが必要だと理解する |
| 3 | SHA-256 が 256 ビットである理由を安全性の観点から説明できる |

---

## 使い方

### ブラウザで開く

1. GitHub Pages で公開されているページにアクセス
   - `https://<username>.github.io/hash-collision-lab/`
2. 「実験開始」ボタンをクリック
3. 自動的に 6 フェーズの実験が順次実行される
   - 衝突探索：8bit ×200、16bit ×100、24bit ×30
   - 原像探索：8bit ×200、16bit ×50、24bit ×5
4. 進捗はライブログにリアルタイムで表示
5. 完了後、結果グラフが表示される

### ローカルで実行（開発用）

```bash
# Python 組み込みサーバー
python3 -m http.server 8000

# Node.js (http-serverモジュール)
npx http-server

# ブラウザで http://localhost:8000 を開く
```

---

## 実験内容

| ビット長 | 衝突理論値 | 原像理論値 | 所要時間目安（PC） |
|:---:|---:|---:|:---|
| 8 | ~20 回 | 256 回 | 瞬時 |
| 16 | ~322 回 | 65,536 回 | ～50 ms |
| 24 | ~5,140 回 | 16,777,216 回 | ～6–17 秒 |

- 衝突探索：ランダムな入力を生成し続け、既に出た値と同じ値が出るまでの回数を計測
- 原像探索：先に目標値を1つ決めて、それに一致する入力が出るまでの回数を計測

---

## 技術スタック

| 層 | 技術 | 目的 |
|----|------|------|
| マークアップ | HTML5 | GitHub Pages 静的配信 |
| スタイル | CSS3 | ダークテーマ基調 |
| ロジック | Vanilla JavaScript ES2020+ | UI 制御・Worker 管理 |
| 重い計算 | Web Worker | UI スレッドをブロックしない |
| グラフ | Chart.js 4.x (CDN) | 対数軸・ツールチップ・アニメーション |
| ホスティング | GitHub Pages | 静的ファイルのみで完結 |

---

## ファイル構成

```
hash-collision-lab/
├── index.html          # エントリポイント
├── style.css           # スタイルシート
├── README.md           # このファイル
└── js/
    ├── main.js         # UI 制御・グラフ描画・Worker 管理
    └── worker.js       # ハッシュ計算ループ（Web Worker）
```

---

## 実装詳細

### SHA-256 実装

- FIPS 180-4 に準拠した純 JS 同期実装
- `crypto.subtle.digest` 非使用（高速化のため）
- 切り詰め機能：8/16/24 ビットに対応

### Web Worker

- 重いハッシュ計算をバックグラウンドで実行
- メッセージプロトコル：
  - `run` — 実験開始
  - `cancel` — 中止
  - `trialResult` — 1試行完了
  - `progress` — 進捗報告（24bit 原像のみ）
  - `done` — 全試行完了
  - `cancelled` — 中止完了
  - `error` — エラー発生

### グラフ

- Chart.js 4.x 使用
- 対数軸（Y 軸）
- 4 本の線：衝突実測・衝突理論・原像実測・原像理論
- 理論曲線は破線で表示

---

## アクセシビリティ

- ダークテーマ（高コントラスト）
- `prefers-reduced-motion` 対応
- ARIA 属性：プログレスバー、ライブログ、ボタン
- キーボードナビゲーション対応
- スクリーンリーダー対応

---

## ブラウザ互換性

| ブラウザ | サポート |
|----------|:---:|
| Chrome 90+ | ✅ |
| Firefox 90+ | ✅ |
| Safari 15+ | ✅ |
| Edge 90+ | ✅ |
| Mobile Safari | ✅ |
| Mobile Chrome | ✅ |

**要件**：
- Web Worker API
- ES6 モジュール（Chart.js CDN 使用）
- CSS Grid / Flexbox

---

## デプロイ

### GitHub Pages

```bash
# 1. リポジトリ作成
git init hash-collision-lab
cd hash-collision-lab

# 2. ファイル配置
#    index.html, style.css, js/main.js, js/worker.js, README.md

# 3. コミット & プッシュ
git add .
git commit -m "Initial commit: Hash Collision Lab"
git remote add origin https://github.com/<username>/hash-collision-lab.git
git push -u origin main

# 4. GitHub Settings > Pages
#    Source: Deploy from a branch
#    Branch: main / root
#    Save

# 5. 数分後に https://<username>.github.io/hash-collision-lab/ で公開
```

**注意**：
- `worker.js` のパスは相対パス `js/worker.js` で指定
- GitHub Pages のサブパスでも動作
- Chart.js CDN がブロックされる環境では動作しない

---

##ライセンス

MIT License

---

## 作者

[Your Name]

---

## 関連資料

- [SHA-256 (Wikipedia)](https://en.wikipedia.org/wiki/SHA-2)
- [誕生日のパラドックス (Wikipedia)](https://ja.wikipedia.org/wiki/%E8%A9%B2%E7%94%9F%E6%97%A5%E3%81%AE%E3%83%91%E3%83%A9%E3%83%89%E3%83%83%E3%82%AF%E3%82%B9)
- [Chart.js Documentation](https://www.chartjs.org/docs/)
- [Web Worker API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
