# Suica Pi HTML目次サイト

今まで作った単体HTML（画面操作・LCDダッシュボード・センサー・稼働状況・緊急停止・LCDダークモード）と目次ページ。

安全化: HTML内トークンは除去済み。Pi APIへの接続はサーバー側プロキシ `/api/*` が行い、トークンはRender環境変数 `LCD_TOKEN` から注入される。リポジトリとブラウザにはトークンは出ない。

注意: このサイトを開ける人は誰でもPiを操作できる。URLを人に教えないこと。

Render設定: Web Service / Public Git repository `https://github.com/aoaotv/Bord` / Root Directory `pi-html-site` / Node / Build `npm install` / Start `npm start` / Free。環境変数 `TARGET_HOST=suica-1.tailce8348.ts.net` と `LCD_TOKEN`（Piのトークン）。
