import type { GameMeta } from "./types";

/**
 * 全ゲームのメタ情報。トップページの一覧はここから自動生成される。
 *
 * ゲームを追加する手順:
 * 1. `src/app/games/<slug>/` にページを実装する
 * 2. このリストに1件追加する（slug は 2. のディレクトリ名と一致させる）
 * 3. これだけでトップページの一覧に自動的に出る
 *
 * 詳細は CLAUDE.md の「ゲームの追加手順」を参照。
 */
export const games: GameMeta[] = [
  {
    slug: "prism-drift",
    title: "Prism Drift",
    description:
      "ドリフトする的をレーザーとプリズムで狙う、リアルタイム光学パズル。プリズムをドラッグして光を分岐・反射させ、揺れ動くターゲットを撃ち続けろ。",
    tags: ["arcade", "puzzle", "realtime", "light"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグでプリズムを移動、クリックで種類を切り替え",
      touch: "ドラッグでプリズムを移動、タップで種類を切り替え",
      keyboard: "Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "orbit-sling",
    title: "Orbit Sling",
    description:
      "惑星の重力でコメットの軌道を曲げるスリングショット・ゴルフ。パッドから引っ張って発射し、漂うリングを次々通過してコンボを稼げ。",
    tags: ["arcade", "physics", "gravity", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグして引っ張り、離すと逆方向へ発射",
      touch: "ドラッグして引っ張り、離すと逆方向へ発射",
      keyboard: "←→: 角度調整 / ↑↓: パワー調整 / Enter: 発射 / Space: 一時停止",
    },
    status: "prototype",
  },
  {
    slug: "gravity-herd",
    title: "Gravity Herd",
    description:
      "重力の井戸を操って漂う彗星を中央のリングへ誘導する3Dアークシミュレーター。太陽の重力で軌道を回る彗星を、ドラッグで生む引力で丁寧に手なずけよう。アステロイドに当てるとコンボが切れる。",
    tags: ["arcade", "physics", "3d", "space"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ（クリック押しっぱなし）で重力の井戸を移動",
      touch: "指でドラッグして重力の井戸を移動",
      keyboard: "Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "grid-breach",
    title: "Grid Breach",
    description:
      "回路基板を陣取るテリトリー・アクション。自陣から軌跡を伸ばして外周を囲み、パトロールするセキュリティ・スパークに触れられる前に自陣へ戻って制圧せよ。75%制圧でクリア。",
    tags: ["arcade", "territory", "action", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグした方向へ進路を変更",
      touch: "ドラッグした方向へ進路を変更",
      keyboard: "矢印キー/WASD: 進路変更 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "echo-diver",
    title: "Echo Diver",
    description:
      "漆黒の海底洞窟をソナーだけを頼りに進む潜水艇サバイバル。ピンッと発信すれば岩・真珠・怪物レビヤタンが一瞬見えるが、その音は怪物をその場所へ引き寄せてしまう。",
    tags: ["arcade", "survival", "stealth", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ/長押しした方向へ推進、クリック（タップ判定）でソナー発信",
      touch: "ドラッグ/長押しした方向へ推進、タップでソナー発信",
      keyboard: "矢印キー/WASD: 移動 / E・Enter: ソナー発信 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "chroma-well",
    title: "Chroma Well",
    description:
      "3色のピグメントを混ぜてお題の色を再現する、リアルタイム調色パズル。井戸にインクを盛って混色し、蒸発する前にお題の色を維持し続けて調色を完成させろ。",
    tags: ["arcade", "puzzle", "color", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ/クリックで選択中のピグメントを盛る、パレットクリックで色を切替",
      touch: "ドラッグ/タップで選択中のピグメントを盛る、パレットタップで色を切替",
      keyboard: "1/2/3: 色を切替 / Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "close-hauled",
    title: "Close Hauled",
    description:
      "風上のブイを目指すリアルタイム帆走レース。真正面(ノーゴーゾーン)には進めないヨットを、ジグザグ(タック)で操って刻々と揺れる風を読みながら得点を稼げ。",
    tags: ["arcade", "sailing", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "タップ/ドラッグで進みたい方角を指す",
      touch: "タップ/ドラッグで進みたい方角を指す",
      keyboard: "←→・A/D: 舵を切る / Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "grapple-arc",
    title: "Grapple Arc",
    description:
      "ロープにつかまって振り子の勢いだけで進み続ける、リアルタイム・グラップリングアクション。長押しでアンカーに掴まり、放して飛び、次のアンカーへ着地できるかは自分のタイミング次第。谷底に落ちたら終わり。",
    tags: ["arcade", "physics", "action", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "長押しでロープに掴まる、離すと放たれる",
      touch: "長押しでロープに掴まる、離すと放たれる",
      keyboard: "↑ / W: 長押しで掴まる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "ferro-bloom",
    title: "Ferro Bloom",
    description:
      "砂鉄状の粒子を磁石で操るリアルタイム造形パズル。ドラッグで引き寄せ、タップで斥力に切り替えて押し広げ、粒子をリングの中に集めて満たし続けよう。",
    tags: ["arcade", "puzzle", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ/長押しで磁石を移動、タップで引力⇔斥力を切替",
      touch: "ドラッグ/長押しで磁石を移動、タップで引力⇔斥力を切替",
      keyboard: "矢印キー/WASD: 磁石を移動 / 1: 引力 / 2: 斥力 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "high-wire",
    title: "High Wire",
    description:
      "風にあおられながら綱の上を渡り続けるリアルタイム・バランスアクション。傾いた方向と逆に体重をかけて踏みとどまり、道中のジェムを拾いながらどこまで渡り切れるか勝負しろ。風は時間とともに強くなる。",
    tags: ["arcade", "balance", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "画面の左右どちらかを長押しして体重をかける",
      touch: "画面の左右どちらかを長押しして体重をかける",
      keyboard: "←→・A/D: 長押しで体重をかける / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "rotor-drop",
    title: "Rotor Drop",
    description:
      "回転する釘のリングでマーブルを弾く、リアルタイム・ロータリーピンボール。左右長押しでリングを回してギャップを狙い定め、落ちてくるマーブルを中央のゴールへ導け。連続成功でコンボボーナス。",
    tags: ["arcade", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "画面の左右どちらかを長押ししてリングを回転",
      touch: "画面の左右どちらかを長押ししてリングを回転",
      keyboard: "←→・A/D: 長押しでリングを回転 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "tide-keep",
    title: "Tide Keep",
    description:
      "満ちてくる潮から中央の砦を守り続けるリアルタイム築城サバイバル。ドラッグ/長押しで浜に砂を盛り、押し寄せる波が来る前に砦を要求高さまで保て。潮は徐々に満ち、波は次第に速く高くなる。",
    tags: ["arcade", "survival", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ/長押しで狙った場所に砂を盛る",
      touch: "ドラッグ/長押しで狙った場所に砂を盛る",
      keyboard: "←→・A/D: 長押しでショベルを移動しながら盛る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "powder-rush",
    title: "Powder Rush",
    description:
      "雪山を転がり落ちながら育つスノーボールのリアルタイム3Dサバイバル。新雪を巻き込んで大きくなり、小岩は十分育てば押しつぶせるが、木には必ずぶつかると縮む。何もしなくても陽射しで少しずつ縮み、縮みきると終了。",
    tags: ["arcade", "survival", "physics", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグ/クリックした位置へスノーボールを移動",
      touch: "ドラッグした位置へスノーボールを移動",
      keyboard: "←→・A/D: 左右移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "pulse-lock",
    title: "Pulse Lock",
    description:
      "回転する複数のタンブラーを、指針がターゲットゾーンに重なった瞬間にタップして解錠するリアルタイム・ロックピッキング。外すとライフが減り、解錠しきるたびにロックは増えて速く狭くなっていく。",
    tags: ["arcade", "timing", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "クリックで、狙ったリングのターゲットゾーンに指針が重なった瞬間に解錠",
      touch: "タップで、狙ったリングのターゲットゾーンに指針が重なった瞬間に解錠",
      keyboard: "Enter: 解錠を試みる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "wheel-throw",
    title: "Wheel Throw",
    description:
      "回転するろくろの上で粘土を挽くリアルタイム陶芸パズル。水色の点線のお手本に壁の太さを近づけ、水分が尽きるか自分で仕上げて採点しよう。中心まで押し込みすぎると壁が崩れて0点になる。",
    tags: ["arcade", "puzzle", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "ドラッグで壁の太さを狙った位置へ押し出す、ボタンクリックで仕上げる",
      touch: "ドラッグで壁の太さを狙った位置へ押し出す、タップで仕上げる",
      keyboard:
        "矢印キー/WASD: 高さ選択+押し引き / Enter: 仕上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "loom-weave",
    title: "Loom Weave",
    description:
      "刻々と示される糸色をリングが閉じきる前に選び続ける、リアルタイム機織りリズムパズル。外すたびに生地が傷んで耐久が減り、テンポは織るほど速くなる。目標の段数まで織り切れるか。",
    tags: ["arcade", "rhythm", "puzzle", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "クリックで指示された色のボタンを選ぶ",
      touch: "タップで指示された色のボタンを選ぶ",
      keyboard: "1: 藍 / 2: 金 / 3: 緋 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "firefly-sync",
    title: "Firefly Sync",
    description:
      "暮れゆく草原でホタルの明滅を仲間の合唱へ導くリアルタイム同期パズル。タップで放つ光のパルスが群れの合意位相へ個体を引き寄せ、秩序変数を押し上げる。合唱計が満ちる前に日が沈むと夜が終わる。",
    tags: ["arcade", "puzzle", "sync", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-14",
    controls: {
      mouse: "クリックで画面内にパルスを送る(エネルギーが必要)",
      touch: "タップで画面内にパルスを送る(エネルギーが必要)",
      keyboard: "Enter: 中央にパルスを送る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kite-duel",
    title: "Kite Duel",
    description:
      "凧糸で相手の凧糸を切り裂く、風祭りの凧合戦アクション。錨から伸びる自分の凧を旋回させて漂うライバルの凧糸に重ね、素早く揺さぶって断ち切ろう。風が絶えず糸を揺らすので気を抜くと逃げられる。",
    tags: ["arcade", "action", "realtime", "festival"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグで凧の向きを操作、相手の凧糸に重ねて素早く揺さぶり切る",
      touch: "ドラッグで凧の向きを操作、相手の凧糸に重ねて素早く揺さぶり切る",
      keyboard: "矢印キー/AD: 凧の向きを旋回 / Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "switchboard-shift",
    title: "Switchboard Shift",
    description:
      "次々と鳴る回線を捌くリアルタイム交換手パズル。光る発信ジャックから同じ色の受信ジャックへケーブルをドラッグして繋ぎ、タイムアウトする前に接続せよ。誤接続や放置はライフを削り、鳴る回線は次第に増えて忙しくなる。",
    tags: ["arcade", "puzzle", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "光っている発信ジャックからドラッグし、同じ色の受信ジャックの上で放して接続",
      touch: "光っている発信ジャックからドラッグし、同じ色の受信ジャックの上で放して接続",
      keyboard:
        "1〜5: 発信ジャックを選択してケーブルを持つ、再度1〜5で相手ジャックへ接続 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "gyro-vault",
    title: "Gyro Vault",
    description:
      "盤面を傾けてボールを転がすリアルタイム金庫破りパズル。落とし穴を避けながらチェックポイントを踏み、奥の宝石ゴールへたどり着け。ゴールするたびに次の金庫室はより複雑になる。",
    tags: ["arcade", "puzzle", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグした方向・距離で盤面を傾ける",
      touch: "ドラッグした方向・距離で盤面を傾ける",
      keyboard: "矢印キー/WASD: 盤面を傾ける / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "grain-scale",
    title: "Grain Scale",
    description:
      "天秤の両皿に降り注ぐ砂を注ぎ分け、目標の重さで釣り合わせ続けるリアルタイム・バランスパズル。砂を落とす壺をドラッグして左右に動かし、傾きすぎて砂がこぼれる前に両皿を目標の帯へ収めよう。",
    tags: ["arcade", "balance", "puzzle", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグで砂を注ぐ壺を左右に移動",
      touch: "ドラッグで壺を左右に移動",
      keyboard: "矢印キー/AD: 壺を移動 / Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "frost-curl",
    title: "Frost Curl",
    description:
      "氷上でストーンを滑らせるリアルタイム・カーリング物理パズル。ドラッグで引いて離すと逆方向へ投球し、飛行中は長押しでスイープして摩擦とカールを抑えられる。ホグラインを越えないとバーン、エンドを重ねるほどガードが増えて狙いにくくなる。",
    tags: ["arcade", "physics", "curling", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグして引っ張り離すと投球、飛行中は長押しでスイープ",
      touch: "ドラッグして引っ張り離すと投球、飛行中は長押しでスイープ",
      keyboard:
        "矢印キー: 角度/パワー調整 / Enter: 投球 / Sキー長押し: スイープ / 1・2: カール方向 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "spindle-circus",
    title: "Spindle Circus",
    description:
      "5本の柱で回る皿を落とす前にタップしてスピンをかけ直し続けるリアルタイム皿回しジャグリング。ぎりぎりで回すほど高得点だが、目を離すと皿は落ちてライフが減る。柱は次々増え、ぐらつく速さも徐々に上がる。",
    tags: ["arcade", "juggling", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "回っている柱をクリックしてスピンをかけ直す",
      touch: "回っている柱をタップしてスピンをかけ直す",
      keyboard: "1〜5: 対応する柱にスピンをかけ直す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "gold-seam",
    title: "Gold Seam",
    description:
      "割れた器を金継ぎで直すリアルタイム集中力パズル。ひびの始点からポインタを離さずになぞり続けて金を継ごう。経路を外れると金粉が無駄になり、尽きると器は割れてしまう。",
    tags: ["arcade", "puzzle", "precision", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグでひびの始点からポインタを進め、なぞって金を継ぐ",
      touch: "ドラッグでひびの始点からポインタを進め、なぞって金を継ぐ",
      keyboard: "Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "signal-lantern",
    title: "Signal Lantern",
    description:
      "灯台の光の長さを読んで打ち返す、モールス信号風リアルタイム・タイミングパズル。短い点滅(点)には短く、長い点滅(線)には長くレバーを握って応答しよう。ラウンドを重ねるほど信号数が増え、応答の制限時間も縮む。",
    tags: ["arcade", "timing", "rhythm", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "画面を長押しして離す(長押し時間で点/線を選ぶ)",
      touch: "画面を長押しして離す(長押し時間で点/線を選ぶ)",
      keyboard: "Enterキー長押しで応答 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kendama-swing",
    title: "Kendama Swing",
    description:
      "紐でつながった玉をカップで操るリアルタイム剣玉アクション。カップをドラッグして玉を振り上げ、受け口に飛び込んだ瞬間にキャッチしてコンボを繋ごう。キャッチするほど受け口は狭く玉は速くなり、床に落とすとライフが減る。",
    tags: ["arcade", "physics", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグ/長押しでカップを移動",
      touch: "ドラッグ/長押しでカップを移動",
      keyboard: "矢印キー/WASD: カップを移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "dohyo-duel",
    title: "Dohyo Duel",
    description:
      "土俵の中央でせめぎ合うリアルタイム押し相撲。長押しでためて離すと押し込め、相手の突き直後に押し返すと会心の反撃になる。ため中に突かれると大きく崩されるので駆け引きが重要。土俵の外まで押し切れば勝ち、3敗で本日の取組終了。",
    tags: ["arcade", "action", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "長押しでため、離すと押し込む",
      touch: "長押しでため、離すと押し込む",
      keyboard: "Enter: 長押しでため、離すと押し込む / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "topiary-trim",
    title: "Topiary Trim",
    description:
      "円形の目標シルエットからはみ出す前に枝を刈り込み続けるリアルタイム剪定パズル。放射状に伸びる枝をタップ/クリックで剪定し、はみ出したまま放置すると枝が折れて体力が減る。刈り込むほど充填率が上がりスコアが伸びる。",
    tags: ["arcade", "puzzle", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "はみ出した枝をクリックして剪定",
      touch: "はみ出した枝をタップして剪定",
      keyboard:
        "矢印キー/AD: シアーを回転 / Enter: シアーの位置で剪定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "shadow-cast",
    title: "Shadow Cast",
    description:
      "光源とスクリーンの間で人形を操り、壁に映る影の位置と大きさをお題にぴったり重ねて保ち続けるリアルタイム影絵パズル。光源に近づくほど影は大きく映るが、左右に動かせる幅は狭くなる。重ねるほどお題は厳しく速くなる。",
    tags: ["arcade", "puzzle", "light", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグで人形を移動(上下で光源からの距離、左右で位置)",
      touch: "ドラッグで人形を移動(上下で光源からの距離、左右で位置)",
      keyboard: "矢印キー/WASD: 人形を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "bellows-forge",
    title: "Bellows Forge",
    description:
      "温度帯を保ちながら金属を打つリアルタイム鍛冶パズル。左を長押しして送風し、ゲージの目標帯に温度が入ったら右をタップして打とう。帯を外すと品質が減り、送風しすぎて振り切ると焦げついて減点される。",
    tags: ["arcade", "puzzle", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "左側を長押しで送風、右側をクリックで打つ",
      touch: "左側を長押しで送風、右側をタップで打つ",
      keyboard: "W/↑: 長押しで送風 / S・↓・Enter: 打つ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "dandelion-gale",
    title: "Dandelion Gale",
    description:
      "綿毛の種を風で操るリアルタイム・サバイバルパズル。ドラッグ/長押しした位置から吹く風で種を反対側へ押し、点在する花畑へ届け続けよう。降ってくる雨粒に当たるとライフが減り、コンボが増えるほど雨は激しくなる。",
    tags: ["arcade", "survival", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "ドラッグ/長押しした位置から風を送り、種を反対側へ押し出す",
      touch: "ドラッグ/長押しした位置から風を送り、種を反対側へ押し出す",
      keyboard: "矢印キー/WASD: 押し出す方向を指定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "constellation-echo",
    title: "Constellation Echo",
    description:
      "星座の光る順番を覚えて同じ順にタップし直すリアルタイム記憶パズル。星をつなぐ光の軌跡を一度だけ見せてもらえるので、消える前に順路を頭に焼き付けよう。クリアするたびに手順は1つずつ長くなる。",
    tags: ["arcade", "puzzle", "memory", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-15",
    controls: {
      mouse: "光った順に星をクリックして選ぶ",
      touch: "光った順に星をタップして選ぶ",
      keyboard: "1〜8: 対応する星を選択 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "talon-dive",
    title: "Talon Dive",
    description:
      "巣とライバルの鷹の間で獲物を狩り続けるリアルタイム狩猟シミュレーター。ドラッグした方向へ隼を滑空させて逃げる獲物を仕留めよう。巣の外ではスタミナが減り続け、尽きる前に戻らないと力尽きる。ライバルに先を越されるとストリークが切れる。",
    tags: ["arcade", "hunting", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-22",
    controls: {
      mouse: "ドラッグ/長押しした方向へ隼を滑空させる",
      touch: "ドラッグ/長押しした方向へ隼を滑空させる",
      keyboard: "矢印キー/WASD: 滑空方向を指定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "thermal-glider",
    title: "Thermal Glider",
    description:
      "紙飛行機で上昇気流(サーマル)を捕まえながら飛び続けるリアルタイム3Dグライダー。左右で旋回、上下で昇降しながらオレンジ色のサーマルに入って高度を稼ごう。何もしなければ重力で沈み、鳥にぶつかると高度が大きく減って0になると墜落する。",
    tags: ["arcade", "flight", "physics", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-09-25",
    controls: {
      mouse: "ドラッグ/長押しした位置へ旋回、上下位置で昇降を操作",
      touch: "ドラッグ/長押しした位置へ旋回、上下位置で昇降を操作",
      keyboard: "矢印キー/WASD: 旋回(左右)・昇降(上下) / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "shredder-line",
    title: "Shredder Line",
    description:
      "ベルトコンベアを流れるスクラップを同じ色のシュートへ仕分け続けるリアルタイム工場パズル。ドラッグで掴んでシュートへ投入し、シュレッダーに届く前に捌き切れ。捌くほどベルトは速く、出現間隔も短くなる。",
    tags: ["arcade", "sorting", "industrial", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-01",
    controls: {
      mouse: "ドラッグでスクラップを掴み、同じ色のシュートの上で離して投入",
      touch: "ドラッグでスクラップを掴み、同じ色のシュートの上で離して投入",
      keyboard:
        "1〜3: 最も危険なスクラップを対応するシュートへ即投入 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "senko-spark",
    title: "Senko Spark",
    description:
      "線香花火の火球をできるだけ揺らさずに持ち続けるリアルタイム集中力パズル。持ち手を素早く動かすと火球が離れて不安定になり、安定度が尽きると火球が落ちて終わる。漂う火花をタップで掬うとボーナスだが、掬う反動で火球が跳ねるリスクもある。",
    tags: ["arcade", "precision", "balance", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-09",
    controls: {
      mouse: "ドラッグ/長押しで持ち手を動かす、動かさずタップで近くの火花を掬う",
      touch: "ドラッグ/長押しで持ち手を動かす、動かさずタップで近くの火花を掬う",
      keyboard: "矢印キー/WASD: 持ち手を移動 / Enter: 火花を掬う / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "blackout-ferry",
    title: "Blackout Ferry",
    description:
      "夜の海峡をサーチライトから隠れながら渡るリアルタイム潜入ボート。回転するサーチライトに照らされ続けると疑心度が満ちて拿捕されてしまう。ブーストで速く渡れるが、照らされたときのリスクも増す。渡り切るたびに次の航海はサーチライトが増える。",
    tags: ["arcade", "stealth", "realtime", "night"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-19",
    controls: {
      mouse: "ドラッグ/クリックした位置へ舟を左右に操舵、ボタン長押しでブースト",
      touch: "ドラッグ/タップした位置へ舟を左右に操舵、ボタン長押しでブースト",
      keyboard: "矢印キー/AD: 操舵 / Shift長押し: ブースト / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "rapids-slalom",
    title: "Rapids Slalom",
    description:
      "急流を下るリアルタイム・スラロームカヤック。緑のゲートはそのまま、赤のゲートはブレース(パドルで身構える)しながら通過し、流れてくる岩を避けよう。コンボが伸びるほど流れは速く、ゲートの隙間は狭くなる。",
    tags: ["arcade", "sports", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-27",
    controls: {
      mouse: "ドラッグ/クリックした位置へ操舵。クリックでブレースも発動",
      touch: "ドラッグ/タップした位置へ操舵。タップでブレースも発動",
      keyboard: "矢印キー/AD: 操舵 / Enter: ブレース発動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "ember-loft",
    title: "Ember Loft",
    description:
      "バーナーの熱で高度を操るリアルタイム熱気球サバイバル。低層・中層・高層で強さの変わる風を読んで追い風の層へ移り、雲や鳥を避けながら上昇気流のオーブを集めよう。熱を失って地面に触れると即座に墜落する。",
    tags: ["arcade", "survival", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-26",
    controls: {
      mouse: "画面を長押しでバーナー点火(上昇)、離すと冷えて下降",
      touch: "画面を長押しでバーナー点火(上昇)、離すと冷えて下降",
      keyboard: "↑・W: 長押しでバーナー点火 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "sensu-fold",
    title: "Sensu Fold",
    description:
      "紙の扇(せんす)を1枚ずつ折りたたむリアルタイム折り紙パズル。上下の動きで折り角度を合わせ、揺れ動くターゲット帯に重なったところでピン留めしよう。外すと紙が傷み、畳み終えるほど扇は長く目標帯は細く速くなる。",
    tags: ["arcade", "puzzle", "precision", "craft", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-09-30",
    controls: {
      mouse: "ポインタを上下に動かして折り角度を調整、クリックでその角度にピン留め",
      touch: "ドラッグして折り角度を調整、指を離すとその角度にピン留め",
      keyboard: "↑↓・W/S: 折り角度を調整 / Enter: ピン留め / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "flail-ward",
    title: "Flail Ward",
    description:
      "鎖につながったフレイル(鉄球)を振り回して中央のコアを守るリアルタイム防衛パズル。ポインタの方向へバネ物理で追従する鉄球で、四方から迫るメテオを弾き返せ。コアに当たるとライフが減り、時間とともにメテオは増え速くなる。",
    tags: ["arcade", "physics", "defense", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-04",
    controls: {
      mouse: "ドラッグ/長押しでフレイルをポインタの方向へ振り回す",
      touch: "ドラッグ/長押しでフレイルをポインタの方向へ振り回す",
      keyboard: "矢印キー/A・D: フレイルを回転 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "orb-weaver",
    title: "Orb Weaver",
    description:
      "巣を守る蜘蛛となり、糸を伝って中心へ迫る虫を捕獲圏のタイミングで弾き落とすリアルタイム反射神経パズル。中心まで到達されると糸が破れ、補修するまでその糸では虫を捕らえられなくなる。",
    tags: ["arcade", "reflex", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-07",
    controls: {
      mouse: "クリックで糸を選び、虫が光る捕獲圏に入った瞬間に弾く。破れた糸は長押しで補修",
      touch: "タップで糸を選び、虫が光る捕獲圏に入った瞬間に弾く。破れた糸は長押しで補修",
      keyboard: "1〜6: 対応する糸を選択・捕獲(長押しで補修) / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "prize-crane",
    title: "Prize Crane",
    description:
      "レール上のクレーンを操るリアルタイム・クレーンゲーム。狙いを定めて降ろし、つかんだ景品を振り落とさないよう搬出口まで運んで獲得しよう。アテンプトは限られており、獲得を重ねるほどつかめる許容は狭く、動きも速くなる。",
    tags: ["arcade", "precision", "crane", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-02",
    controls: {
      mouse: "ドラッグでクレーンを左右に移動、ボタンクリックで降ろす/置く",
      touch: "ドラッグでクレーンを左右に移動、ボタンタップで降ろす/置く",
      keyboard: "←→・A/D: クレーンを移動 / Enter: 降ろす・置く / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "rapids-weave",
    title: "Rapids Weave",
    description:
      "急流を下り続けるリアルタイム・カヤックウィーヴィング。左右に傾けて岩と岸を避け、ブイの間を通り抜けてコンボを稼げ。流れは時間とともに速くなり、川幅も次第に狭くなる。",
    tags: ["arcade", "survival", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-05",
    controls: {
      mouse: "ドラッグ/長押しした位置へカヤックを傾けて操舵",
      touch: "ドラッグ/長押しした位置へカヤックを傾けて操舵",
      keyboard: "矢印キー/AD: 長押しで左右に傾ける / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "rail-weaver",
    title: "Rail Weaver",
    description:
      "峡谷を渡るトロッコの前方に途切れたレールが現れ続けるリアルタイム補修パズル。近づいたら画面をタップして板を渡し、板の在庫が尽きたり補修が遅れたりすると脱線する。進むほどトロッコは速くなり、レールの切れ目も頻発する。",
    tags: ["arcade", "survival", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-03",
    controls: {
      mouse: "キャンバスをクリックして最も近いレールの切れ目に板を渡す",
      touch: "キャンバスをタップして最も近いレールの切れ目に板を渡す",
      keyboard: "Enter: 板を渡す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "glass-turn",
    title: "Glass Turn",
    description:
      "炉から取り出した玉を膨らませて狙った大きさに仕上げるリアルタイム吹きガラス工芸パズル。長押しで送風しながら左右に振って転がし、歪みを抑えつつ目標の帯で仕上げよう。膨らませすぎれば割れ、転がし忘れれば歪んで崩れる。",
    tags: ["arcade", "puzzle", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-11",
    controls: {
      mouse: "長押しで送風(膨らむ)、押しながら左右に振って転がす、ボタンクリックで仕上げる",
      touch: "長押しで送風(膨らむ)、押しながら左右に振って転がす、タップで仕上げる",
      keyboard: "Enter長押し: 送風 / ←→・AD: 転がす / F: 仕上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "holding-pattern",
    title: "Holding Pattern",
    description:
      "計器のない管制塔から複数の機体を誘導するリアルタイム航空管制パズル。機体をドラッグで選び、滑走路の先に立つビーコンまで狙いを引き延ばして方位を揃え、着陸させ続けよう。機体同士を接近させすぎず、燃料が尽きる前に導けるかが勝負。",
    tags: ["arcade", "simulation", "routing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-10",
    controls: {
      mouse: "機体をドラッグして選択し、狙いたい方角まで引き延ばして方位を設定",
      touch: "機体をドラッグして選択し、狙いたい方角まで引き延ばして方位を設定",
      keyboard:
        "N: 最も燃料が少ない機体を選択 / ←→・A・D: 選択機の方位を回転 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "cornice-watch",
    title: "Cornice Watch",
    description:
      "山の斜面に積もる雪を人為的に崩し続けて麓の集落を雪崩から守るリアルタイム防災シミュレーター。レーンをタップして予防的に雪を落とせるが、際どく溜め込んでからの解放は高得点な代わりに隣のレーンへ飛び火する。放置してレーンが満杯になると集落に直撃してダメージが入る。",
    tags: ["arcade", "management", "survival", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-23",
    controls: {
      mouse: "レーンをクリックして人為的に雪を崩す",
      touch: "レーンをタップして人為的に雪を崩す",
      keyboard: "1〜6: 対応するレーンを崩す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "nigiri-rush",
    title: "Nigiri Rush",
    description:
      "回転寿司のレーンから注文と同じネタだけを狙って取るリアルタイム仕分けパズル。注文はネタを取るたびに変わり、違うネタを取る・わさびに触れる・注文を取り逃すといずれもライフが減る。連続成功で流れは速く忙しくなる。",
    tags: ["arcade", "puzzle", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-20",
    controls: {
      mouse: "注文と同じネタがあるレーンのボタンをクリックして取る",
      touch: "注文と同じネタがあるレーンのボタンをタップして取る",
      keyboard: "1〜3: 対応するレーンを取る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "ember-ward",
    title: "Ember Ward",
    description:
      "夜の集落へ降り注ぐ火の粉を、ドラッグで描いた結界の線で弾き返すリアルタイム防衛アクション。結界は数秒で消えるので、置き場所とタイミングを読んで社を守り抜け。続けて弾くほどコンボが伸び、社に火の粉が届くとライフが減る。",
    tags: ["arcade", "action", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-24",
    controls: {
      mouse: "ドラッグで結界の線を描き、火の粉を弾き返す",
      touch: "ドラッグで結界の線を描き、火の粉を弾き返す",
      keyboard:
        "矢印キー/WASD: 結界カーソルを移動 / Enter: カーソル位置に結界を設置 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "koi-climb",
    title: "Koi Climb",
    description:
      "滝を遡る鯉を操るリアルタイム登流サバイバル。ドラッグで鯉を導き、岩と流木を避けながら真珠を集めて体力を保とう。流れは徐々に速くなり、体力が尽きると押し流されて終了する。",
    tags: ["arcade", "survival", "realtime", "physics"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-21",
    controls: {
      mouse: "ドラッグ/長押しした位置へ鯉を誘導",
      touch: "ドラッグ/長押しした位置へ鯉を誘導",
      keyboard: "矢印キー/WASD: 鯉を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "homing-arc",
    title: "Homing Arc",
    description:
      "ブーメランを投げて戻ってくる瞬間をキャッチし続けるリアルタイム・タイミングアクション。ドラッグで引っ張って離すと弧を描いて飛んでいき、戻ってきて「キャッチ!」の表示中にタップで受け止めよう。岩に当たるかキャッチし損ねるとライフが減り、コンボが伸びるほど岩は増えてキャッチの窓は狭くなる。",
    tags: ["arcade", "timing", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-29",
    controls: {
      mouse: "ドラッグして引っ張り、離すと逆方向へ投げる。戻ってきたらクリックでキャッチ",
      touch: "ドラッグして引っ張り、離すと逆方向へ投げる。戻ってきたらタップでキャッチ",
      keyboard:
        "矢印キー/WASD: 角度・パワー調整 / Enter: 投げる・キャッチ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "noodle-pull",
    title: "Noodle Pull",
    description:
      "麺を引き伸ばして畳むリアルタイム拉麺職人パズル。長押しで麺を伸ばし、ちょうどいい伸び具合のゾーンで離して畳めば麺は倍の本数に。伸ばしすぎると千切れ、ためらっていると鮮度が尽きてしまう。",
    tags: ["arcade", "craft", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-12",
    controls: {
      mouse: "長押しで麺を引き伸ばし、離すと畳む",
      touch: "長押しで麺を引き伸ばし、離すと畳む",
      keyboard: "Enter: 長押しで引き伸ばし、離すと畳む / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "auger-drop",
    title: "Auger Drop",
    description:
      "凍った湖でルアーを操るリアルタイム穴釣りシミュレーター。魚の近くで素早く揺すって誘い、食いついたら長押しでリールを巻こう。テンションを上げすぎると糸が切れて魚を逃し、放っておくと寒さで体力(あたたかさ)が尽きてしまう。",
    tags: ["arcade", "fishing", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-09-28",
    controls: {
      mouse: "ドラッグ/長押しでルアーを操作。掛かったら長押しでリール",
      touch: "ドラッグ/長押しでルアーを操作。掛かったら長押しでリール",
      keyboard:
        "矢印キー/WASD: ルアー操作 / Enter: その場で長押し(リール) / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "satellite-uplink",
    title: "Satellite Uplink",
    description:
      "パラボラアンテナで夜空を横切る衛星を追いかけ続けるリアルタイム・トラッキングパズル。狙った方角と高度にアンテナを向け続けてロックを維持し、データを受信しよう。照準が外れるとノイズが蓄積し、満ちると回線切断。",
    tags: ["arcade", "tracking", "realtime", "space"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-13",
    controls: {
      mouse: "ドラッグ/長押しした方角・高度へアンテナを向ける",
      touch: "ドラッグ/長押しした方角・高度へアンテナを向ける",
      keyboard: "矢印キー/WASD: アンテナを方位・高度方向へ旋回 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "baton-sync",
    title: "Baton Sync",
    description:
      "指揮棒の位置でオーケストラの「テンポ」と「音量」を同時に操るリアルタイム指揮者パズル。左右でテンポ、上下で音量を表現し、刻々と変わる目標の帯に合わせ続けよう。外れている時間が長いと観客の集中力が切れて演奏が崩壊する。",
    tags: ["arcade", "music", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-14",
    controls: {
      mouse: "ドラッグ/長押しでバトンを移動（左右=テンポ、上下=音量）",
      touch: "ドラッグ/長押しでバトンを移動（左右=テンポ、上下=音量）",
      keyboard: "矢印キー/WASD: バトンを移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "taut-line",
    title: "Taut Line",
    description:
      "リールを巻いて魚を釣り上げるリアルタイム・テンション管理釣りゲーム。長押しで巻き寄せ、魚が走っている間は手を止めてラインが切れるのを防げ。巻き切ればコンボ的に次の魚はより手強くなる。",
    tags: ["arcade", "fishing", "tension", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-08",
    controls: {
      mouse: "長押しでリールを巻く(離すとリールは止まる)",
      touch: "長押しでリールを巻く(離すとリールは止まる)",
      keyboard: "Enterキー長押し: リールを巻く / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "taut-line-pump",
    title: "Taut Line Pump",
    description:
      "魚を巻き寄せるリアルタイム釣りアクション。画面を押して上へ引く「ポンピング」動作でリールを巻き、魚が穏やかな間に寄せよう。強く引く(run)間に巻きすぎるとラインが切れ、油断すると限界距離まで逃げられる。",
    tags: ["arcade", "fishing", "tension", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-06",
    controls: {
      mouse: "画面を押し下げたまま上方向へ引き上げる動きを繰り返してリールを巻く",
      touch: "画面を押したまま上方向へスワイプする動きを繰り返してリールを巻く",
      keyboard: "↑ / W を連打してリールを巻く / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "relic-dust",
    title: "Relic Dust",
    description:
      "砂に埋もれた遺物を刷毛で払い続けるリアルタイム発掘パズル。薄くなった遺物を素早く払うとヒビが入るので、スタミナを見ながらゆっくり払って発掘率を上げよう。ラウンドを重ねるほど遺物は大きく、許容速度と制限時間は厳しくなる。",
    tags: ["arcade", "puzzle", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-15",
    controls: {
      mouse: "ドラッグ/長押しで刷毛を動かして砂を払う(速すぎるとヒビが入る)",
      touch: "ドラッグ/長押しで刷毛を動かして砂を払う(速すぎるとヒビが入る)",
      keyboard: "矢印キー/WASD: 刷毛を移動 / Enterキー長押し: 払う / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "spore-surge",
    title: "Spore Surge",
    description:
      "夜の森で自動反撃する胞子の精霊を操り、迫る影ダニの大群をドラッグ移動だけで生き延びるリアルタイム・サバイバル。花粉を集めてレベルアップしたら3つの強化から1つを選び、できるだけ長く生き残れ。",
    tags: ["arcade", "survival", "roguelite", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-16",
    controls: {
      mouse: "ドラッグ/長押しした位置へ移動。レベルアップ時は強化カードをクリックで選択",
      touch: "ドラッグ/長押しした位置へ移動。レベルアップ時は強化カードをタップで選択",
      keyboard: "矢印キー/WASD: 移動 / 1〜3: 強化を選択 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "pagoda-stack",
    title: "Pagoda Stack",
    description:
      "振り子状に揺れる段をタイミングよく落として積み上げるリアルタイム五重塔ビルダー。下の段とのズレがそのまま次の段の幅になるので、ずらすほど塔は細くなる。外すか薄すぎて崩れると終了、高く積むほど振れと風は速くなる。",
    tags: ["arcade", "timing", "stacking", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-17",
    controls: {
      mouse: "クリックで、振れている段をその位置に積む",
      touch: "タップで、振れている段をその位置に積む",
      keyboard: "Enter: 積む / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kana-trail",
    title: "Kana Trail",
    description:
      "5×5の仮名グリッドをなぞって言葉を探すリアルタイム言葉つなぎパズル。隣接するタイルをドラッグでつないで言葉を作り、タイムリミットが尽きる前にできるだけ多くの言葉を見つけてスコアを稼げ。同じ言葉は2回数えられない。",
    tags: ["arcade", "puzzle", "word", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-18",
    controls: {
      mouse: "タイルをドラッグしてなぞり、隣接する文字をつないで言葉を作る。離すと確定",
      touch: "タイルを指でなぞって隣接する文字をつなぎ、言葉を作る。離すと確定",
      keyboard:
        "矢印キー/WASD: カーソル移動 / Enter: タイルを鎖に追加 / Backspace: 1文字戻す / F: 確定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kyusu-pour",
    title: "Kyusu Pour",
    description:
      "ベルトコンベアで流れてくる湯呑みへ、急須でお茶を注ぐ長押しタイミングゲーム。お茶は落ちるのに時間がかかるので、湯呑みの到着を先読みして注ぎ始め、空中の分まで見越して白い線ぴったりで止めよう。こぼしすぎや注ぎ損ないでライフが減る。",
    tags: ["arcade", "timing", "one-button", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-18",
    controls: {
      mouse: "長押しで急須を傾けて注ぐ",
      touch: "長押しで急須を傾けて注ぐ",
      keyboard: "↓/S: 長押しで注ぐ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "domino-reach",
    title: "Domino Reach",
    description:
      "ドミノを並べてからGOで起爆する「配置→実行」型の連鎖反応パズル。標準ドミノとコースの溝を飛び越えられるブースタードミノを限られた本数だけ置いて、スタートの起爆からゴールの旗まで連鎖を途切れさせずに届かせろ。",
    tags: ["arcade", "puzzle", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-19",
    controls: {
      mouse:
        "パレットをクリックしてドミノを選択し、コース上をクリックで設置。未武装でドミノをクリックすると回収。GOで連鎖開始",
      touch:
        "パレットをタップしてドミノを選択し、コース上をタップで設置。未武装でドミノをタップすると回収。GOで連鎖開始",
      keyboard:
        "1: 標準ドミノを選択 / 2: ブースタードミノを選択 / G: 連鎖開始 / R: 最初からやり直す / Space: 一時停止",
    },
    status: "prototype",
  },
  {
    slug: "taiko-pulse",
    title: "Taiko Pulse",
    description:
      "右から流れてくる音符をドン(赤・塗りつぶし)とカツ(青・縁取り)で叩き分けるリアルタイム太鼓リズムゲーム。判定リングに重なった瞬間を狙い、捌き切るたびにテンポと音符数が増していく。",
    tags: ["arcade", "rhythm", "music", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-20",
    controls: {
      mouse: "DON/KATSUボタンをクリックして演奏",
      touch: "DON/KATSUボタンをタップして演奏",
      keyboard: "F: ドン / J: カツ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "crux-hold",
    title: "Crux Hold",
    description:
      "岩壁を交互の手で登り続けるリアルタイム・ボルダリング反射パズル。要求された側の手のホールドが光った瞬間にLEFT/RIGHTを叩いて掴め。手を間違える・タイミングを外す・見逃すと支えている側の腕力が減り、両腕とも尽きると滑落する。登るほど判定は狭く速くなる。",
    tags: ["arcade", "climbing", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-21",
    controls: {
      mouse: "画面の左半分/右半分をクリック、または下部のLEFT/RIGHTボタンをクリックして掴む",
      touch: "画面の左半分/右半分をタップ、または下部のLEFT/RIGHTボタンをタップして掴む",
      keyboard: "←・A: LEFT / →・D: RIGHT / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "bubble-garden",
    title: "Bubble Garden",
    description:
      "長押しで育てた泡を風に流されながら花まで届けるリアルタイム精度パズル。泡の大きさと花の種類を合わせ、中心へ寄せて開花させよう。粘りすぎると暴発し、虫に触れても失敗する。",
    tags: ["arcade", "puzzle", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-22",
    controls: {
      mouse: "長押しで泡を育てて放つ(ボタンまたはキャンバス)。飛行中はドラッグで狙いを調整",
      touch: "長押しで泡を育てて放つ(ボタンまたはキャンバス)。飛行中はドラッグで狙いを調整",
      keyboard: "Enter長押し: 泡を育てて放つ / ←→・AD: 狙いを調整 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "beigoma-duel",
    title: "Beigoma Duel",
    description:
      "土俵の中でベーゴマを削り合うリアルタイム対戦物理シム。ドラッグで引いて離すと自分のベーゴマが加速するが、発射も衝突もすべて「スピン」を削る諸刃の剣。相手のスピンを先に0にすれば勝ち、自分のスピンが尽きるとライフが減る。",
    tags: ["arcade", "duel", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-23",
    controls: {
      mouse: "ドラッグして引っ張り、離すと逆方向へ発射",
      touch: "ドラッグして引っ張り、離すと逆方向へ発射",
      keyboard: "矢印キー/WASD: 照準回転・パワー調整 / Enter: 発射 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "moth-lantern",
    title: "Moth Lantern",
    description:
      "夜の庭園で蛾の群れをランタンの光で祠まで導くリアルタイム群導パズル。一度でも光に当てた蛾は以後自分で祠へ進んでくれるが、まだ当てていない蛾は闇をうろつき、鬼火に捕まるか迷い続けるかで失われてしまう。迷う蛾が一定数を超えると終了、時間が経つほど蛾の出現も鬼火も増えていく。",
    tags: ["arcade", "survival", "herding", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-24",
    controls: {
      mouse: "ドラッグ/長押しした位置へランタンを移動",
      touch: "ドラッグ/長押しした位置へランタンを移動",
      keyboard: "矢印キー/WASD: ランタンを移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "soroban-rush",
    title: "Soroban Rush",
    description:
      "そろばんの珠を操って目標の数にぴったり合わせるリアルタイム速算パズル。梁の上をタップで5珠、下をドラッグで1珠を調整し、タイムアップ前に「決定」で答えよう。正解するたびに桁は増え、制限時間は短くなる。",
    tags: ["arcade", "puzzle", "math", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-25",
    controls: {
      mouse: "梁より上をクリックで5珠を切替、下をドラッグで1珠の数を調整、「決定」で答える",
      touch: "梁より上をタップで5珠を切替、下をドラッグで1珠の数を調整、「決定」で答える",
      keyboard:
        "←→・AD: 桁を選択 / ↑↓・WS: 選択中の桁を+1/-1 / Enter: 決定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "truffle-trail",
    title: "Truffle Trail",
    description:
      "愛犬と森でトリュフを探すリアルタイム捜索パズル。犬をドラッグで誘導し、匂いの強さだけを頼りに埋まったトリュフへ近づいて掘り出そう。見つけても掘り出す前に新鮮さが尽きると腐ってしまい、腐らせすぎると狩りは終わる。掘るほど同時に探すトリュフが増え、新鮮さが保てる時間も短くなる。",
    tags: ["arcade", "search", "puzzle", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-26",
    controls: {
      mouse: "ドラッグ/クリックした位置へ犬を誘導、長押しで掘る",
      touch: "ドラッグ/タップした位置へ犬を誘導、長押しで掘る",
      keyboard: "矢印キー/WASD: 犬を移動 / Enter長押し: 掘る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "karuta-dash",
    title: "Karuta Dash",
    description:
      "読まれた文字の札をライバルより先に見つけて取るリアルタイム速取りかるた。盤面に散らばった札から正しい一枚を探し、ライバルの手が届く前にクリック/タップで奪え。取り切るたびに札は増え、ライバルは速くなる。",
    tags: ["arcade", "reflex", "word", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-27",
    controls: {
      mouse: "正しい札をクリックして取る",
      touch: "正しい札をタップして取る",
      keyboard:
        "矢印キー/WASD: 手を移動 / Enter: 手の位置の札を取る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "daruma-drop",
    title: "Daruma Drop",
    description:
      "だるま落とし風のリアルタイム木槌パズル。引いて離すパワーをウィンドウにぴったり合わせて最下段の積み木を抜こう。弱すぎても強すぎても安定度が減り、抜き切るたびに段数は増えてウィンドウは狭くなる。",
    tags: ["arcade", "puzzle", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-28",
    controls: {
      mouse: "ドラッグ/長押しで木槌を引き、離すと振り下ろす",
      touch: "ドラッグ/長押しで木槌を引き、離すと振り下ろす",
      keyboard:
        "↑・W: 長押しで引く / ↓・S: 戻す / Enter: 振り下ろす / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "flow-tap",
    title: "Flow Tap",
    description:
      "配管を回転させて水を source から sink へ届け続けるリアルタイム配管パズル。タップでパイプを90度ずつ回して経路を繋ごう。時々どこかのパイプが自動で回ってしまう「ジャム」が起き続けるので、直し続けないと決壊する。届けるたびにウェーブが進み、流れは速く・ジャムは頻繁になる。",
    tags: ["arcade", "puzzle", "routing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-29",
    controls: {
      mouse: "パイプをクリックして90度回転",
      touch: "パイプをタップして90度回転",
      keyboard:
        "矢印キー/WASD: カーソル移動 / Enter: カーソル位置のパイプを回転 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "wok-toss",
    title: "Wok Toss",
    description:
      "具材を弾ませ続けるリアルタイム中華鍋さばきアクション。ウォックを傾けて落ちてくる具材をバウンドさせ続け、縁からこぼさずにコンボを稼げ。弾ませるほど出現は速くなり、3回こぼすと終了。",
    tags: ["arcade", "physics", "cooking", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-30",
    controls: {
      mouse: "ドラッグした方向へウォックを傾ける",
      touch: "ドラッグした方向へウォックを傾ける",
      keyboard: "矢印キー/AD: ウォックを傾ける / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "sumi-trace",
    title: "Sumi Trace",
    description:
      "ガイドの折れ線を筆でなぞって墨を入れるリアルタイム書道パズル。起点から終点まで線に沿って引き切れば1画完成。外れたまま粘ると墨がかすれてミスになり、時間切れでも同様。筆を上げて放置すると乾いて線が戻ってしまう。1画ごとに線は細く速くなる。",
    tags: ["arcade", "puzzle", "precision", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-10-31",
    controls: {
      mouse: "起点付近でクリック/ドラッグしてガイドをなぞる",
      touch: "起点付近をタップ/ドラッグしてガイドをなぞる",
      keyboard: "Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "coin-tide",
    title: "Coin Tide",
    description:
      "規則的に往復するプッシャーと緩やかな流れがコインを前縁へ押し流す、リアルタイム・コインプッシャー(メダルゲーム)シミュレーター。狙った位置へコインを投入し、連鎖的に押し出して縁から落とし続けよう。時間が経つほどプッシャーの動きは速くなる。",
    tags: ["arcade", "physics", "medal", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-01",
    controls: {
      mouse: "クリックした位置へコインを投入(ドラッグで狙いを調整)",
      touch: "タップした位置へコインを投入(ドラッグで狙いを調整)",
      keyboard: "←→・A/D: 投入位置を調整 / Enter: 投入 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "gravity-snap",
    title: "Gravity Snap",
    description:
      "常に4方向のどれかへ引かれ続けるボールを操るリアルタイム重力スイッチパズル。画面の上下左右をタップ/クリックして重力の向きを切り替え、慣性を乗りこなして緑の的を追い続けよう。赤いハザードに触れるとライフが減り、生き延びるほど重力は強く操作がシビアになる。",
    tags: ["arcade", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-02",
    controls: {
      mouse: "キャンバスの上下左右の領域をクリックしてその方向へ重力を切り替える",
      touch: "キャンバスの上下左右の領域をタップしてその方向へ重力を切り替える",
      keyboard: "矢印キー/WASD: 重力方向を切替 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "glyph-flash",
    title: "Glyph Flash",
    description:
      "一瞬だけ光って消える図形を記憶し、消えた後にその軌跡をなぞって再現するリアルタイム記憶トレーシングパズル。形の近さと長さの両方で採点され、合格するたびにお題は複雑に、記憶できる時間は短くなる。",
    tags: ["arcade", "memory", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-03",
    controls: {
      mouse: "ドラッグで、覚えた形をなぞって再現する",
      touch: "ドラッグで、覚えた形をなぞって再現する",
      keyboard:
        "矢印キー/WASD: ペンカーソルを移動 / Enter: ペンを下ろす・上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "slope-sketch",
    title: "Slope Sketch",
    description:
      "自動で前進するボールの先にチョークで地面を描き続けるリアルタイム地形スケッチサバイバル。描くほど減るチョークをやりくりしながら宝石を回収し、トゲを避けて進もう。描かずに放置すると地面が途切れて滑落する。",
    tags: ["arcade", "survival", "drawing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-04",
    controls: {
      mouse: "ドラッグでボールの少し先に地面を描いて支える",
      touch: "ドラッグでボールの少し先に地面を描いて支える",
      keyboard: "↑↓・W/S: 前方に地面を描く高さを調整 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "vinyl-scratch",
    title: "Vinyl Scratch",
    description:
      "ターンテーブルを操るリアルタイム・スクラッチDJパズル。判定リングに重なったキューの矢印が指す方向(FORWARD/BACK)へ正しく擦り、観客のハイプを満タンに保ち続けろ。コンボが伸びるほどテンポは速くなる。",
    tags: ["arcade", "music", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-06",
    controls: {
      mouse: "キャンバスを左右にドラッグしてスクラッチ、またはBACK/FORWARDボタンをクリック",
      touch: "キャンバスを左右にスワイプしてスクラッチ、またはBACK/FORWARDボタンをタップ",
      keyboard: "←・A: BACK / →・D: FORWARD / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "tsunahiki",
    title: "Tsunahiki",
    description:
      "掛け声のリズムに合わせてPULL!するリアルタイム綱引き祭りパズル。判定リングに玉が重なった瞬間に引けば綱は自陣側へ進み、外すか見逃すと相手側へ戻る。引き切るたびに次のラウンドは掛け声が速くなる。",
    tags: ["arcade", "timing", "festival", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-07",
    controls: {
      mouse: "判定リングに玉が重なった瞬間にPULL!ボタンをクリック、またはキャンバスをクリック",
      touch: "判定リングに玉が重なった瞬間にPULL!ボタンをタップ、またはキャンバスをタップ",
      keyboard: "Enter: PULL! / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "hane-rally",
    title: "Hane Rally",
    description:
      "羽子板で落ちてくる羽根を打ち返し続けるリアルタイム羽根つきラリー。打ち返すほど風が強まり、羽根が風で流されても追いきれなければ地面に落ちてライフが減る。ライフが尽きる前にラリーを伸ばせ。",
    tags: ["arcade", "sports", "physics", "festival", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-08",
    controls: {
      mouse: "ドラッグで羽子板を移動し、羽根を打ち返す",
      touch: "ドラッグで羽子板を移動し、羽根を打ち返す",
      keyboard: "矢印キー/WASD: 羽子板を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "scent-trail",
    title: "Scent Trail",
    description:
      "フェロモンの道を描いて蟻の餌運びを導くリアルタイム・コロニーシミュレーション。道の上では蟻が素早く進めるが時間で消えるので描き直し続け、徘徊する捕食者から守りながら餌を巣へ届けさせよう。届けるほど餌は遠くなり、捕食者も速くなる。",
    tags: ["arcade", "simulation", "routing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-09",
    controls: {
      mouse: "ドラッグ/長押しでフェロモンの道を描く",
      touch: "ドラッグ/長押しでフェロモンの道を描く",
      keyboard:
        "矢印キー/WASD: ブラシを移動 / Enter長押し: 道を描く / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kingyo-scoop",
    title: "Kingyo Scoop",
    description:
      "夏祭りの金魚すくい。紙のポイを水に浸けて金魚に重ねたまま動かさずに待つとすくえるが、浸けている時間と動かす速さに応じて紙が傷んでいく。すくうほど紙は薄くなり、破れたらそこで終わり。何匹すくえるか挑戦しよう。",
    tags: ["arcade", "festival", "realtime", "skill"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-10",
    controls: {
      mouse: "ドラッグでポイを移動し、押したまま金魚に重ねて静止させるとすくえる",
      touch: "ドラッグでポイを移動し、押したまま金魚に重ねて静止させるとすくえる",
      keyboard:
        "矢印キー/WASD: ポイを移動 / Spaceを押し続ける: 水に浸けてすくう / P: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "umbra-turn",
    title: "Umbra Turn",
    description:
      "宙に浮く水晶を回転させ、床に落ちるお題のシルエットへ自分の影をぴったり重ねるリアルタイム3D姿勢パズル。ドラッグで姿勢を合わせて集中ゲージを満たせばロック成功。時間切れが続くとライフが減り、ラウンドが進むほど判定は厳しく時間は短くなる。",
    tags: ["arcade", "puzzle", "precision", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-11-11",
    controls: {
      mouse: "ドラッグで水晶を回転(左右=ヨー、上下=ピッチ)",
      touch: "ドラッグで水晶を回転(左右=ヨー、上下=ピッチ)",
      keyboard: "矢印キー/WASD: 回転(左右=ヨー、上下=ピッチ) / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "mirror-garden",
    title: "Mirror Garden",
    description:
      "左右(縦長では上下)に並んだ2つの日本庭園を見比べて違いを探すリアルタイム観察パズル。石・灯籠・池の鯉などに紛れ込んだ色・大きさ・位置・消失の差分をクリック/タップで見つけ出せ。見つけるたびに庭は元の姿に戻り、ラウンドが進むほど要素は増え差分は小さく、制限時間は短くなる。",
    tags: ["puzzle", "observation", "realtime", "calm"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-12",
    controls: {
      mouse: "左右(または上下)の庭を見比べて、違う部分をクリック",
      touch: "左右(または上下)の庭を見比べて、違う部分をタップ",
      keyboard:
        "矢印キー/WASD: カーソル移動 / Enter: その場所を確定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "mobile-poise",
    title: "Mobile Poise",
    description:
      "天井から吊るしたモビールのおもりを配置して棒を水平に保つリアルタイム・バランスパズル。おもりをドラッグしてフックに掛け、ゲージ中央の帯に針が収まったまま持ちこたえれば次のラウンドへ。レベルが進むほどフックとおもりは増え、許容帯は狭く、そよ風(トルクの揺れ)は強くなる。",
    tags: ["puzzle", "balance", "realtime", "calm"],
    dimension: "2d",
    engine: "dom",
    createdAt: "2026-11-13",
    controls: {
      mouse: "おもりをドラッグしてフックに掛ける/外す",
      touch: "おもりをドラッグしてフックに掛ける/外す",
      keyboard:
        "矢印キー: フックを選択 / 数字キー: トレイのおもりを選択中のフックに掛ける / Backspace: 外す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "lantern-cipher",
    title: "Lantern Cipher",
    description:
      "ロウソクが尽きる前に提灯の色の並びを解読するリアルタイム推理パズル。色を選んで並べ「点灯して試す」と、位置も色も合っている数(🔥)と色だけ合っている数が返るので、手がかりを頼りに絞り込め。解けないまま試行回数か時間が尽きるとライフが減り、解くたびに桁・色数は増えて制限時間は短くなる。",
    tags: ["puzzle", "logic", "deduction", "realtime"],
    dimension: "2d",
    engine: "dom",
    createdAt: "2026-11-14",
    controls: {
      mouse:
        "色をクリックして選択中のスロットに置く、スロットをクリックして選択を切替、「点灯して試す」で判定",
      touch:
        "色をタップして選択中のスロットに置く、スロットをタップして選択を切替、「点灯して試す」で判定",
      keyboard:
        "矢印キー/AD: スロット選択を移動 / 数字キー: 色を置く / Enter: 点灯して試す / Backspace: 1マス消去 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "skipping-stones",
    title: "Skipping Stones",
    description:
      "水面を切るように石を投げ、跳ね続けさせるリアルタイム水切り3D物理パズル。手前へ引いて離すと投げ、飛んでいる間はドラッグで左右に逸らして浮き草や岩を避けつつ、着水の瞬間にタップすると「はじき」が決まって跳ねが伸びる。8個の石を使い切ったら終了。",
    tags: ["arcade", "physics", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-11-15",
    controls: {
      mouse:
        "手前へドラッグして引き、離すと投げる。飛行中はドラッグで左右に操作、クリックで着水直前にはじく",
      touch:
        "手前へドラッグして引き、離すと投げる。飛行中はドラッグで左右に操作、タップで着水直前にはじく",
      keyboard:
        "矢印キー/WASD: 狙いのパワー・左右(ねらう中)/左右操作(飛行中) / Enter: 投げる・はじく / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "longbow-breeze",
    title: "Longbow Breeze",
    description:
      "風に揺れる旗を読んで的を狙うリアルタイム弓矢の的あてパズル。ドラッグして引っ張り離すと逆方向へ矢を放ち、風と重力で曲がる弾道を読んで的の中心を狙え。外すか届かないとライフが減り、命中を重ねるほど的は小さく遠く、風は強くなる。",
    tags: ["arcade", "precision", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-16",
    controls: {
      mouse: "ドラッグして引っ張り、離すと逆方向へ矢を発射",
      touch: "ドラッグして引っ張り、離すと逆方向へ矢を発射",
      keyboard:
        "←→・AD: 角度調整 / ↑↓・WS: パワー調整 / Enter: 発射 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "cairn-balance",
    title: "Cairn Balance",
    description:
      "歪んだ石を積み上げ続けるリアルタイム・ロックバランシング。ドラッグで位置を決め、回転ボタンで向きを調整し、黄色い重心マーカーが支持帯に収まるように離して落とそう。風で持っている石は揺れ、積むほど揺れは強く支持帯は狭くなる。重心が外れたら崩壊して終了。",
    tags: ["arcade", "balance", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-17",
    controls: {
      mouse: "ドラッグで石を移動、回転ボタン（↺↻）をクリックで向きを調整、離すと落とす",
      touch: "ドラッグで石を移動、回転ボタン（↺↻）をタップで向きを調整、指を離すと落とす",
      keyboard:
        "←→・A/D: 石を移動 / Q・E: 向きを回転 / Enter: 落とす / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "silhouette-seven",
    title: "Silhouette Seven",
    description:
      "7種類のピースを、盤面に空いた枠の形と向きへドラッグで合わせ続けるリアルタイム図形パズル。動かさずタップすると45度回転。枠の位置と向きがぴったり揃った時だけはまり、7つ全てはめ切ると次のラウンドへ。ラウンドが進むほど要求される向きは複雑になり、制限時間は短くなる。",
    tags: ["arcade", "puzzle", "spatial", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-18",
    controls: {
      mouse: "ドラッグでピースを移動、動かさずクリックで45度回転。枠に合わせて離すとはまる",
      touch: "ドラッグでピースを移動、動かさずタップで45度回転。枠に合わせて指を離すとはまる",
      keyboard:
        "1〜7: ピースを選択 / 矢印キー・WASD: 選択ピースを移動 / Q・E: 回転 / Enter: はめ込みを試す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "parfait-layer",
    title: "Parfait Layer",
    description:
      "レシピの順番通りに材料を注いで重ねるリアルタイム・パルフェ職人パズル。長押しで選んだ材料を目安の帯へ注ぎ切り、違う材料やグラスのあふれでライフを減らさずに完成させ続けろ。完成するたびに層は増え、目安の帯は狭くなる。",
    tags: ["arcade", "puzzle", "cooking", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-19",
    controls: {
      mouse: "材料ボタンをクリックで選択、キャンバスを長押しして注ぐ",
      touch: "材料ボタンをタップで選択、キャンバスを長押しして注ぐ",
      keyboard: "1〜4: 材料を選択 / Enter長押し: 注ぐ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "mochi-pound",
    title: "Mochi Pound",
    description:
      "振り子状に揺れる杵(きね)を最下点でちょうど振り下ろすリアルタイム餅つきタイミングパズル。振り下ろした直後は合いの手が餅を返すので、その間に打つと手を叩いてライフが減る。もちもち度を目標まで満たすと1臼完成、次の臼は杵が速く振れてタイミング窓も狭くなる。",
    tags: ["arcade", "timing", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-20",
    controls: {
      mouse: "クリックで杵を振り下ろす(最下点付近でPERFECT/GOOD)",
      touch: "タップで杵を振り下ろす(最下点付近でPERFECT/GOOD)",
      keyboard: "Enter: 杵を振り下ろす / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "shaft-dispatch",
    title: "Shaft Dispatch",
    description:
      "1台のエレベーターを操って呼び出しを捌き続けるリアルタイム配車シミュレーター。ボタンで階を呼び、乗客を乗せて行き先まで届けよう。待たせすぎると乗客は見送られて減点、複数階からの呼び出しが重なるほど優先順位の判断が忙しくなる。",
    tags: ["arcade", "simulation", "management", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-21",
    controls: {
      mouse: "右側のボタンをクリックしてエレベーターを各階へ呼ぶ",
      touch: "右側のボタンをタップしてエレベーターを各階へ呼ぶ",
      keyboard: "1〜6: 対応する階を呼ぶ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "stroke-rate",
    title: "Stroke Rate",
    description:
      "左右のオールを交互に漕いで加速し続けるリアルタイム・レガッタ(漕艇)サバイバル。一定のテンポで交互に漕ぐほどリズムが上がって速くなるが、同じ側を連続で漕ぐと減速する代わりに艇を素早く操舵できる。流木を避けながらできるだけ遠くまで進め。進むほどテンポの許容は狭く、流木は多くなる。",
    tags: ["arcade", "sports", "rhythm", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-22",
    controls: {
      mouse: "画面の左半分/右半分をクリック、または左右オールボタンをクリックして交互に漕ぐ",
      touch: "画面の左半分/右半分をタップ、または左右オールボタンをタップして交互に漕ぐ",
      keyboard: "←・A: 左オール / →・D: 右オール / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kirigami-snow",
    title: "Kirigami Snow",
    description:
      "8分割に折った紙を切って、開いたときに雪の結晶になるリアルタイム切り紙パズル。水色(残す)と赤(切る)のお手本に沿ってマスをカットし、制限時間内に一致率75%以上で仕上げよう。クリアするたびにマスは細かく、時間は短くなる。",
    tags: ["puzzle", "precision", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-23",
    controls: {
      mouse: "ウェッジ内のマスをクリックしてカット/復元、「仕上げる」ボタンで判定",
      touch: "ウェッジ内のマスをタップしてカット/復元、「仕上げる」ボタンで判定",
      keyboard:
        "矢印キー/WASD: 選択マスを移動 / Enter: カット/復元 / F: 仕上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "sand-ripple",
    title: "Sand Ripple",
    description:
      "枯山水の砂をレーキでかいて模様を描くリアルタイム庭園パズル。ドラッグで砂をかいて石のまわりに美しい波紋を描こう。石のすぐ外側(リングボーナス圏)を掃くと得点が2倍以上になるが、かいた砂は時間が経つと風で元の砂に戻るので、こまめに掃き直し続ける必要がある。",
    tags: ["puzzle", "zen", "realtime", "creative"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-24",
    controls: {
      mouse: "ドラッグで砂をかく(レーキを引く)",
      touch: "ドラッグで砂をかく(レーキを引く)",
      keyboard: "Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "bottle-flip",
    title: "Bottle Flip",
    description:
      "テーブルの上でボトルを投げ上げ続けるリアルタイム・ボトルフリップ物理パズル。長押しでチャージして離すと投げ上がり、強く投げるほど滞空も回転も速くなる。ちょうど整数回転で立って着地できれば成功、外すとライフが減る。成功するたびに許容角度は狭くなっていく。",
    tags: ["arcade", "timing", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-25",
    controls: {
      mouse: "ドラッグ/長押しでチャージし、離すとボトルを投げ上げる",
      touch: "ドラッグ/長押しでチャージし、離すとボトルを投げ上げる",
      keyboard:
        "↑・W: 長押しでチャージ / ↓・S: チャージを戻す / Enter: 投げ上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "noise-null",
    title: "Noise Null",
    description:
      "揺れ動く環境ノイズに自分のフェーザー(振幅・位相)を重ねて打ち消し続けるリアルタイム・ノイズキャンセリングパズル。リング(打ち消しポイント)に自分の点を合わせるほどCALMが回復しスコアが伸びるが、合わせきれないとCALMが尽きてしまう。時々来る突発ノイズは完全には打ち消せない。",
    tags: ["arcade", "puzzle", "signal", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-26",
    controls: {
      mouse: "ドラッグで自分の点(振幅・位相)をリングに重ねる",
      touch: "ドラッグで自分の点(振幅・位相)をリングに重ねる",
      keyboard: "↑↓・W/S: 振幅を調整 / ←→・A/D: 位相を調整 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "periscope-strike",
    title: "Periscope Strike",
    description:
      "ペリスコープを上げて照準を定め、未来位置を見越して魚雷を放つリアルタイム潜水艦アクション。レーンが遠いほど魚雷の到達が遅れるのでより大きなリードが必要になる。構えっぱなしだと発見度が満ちてライフを失うので、のぞいて狙って素早く沈める駆け引きが鍵。",
    tags: ["arcade", "timing", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-27",
    controls: {
      mouse: "ドラッグ/長押しでペリスコープを上げて照準を移動、離すと発射",
      touch: "ドラッグ/長押しでペリスコープを上げて照準を移動、離すと発射",
      keyboard: "Enter長押し: 構えて発射 / ←→・A/D: 照準を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "flock-call",
    title: "Flock Call",
    description:
      "鳥の個体を直接操らず「呼び声」で間接的に誘導するリアルタイム・フロッキングパズル。群れを狭まるゲートの隙間へまとめて導き、鷹が急接近したら離れて散らせ。隙間を外した個体は群れから失われ、全滅すると終了する。",
    tags: ["arcade", "simulation", "flocking", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-28",
    controls: {
      mouse: "ドラッグ/長押しで「呼び声」を動かし、群れをそこへ誘導する",
      touch: "ドラッグ/長押しで「呼び声」を動かし、群れをそこへ誘導する",
      keyboard: "矢印キー/WASD: 呼び声を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "shinai-clash",
    title: "Shinai Clash",
    description:
      "面・小手・胴の3方向で相手の一撃を受け止めるリアルタイム剣道パリィ。鮮明に光る本物の構えは狙われた方向で受け、薄く揺れるフェイントには何もせず見切るのが正解。反応を誤ると一撃を受け、フェイントに釣られても一撃を受ける。見切るほど構えは速く鋭くなる。",
    tags: ["arcade", "action", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-29",
    controls: {
      mouse: "狙われたゾーンのボタンをクリックして受ける。フェイントには触れない",
      touch: "狙われたゾーンのボタンをタップして受ける。フェイントには触れない",
      keyboard: "↑/W: 面 / ←/A: 小手 / →/D: 胴 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "pin-alley",
    title: "Pin Alley",
    description:
      "ピンの手前からドラッグで引いて離すリアルタイム・ボーリング投球パズル。レーンの流れ(オイル)を見て打ち消すフックを選び、中央のポケットを直撃させれば連鎖で全ピンが倒れてストライクになる。全10投の合計スコアを競え。",
    tags: ["arcade", "sports", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-11-30",
    controls: {
      mouse: "ボール付近を下にドラッグして引き、離すと逆方向(ピン側)へ投球",
      touch: "ボール付近を下にドラッグして引き、指を離すと逆方向(ピン側)へ投球",
      keyboard: "1: 直球 / 2: 左フック / 3: 右フック / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "hive-smoke",
    title: "Hive Smoke",
    description:
      "ハチの巣に煙をかけて警戒度を下げてから蜜を収穫するリアルタイム養蜂パズル。警戒したまま収穫を試みると刺されてライフが減り、落ち着いた巣穴だけを狙えば連続収穫でコンボボーナスが伸びる。収穫を重ねるほど警戒は早く高まっていく。",
    tags: ["arcade", "puzzle", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-01",
    controls: {
      mouse: "ドラッグ/長押しで煙(スモーカー)を巣穴に近づけ、離すとその場所を収穫",
      touch: "ドラッグ/長押しで煙(スモーカー)を巣穴に近づけ、指を離すとその場所を収穫",
      keyboard:
        "矢印キー/WASD: スモーカーを移動 / Enter: その場で収穫 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kaleido-bloom",
    title: "Kaleido Bloom",
    description:
      "リングの色をタップして合わせるリアルタイム万華鏡パズル。1つのリングの配色が6枚の花びら全てへ即座に鏡写しされるので、タップで色を巡回させて「お手本」の配色に揃えよう。揃うと開花して得点、時間切れが続くとライフが尽きる。",
    tags: ["arcade", "puzzle", "symmetry", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-02",
    controls: {
      mouse: "キャンバスの宝石をクリック、またはリングボタンをクリックして色を巡回",
      touch: "キャンバスの宝石をタップ、またはリングボタンをタップして色を巡回",
      keyboard: "1〜5: 対応するリングの色を巡回 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "culvert-keeper",
    title: "Culvert Keeper",
    description:
      "地下水路の継ぎ手を回して水を導き続けるリアルタイム配管パズル。タップ/クリックで継ぎ手を90度ずつ回転させ、取水口から排水口まで水路を繋ぎ続けよう。放っておくと土砂で継ぎ手がずれて水路が切れ、切れたままだと水圧が減っていく。繋ぎ直すほど土砂崩れは頻発し速くなる。",
    tags: ["arcade", "puzzle", "routing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-03",
    controls: {
      mouse: "クリックで継ぎ手を90度回転",
      touch: "タップで継ぎ手を90度回転",
      keyboard: "矢印キー/WASD: 選択継ぎ手を移動 / Enter: 回転 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "teeter-spire",
    title: "Teeter Spire",
    description:
      "塔からブロックを引き抜き続けるリアルタイム・バランスパズル。無傷のうちは復元力で安定しているが、抜くほど塔は弱り、やがて自力では傾きを戻せなくなる。端は塔を傾ける向きを持ち急に引くと揺れるが、中央は安全。何本引き抜けるか。",
    tags: ["arcade", "balance", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-04",
    controls: {
      mouse: "ブロックをドラッグして引き出す(端は外側へ、中央はどちらへでも)",
      touch: "ブロックをドラッグして引き出す(端は外側へ、中央はどちらへでも)",
      keyboard:
        "矢印キー/WASD: 選択ブロックを移動 / Enter長押し: 引き出す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "nova-graze",
    title: "Nova Graze",
    description:
      "ボスの弾幕をかすらせ続けるリアルタイム弾幕回避パズル。ボスの間際(当たり判定の外・かすり判定の内)に飛び込んで一斉弾を同時にグレイズするほどオーバードライブが速く満ち、満ちたら発射して弾を一掃しボスへダメージを与えよう。近づきすぎれば被弾する諸刃の立ち回りで、倒すたびにボスは強くなる。",
    tags: ["arcade", "shooter", "dodge", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-05",
    controls: {
      mouse: "ドラッグで自機を移動、OVERDRIVEボタンクリックで発射",
      touch: "ドラッグで自機を移動、OVERDRIVEボタンタップで発射",
      keyboard: "矢印キー/WASD: 移動 / Enter・F: OVERDRIVE発射 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "junction-call",
    title: "Junction Call",
    description:
      "本線から分かれる3つの切換器を操り、流れてくる列車を色で示された4つのホームへ正しく振り分けるリアルタイム鉄道信号パズル。誤誘導するとライフが減り、連続成功でコンボボーナスが伸びる。時間が経つほど列車は速く頻繁になる。",
    tags: ["arcade", "puzzle", "routing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-06",
    controls: {
      mouse: "切換器(白い点)をクリックして上下/行き先を切り替える",
      touch: "切換器(白い点)をタップして上下/行き先を切り替える",
      keyboard: "1: 本線の分岐 / 2: 上の分岐先 / 3: 下の分岐先 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "resonance-plate",
    title: "Resonance Plate",
    description:
      "砂を振るわせる2つの周波数を指で合わせ、浮かび上がる節線(クラドニ図形)を保ち続けるリアルタイム調律パズル。ドラッグした位置がそのまま周波数になり、黄色い帯の中で安定させるほど砂は綺麗に収束する。タイムアウトでライフが減り、ラウンドを重ねるほど帯は狭く周波数の範囲も広くなる。",
    tags: ["arcade", "puzzle", "physics", "sound", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-07",
    controls: {
      mouse: "ドラッグ/長押しした位置で周波数を調整、離すとニュートラルに戻る",
      touch: "ドラッグ/長押しした位置で周波数を調整、離すとニュートラルに戻る",
      keyboard: "矢印キー/WASD: 周波数を調整 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "hanabi-bloom",
    title: "Hanabi Bloom",
    description:
      "夜空に打ち上げる花火玉の高さを読んで起爆するリアルタイム・タイミングパズル。長押しでためて離すと発射され、上昇中に光る帯の中へタイミングを合わせてタップで起爆すれば大輪の花が咲く。外すか不発で花火玉が1つ減り、咲かせるほど帯は狭く落下は速くなる。",
    tags: ["arcade", "timing", "precision", "festival", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-08",
    controls: {
      mouse: "長押しで花火をため、離すと発射。上昇中にクリックで起爆",
      touch: "長押しで花火をため、離すと発射。上昇中にタップで起爆",
      keyboard: "Enter: 長押しでため離すと発射、飛行中に押すと起爆 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "outpost-siege",
    title: "Outpost Siege",
    description:
      "中央のコアを自動砲台で守り続けるリアルタイム・タワーディフェンス。4本のレーンに並ぶスロットをクリック/タップで設置・強化し、迫る敵をタレットに任せて自動で撃退させよう。時間とともに敵は増え、頑丈な個体も混ざってくる。",
    tags: ["arcade", "strategy", "defense", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-09",
    controls: {
      mouse: "砲台スロットをクリックして設置・強化",
      touch: "砲台スロットをタップして設置・強化",
      keyboard: "1〜8: 対応するスロットを設置・強化 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "kemari-rally",
    title: "Kemari Rally",
    description:
      "落ちてくる鞠(まり)を左/中央/右のパッドで蹴り上げ続けるリアルタイム蹴鞠リフレックスパズル。光ったパッドのタイミングで蹴り返せば連続成功、違うパッドを押すか蹴り忘れると1ミス。コンボが伸びるほど重力は強く、判定の窓は狭くなる。",
    tags: ["arcade", "reflex", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-10",
    controls: {
      mouse: "光ったパッドをクリックして鞠を蹴り返す",
      touch: "光ったパッドをタップして鞠を蹴り返す",
      keyboard: "A・←: 左 / S・↓: 中央 / D・→: 右を蹴る / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "rune-cast",
    title: "Rune Cast",
    description:
      "迫るスピリットの頭上に示されたルーン(line/zigzag/loop)をドラッグで描いて詠唱し、クリスタルに到達する前に祓うリアルタイム防衛パズル。描いた軌跡の形を認識して判定するため、ガイドをなぞるのではなく自分の手で正しい形を描く必要がある。届くたびにクリスタルの耐久が減り、時間が経つほどスピリットは増え速くなる。",
    tags: ["arcade", "defense", "gesture", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-12",
    controls: {
      mouse: "ドラッグで頭上のしるしと同じ形(線/ジグザグ/円)を描いて詠唱",
      touch: "ドラッグで頭上のしるしと同じ形(線/ジグザグ/円)を描いて詠唱",
      keyboard: "1: line / 2: zigzag / 3: loop を直接詠唱 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "buzzer-beater",
    title: "Buzzer Beater",
    description:
      "決めるほど遠く狭くなるゴールへ放つリアルタイム・フリースロー物理パズル。ドラッグして引っ張り離すと逆方向へシュートし、バックボードに当ててから沈める「バンクショット」とノータッチの「スウィッシュ」で得点が変わる。外すとライフが減り、連続成功でコンボボーナスが伸びる。",
    tags: ["arcade", "sports", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-11",
    controls: {
      mouse: "ドラッグして引っ張り、離すと逆方向へシュート",
      touch: "ドラッグして引っ張り、離すと逆方向へシュート",
      keyboard:
        "←→・AD: 角度調整 / ↑↓・WS: パワー調整 / Enter: シュート / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "ghost-frequency",
    title: "Ghost Frequency",
    description:
      "手の位置で音程と音量を操るリアルタイム・テルミン演奏パズル。画面を漂うゴーストに手(オーブ)を重ね続けて音を鳴らし、音程・音量をぴったり合わせよう。離れるほど純度が減り、0になると演奏終了。フレーズを完走するたびゴーストの動きは速く、許容範囲は狭くなる。",
    tags: ["arcade", "music", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-13",
    controls: {
      mouse: "ドラッグ/長押しで手(オーブ)を動かし、ゴーストに重ねて音を鳴らす",
      touch: "ドラッグ/長押しで手(オーブ)を動かし、ゴーストに重ねて音を鳴らす",
      keyboard: "矢印キー/WASD: 手を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "fukuwarai-flash",
    title: "Fukuwarai Flash",
    description:
      "一瞬だけ見える福笑いの配置を記憶し、目隠し中に手探りで再現するリアルタイム記憶パズル。眉・目・鼻・口をドラッグで覚えた位置へ配置し、決定すると正解とのズレで採点される。平均点が低いとライフが減り、ラウンドが進むほど配置のクセは複雑に、思い出す猶予は短くなる。",
    tags: ["arcade", "memory", "puzzle", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-14",
    controls: {
      mouse: "ドラッグでパーツを覚えた位置へ移動、ボタンクリックで決定/次へ",
      touch: "ドラッグでパーツを覚えた位置へ移動、タップで決定/次へ",
      keyboard:
        "1〜6: パーツ選択 / 矢印キー・WASD: 選択パーツを移動 / Enter: 決定・次へ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "marionette-strings",
    title: "Marionette Strings",
    description:
      "操り人形の糸がもつれてしまった、リアルタイム平面グラフ解きパズル。結び目をドラッグして動かし、糸の交差(赤)をすべてなくせば幕が上がる。幕を越えるたびに結び目は増え、持ち時間は短くなる。",
    tags: ["puzzle", "logic", "spatial", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-15",
    controls: {
      mouse: "結び目をドラッグして移動、交差をなくす",
      touch: "結び目をドラッグして移動、交差をなくす",
      keyboard:
        "N: 次の結び目を選択 / 矢印キー・WASD: 選択中の結び目を移動 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "takoyaki-flip",
    title: "Takoyaki Flip",
    description:
      "鉄板で同時進行するたこ焼きを順番に返し続けるリアルタイム調理パズル。焼け具合が金色の窓に入った瞬間にタップして返し、既定回数返し切れば1個完成。焦がすとライフが減り、完成を重ねるほど穴が増えて忙しくなる。",
    tags: ["arcade", "cooking", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-16",
    controls: {
      mouse: "焼け具合が窓に入った穴をクリックして返す",
      touch: "焼け具合が窓に入った穴をタップして返す",
      keyboard: "1〜9: 対応する穴を返す / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "ama-dive",
    title: "Ama Dive",
    description:
      "素潜りで真珠を集めるリアルタイム・リスク&リターン潜水パズル。深く潜るほど酸素の消費は速くなり、拾った真珠は水面に戻って水揚げするまで得点にならない。酸欠で意識を失う前に浮上できるか。",
    tags: ["arcade", "survival", "risk-reward", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-17",
    controls: {
      mouse: "ドラッグ/長押しした方向へ泳ぐ",
      touch: "ドラッグ/長押しした方向へ泳ぐ",
      keyboard: "矢印キー/WASD: 泳ぐ方向を指定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "washi-flow",
    title: "Washi Flow",
    description:
      "舟の中でパルプを注いで紙を漉くリアルタイム流し漉きパズル。グリッド全体の厚みを均一に保ち、注ぎすぎず途切れさせず目標の厚みへ寄せよう。7割以上のマスが帯に収まったら漉き上げて確定、外すとライフが減る。漉き上げるたびに次の紙は帯が狭くパルプも少なくなる。",
    tags: ["puzzle", "craft", "resource", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-18",
    controls: {
      mouse: "ドラッグ/長押しでパルプを注ぐ、ボタンクリックで漉き上げる",
      touch: "ドラッグ/長押しでパルプを注ぐ、ボタンタップで漉き上げる",
      keyboard: "Enter: 漉き上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "soap-slice",
    title: "Soap Slice",
    description:
      "石鹸をナイフで一直線に切り分けるリアルタイム・スライスパズル。ドラッグで切ってちょうど目標の枚数に分け、均等なほど高得点。薄く切りすぎると無効、時間切れになるとライフが減る。",
    tags: ["puzzle", "precision", "satisfying", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-19",
    controls: {
      mouse: "ドラッグで石鹸を横切るように切る",
      touch: "ドラッグで石鹸を横切るように切る",
      keyboard: "Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "vert-pump",
    title: "Vert Pump",
    description:
      "ハーフパイプを漕ぎ続けるリアルタイム・スケートトリックパズル。中央付近でタイミングよくポンプして勢いをつけ、リップを越えて宙に浮いたら出題された矢印の順にトリックを決めろ。振れ幅を保てず往復が鈍ると落下してライフが減る。",
    tags: ["arcade", "timing", "physics", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-21",
    controls: {
      mouse: "キャンバスのクリックまたはPUMPボタンで漕ぐ、宙に浮いたら方向ボタンでトリック入力",
      touch: "キャンバスのタップまたはPUMPボタンで漕ぐ、宙に浮いたら方向ボタンでトリック入力",
      keyboard: "Enter: ポンプ / 矢印キー・WASD: トリック入力 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "daruma-freeze",
    title: "Daruma Freeze",
    description:
      "「だるまさんがころんだ」風のリアルタイム・リフレックスパズル。だるまが背を向けている間だけ長押しで走り、振り向く前兆が見えたら手を離して静止しよう。正面を向いた瞬間に動いていると見つかって振り出しに戻る。ゴールに着くたびにラウンドが進み、信号の周期は短く厳しくなる。",
    tags: ["arcade", "reflex", "timing", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-22",
    controls: {
      mouse: "長押しで走る、離すと止まる",
      touch: "長押しで走る、離すと止まる",
      keyboard: "Enterキー長押しで走る(離すと止まる) / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "cog-fit",
    title: "Cog Fit",
    description:
      "歯数の違う歯車を軸にはめて、駆動歯車からの出力回転速度を目標帯に収めるリアルタイム時計修理パズル。歯数が少ないほど速く、多いほど遅く回るトレードオフを読んで正しい一枚を選び、タイムリミット内に狙った速度を保持バーが満ちるまで維持しよう。クリアするたびに目標はより速く、許容帯は狭くなる。",
    tags: ["arcade", "puzzle", "precision", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-23",
    controls: {
      mouse: "歯車タイルをクリックして軸にはめ込む",
      touch: "歯車タイルをタップして軸にはめ込む",
      keyboard: "数字キー1〜9: 対応する歯車を装着 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "suminagashi-drift",
    title: "Suminagashi Drift",
    description:
      "同心円状に広がる墨の輪を、刻々と回り続ける中から目標の角度へ合わせ続けるリアルタイム墨流しパズル。リングをつまんで回し、白い帯に色が重なったところでスタンプを押して仕上げよう。墨は時間とともに自然に蒸発し、外すとさらに失われる。柄を仕上げるほどリングは増え、許容範囲は狭くなる。",
    tags: ["puzzle", "precision", "craft", "realtime"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-24",
    controls: {
      mouse: "リングをドラッグして回す。右下のボタンで揃ったタイミングにスタンプ",
      touch: "リングをドラッグして回す。右下のボタンで揃ったタイミングにスタンプ",
      keyboard:
        "1〜9: リングを選択 / ←→・A・D: 選択中のリングを回す / Enter: スタンプ / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "knot-untangle",
    title: "Knot Untangle",
    description:
      "頂点をサイクルと対角線で結んだグラフを、わざと散らかした状態から始めるリアルタイム結び目ほどきパズル。ノードをドラッグして位置を入れ替え、辺の交差(赤く光る線)をすべてゼロにできればラウンドクリア。ラウンドが進むほどノードと対角線が増え、解くための見取り図がどんどん複雑になる。",
    tags: ["puzzle", "realtime", "graph"],
    dimension: "2d",
    engine: "pixi",
    createdAt: "2026-12-26",
    controls: {
      mouse: "ノードをドラッグして移動",
      touch: "ノードをドラッグして移動",
      keyboard: "Space: 一時停止 / R: ラウンドをリセット",
    },
    status: "prototype",
  },
  {
    slug: "flick-rush",
    title: "Flick Rush",
    description:
      "スマホのフリック入力(テンキー風かな入力)でお題の単語を打ち切るリアルタイム・タイピングサバイバル。行ボタンをタップであ段、上下左右へフリックでい/う/え/お段を入力し、残り時間が尽きる前に単語を打ち切ろう。打ち間違えるたびに時間が削られ、クリアするたびに単語は長く、制限時間は短くなる。",
    tags: ["arcade", "typing", "precision", "realtime"],
    dimension: "2d",
    engine: "dom",
    createdAt: "2026-12-27",
    controls: {
      mouse: "行ボタンをクリック(あ段)、またはドラッグした方向へフリック(い/う/え/お段)",
      touch: "行ボタンをタップ(あ段)、またはスワイプした方向へフリック(い/う/え/お段)",
      keyboard: "矢印キーで方向を予約し、数字キー(1〜9,0)で確定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "plank-maze",
    title: "Plank Maze",
    description:
      "木製トレイを傾けて玉を転がすリアルタイム・チルトメイズ。ドラッグ/フリックでトレイを傾け、黒い落とし穴を避けながらゴールのリングまで導こう。落ちるとライフが1つ減り、クリアするたびに次の面は壁が増えて難化する。ライフが尽きるまでに何面抜けられるか。全面クリアすると周回に入り、周回するほど制限時間も厳しくなる。",
    tags: ["arcade", "puzzle", "physics", "3d"],
    dimension: "3d",
    engine: "three",
    createdAt: "2026-12-29",
    controls: {
      mouse: "キャンバスをドラッグした方向・距離でトレイを傾ける",
      touch: "キャンバスをドラッグした方向・距離でトレイを傾ける",
      keyboard: "矢印キー/WASD: トレイを傾ける / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "seri-call",
    title: "Seri Call",
    description:
      "魚市場のせり台で仕入れて注文を仕上げるリアルタイム商い経営パズル。現れる魚に素早く値を付けて競り落とし、在庫で当日の注文を満たして売上を稼げ。見送りが3回重なるとその日は店じまい、レベルが進むほどライバルの入札は強気になる。",
    tags: ["arcade", "management", "economy", "realtime"],
    dimension: "2d",
    engine: "dom",
    createdAt: "2026-12-31",
    controls: {
      mouse: "スライダーをドラッグ/クリックで入札額を調整、ボタンクリックで入札を確定",
      touch: "スライダーをドラッグして入札額を調整、ボタンタップで入札を確定",
      keyboard: "↑↓・W/S: 入札額を増減 / Enter: 入札確定 / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
  {
    slug: "yuki-carve",
    title: "Yuki Carve",
    description:
      "氷塊から目標の彫刻だけを彫り出すリアルタイム3D彫刻パズル。ドラッグで氷塊を回転させ、緑の枠線以外をクリック/タップで彫り落とそう。枠線を誤って彫るか仕上げ時の一致度が低いと失敗、彫り進めるほど氷塊は大きく制限時間は短くなる。",
    tags: ["puzzle", "precision", "3d", "realtime"],
    dimension: "3d",
    engine: "three",
    createdAt: "2027-01-01",
    controls: {
      mouse: "ドラッグで氷塊を回転、クリックで枠線以外の氷を彫り落とす",
      touch: "ドラッグで氷塊を回転、タップで枠線以外の氷を彫り落とす",
      keyboard:
        "矢印キー/WASD: 回転(左右=ヨー、上下=ピッチ) / Enter: 仕上げる / Space: 一時停止 / R: リセット",
    },
    status: "prototype",
  },
];
