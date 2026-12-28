<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="親しみやすいおばけが、色とりどりのブロックが並ぶパネルを虫めがねでのぞいている">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · 日本語 · <a href="README.ko.md">한국어</a>
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

> この文書は翻訳です。[英語版の README](README.md) と内容が異なる場合は、英語版が優先されます。画面とユーザーガイドは英語です。

Kiro CLI セッションのコンテキストウィンドウを何が占めているのか、どれだけのコストがかかっているのかを、セッションの実行中に確認できます。

このビューアーは、Kiro CLI がお使いのマシンに書き込むセッションファイルを読み取ります。システム指示、ステアリングファイル、ツールスキーマ、スキル、プロンプト、応答、ツール呼び出し、ツール結果など、ウィンドウを構成するすべての部分をブロックとして表示します。ブロックごとに、サイズとウィンドウに占める割合がわかります。ページを開くと、まず 5 つの数値と改善すべき点の一覧が表示されます。それぞれの項目から、元になったターン、リクエスト、ブロックをワンクリックで開けます。

エージェントを変更するときに活用してください。変更を加えた状態でセッションを実行し、プッシュする前にコンテキストと消費クレジットを比較できます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="セッションのダッシュボード: 5 つの数値、What to fix、各リクエスト後のコンテキストのグラフ、各ターンで追加された内容">
</picture>

ブロックを開くと、そのブロックが存在する理由、小さくする方法、内容を確認できます。

![ダッシュボードの上に表示されたインスペクター: 使用中のウィンドウの 55% を占めるテスト実行と、その理由および対処法](docs/images/inspector.png)

スクリーンショットはテスト用のデータです。表示されている名前と数値はすべて架空のものです。

## 始める前に

次のものが必要です。

- **Node.js 22.12 以降**と npm。確認するには `node --version` を実行します。
- **Kiro CLI 3.14** またはそれに近いバージョン。ビューアーは `~/.kiro/sessions/` のセッションストアを読み取ります。`~/.kiro/sessions/cli/` にある旧形式のストアは読み取りません。
- **Linux または macOS** と、最新のブラウザー: Chrome 123、Firefox 120、Safari 17.5 以降。
- **自分だけが使うホスト**。ビューアーにはログイン機能がありません。[プライバシーとセキュリティ](docs/guide.md#privacy-and-security)を参照してください。

## インストール

1. コードを取得します。

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. 依存関係をインストールします。この手順でビューアーのビルドも行われます。

   ```sh
   npm install
   ```

後で更新するには、同じフォルダーで `git pull` を実行し、続けて `npm install` を実行します。

## 起動

1. リポジトリのフォルダーでビューアーを起動します。

   ```sh
   npm start
   ```

   待ち受けているアドレスと URL が表示されます。

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. ブラウザーで URL を開きます。
3. 一覧からセッションを選びます。最後に開始したセッションが一番上に表示されます。
   - セッションを探すには、検索ボックスに入力します。`/` を押すと検索ボックスに移動し、一致するセッションが 1 つだけのときは Enter を押すと開きます。
   - 一覧を絞り込むには、エージェント、フォルダー、期間、状態を選びます。一覧のエージェント名をクリックすると、そのエージェントのセッションだけが表示されます。
   - 列見出しをクリックすると、その列で並べ替えられます。
4. いつもどおり Kiro CLI を使います。Kiro CLI がセッションに書き込むたびに表示が更新されます。ページを再読み込みする必要はありません。
5. セッション一覧に戻るには、左上の **Kiro context viewer** をクリックします。
6. ビューアーを停止するには、Ctrl+C を押します。

`npm start` にオプションを渡すには、オプションの前に `--` を付けます。例: `npm start -- --port 4600`

一覧に戻らずに別のセッションを開くには、上部バーの **Sessions** をクリックします。現在の表示の上に一覧が開き、フィルターは維持されます。閉じるには Escape を押します。

![検索ボックスとフィルターのあるセッション一覧](docs/images/session-list.png)

モデルへのリクエストがまだないセッションは非表示になっています。表示するには *Show sessions with no model request* を選択します。

### オプション: 任意のフォルダーから `kcv` で実行する

`npm start` はリポジトリのフォルダーでしか動作しません。短いコマンド `kcv` で任意のフォルダーからビューアーを起動するには、次の手順を行います。

1. リポジトリのフォルダーで次のコマンドを実行します。

   ```sh
   npm link
   ```

   何も出力されずに終了することがありますが、正常な動作です。

2. 新しいターミナルウィンドウを開きます。
3. `kcv --version` を実行します。`0.4.0` のようにバージョンが表示されます。

手順 3 で `command not found` と表示される場合は、npm がコマンドを配置するフォルダーが `PATH` に含まれていません。

1. `npm prefix -g` を実行します。`/opt/homebrew` や `~/.nvm/versions/node/v22.12.0` のようなフォルダーが表示されます。
2. Node.js を mise でインストールした場合は `mise reshim` を、asdf でインストールした場合は `asdf reshim nodejs` を実行します。その後、手順 3 をもう一度行います。
3. それ以外の場合は、表示されたフォルダーの中の `bin` フォルダーを `PATH` に追加します。macOS の既定のシェルである zsh では、次のコマンドを実行してから新しいターミナルウィンドウを開きます。

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

`kcv` の代わりに、いつでも `npm start --` を使えます。この README の以降の説明では、`kcv` と `npm start --` は同じ動作をします。

### オプション一覧

| オプション | 用途 |
|---|---|
| `--port 4680` | 別のポートで待ち受けます。`--port 0` を指定すると空いているポートを選びます。 |
| `--session sess_<id>` | このセッションを開く URL を表示します。 |
| `--open` | 既定のブラウザーで URL を開きます。 |
| `--kiro-home ~/.kiro` | 別のフォルダーにある Kiro CLI のホームを読み取ります。 |
| `--help` | すべてのコマンドとオプションを表示します。 |

### 別のコンピューターから表示する

ビューアーは 127.0.0.1 でのみ待ち受けます。リモートホストで実行中のビューアーを手元のノート PC から見るには、SSH でポートを転送します。ポートをネットワークに公開しないでください。

1. ノート PC で次のコマンドを実行します。

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. その SSH セッションで、リモートホスト上のリポジトリのフォルダーに移動し、`npm start` を実行します。
3. ノート PC で `http://127.0.0.1:4680/` を開きます。

### うまくいかないとき

| メッセージまたは症状 | 対処方法 |
|---|---|
| `kcv: port 4680 is in use` | 別のプログラムがポートを使用しています。`npm start -- --port 4700` を実行するか、空いている任意のポートを使う場合は `npm start -- --port 0` を実行します。 |
| `kcv: no session store at …/sessions` | Kiro CLI がまだセッションを書き込んでいません。`kiro-cli` を一度実行してください。Kiro CLI のホームが別のフォルダーにある場合は、`--kiro-home` を指定します。 |
| `kcv: command not found` | リポジトリのフォルダーで `npm start --` を使うか、[オプション: 任意のフォルダーから `kcv` で実行する](#オプション-任意のフォルダーから-kcv-で実行する)を参照してください。 |
| セッション一覧が空である | ビューアーは V3 セッションのみを表示します。`~/.kiro/sessions/` にファイルがあることを確認してください。 |
| ページに「This session does not exist」と表示される | リンクが間違っているか、セッションのファイルがなくなっています。*Show all sessions* をクリックします。 |
| Kiro CLI のアップグレード後に数値がおかしい | `kcv doctor` を実行します。[Kiro CLI のアップグレード後](docs/guide.md#after-a-kiro-cli-upgrade)を参照してください。 |

## 詳しい情報

その他の情報は[ユーザーガイド](docs/guide.md)（英語）にあります。

- [表示の見方](docs/guide.md#read-the-view): 各パネルの説明と、それぞれの数値の出どころ。
- [Kiro CLI のアップグレード後](docs/guide.md#after-a-kiro-cli-upgrade): `kcv doctor` でビューアーを確認する方法。
- [ブロックタイプの追加](docs/guide.md#add-a-block-type): コードを変更せずにブロックタイプを追加または名前変更する方法。
- [制限事項](docs/guide.md#limits): Kiro CLI が記録しないものと、ビューアーが表示できないもの。
- [プライバシーとセキュリティ](docs/guide.md#privacy-and-security): ビューアーが読み取るもの、保存するもの、マスクするもの。
- [開発](docs/guide.md#develop): テストと完全な検証を実行する方法。

## コントリビュート

バグ報告とプルリクエストを歓迎します。まず [CONTRIBUTING.md](CONTRIBUTING.md) をお読みください。実際のセッションの内容は絶対に投稿しないでください。機密情報が含まれている可能性があります。

## ライセンス

MIT。[LICENSE](LICENSE) を参照してください。ページでは Inter と JetBrains Mono のフォントを [SIL Open Font License](src/web/fonts/) に基づいて使用しています。
