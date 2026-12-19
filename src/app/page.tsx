"use client";
import { useState, useEffect, useRef } from "react";
import {
  Play,
  Settings,
  Users,
  ChevronsRight,
  VolumeX,
  Volume2,
  Maximize,
  Minimize,
  RotateCcw,
  X,
  Pause,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Car,
  Footprints,
  CornerDownLeft,
  FolderOpen,
} from "lucide-react";
import { cityAudio } from "@/audio";
import { initial, status, type Progress } from "./drive";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/orbitron/800.css";
const labels = ["ニューゲーム", "コンティニュー", "設定", "クレジット"];
const icons = [Play, FolderOpen, Settings, Users];
const missions = [
  "西区侵入",
  "シティセンター",
  "湾岸突破",
  "東部工業区",
  "最終防衛線",
];
// Offline-first save: progress is always kept in localStorage, and mirrored
// to the server when a database is configured. This lets the game run (and
// save) on static/free hosting with no DATABASE_URL at all.
const LOCAL_SAVE_KEY = "neo-save-v1";
function isProgress(d: unknown): d is Progress {
  if (!d || typeof d !== "object") return false;
  const p = d as Record<string, unknown>;
  return (
    [p.x, p.z, p.yaw, p.stage].every(Number.isFinite) &&
    Number.isInteger(p.stage) &&
    (p.stage as number) >= 0 &&
    (p.stage as number) <= 5 &&
    typeof p.car === "boolean"
  );
}
function loadLocalSave(): Progress | null {
  try {
    const raw = localStorage.getItem(LOCAL_SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isProgress(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function storeLocalSave(p: Progress): boolean {
  try {
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
function Panel({
  title,
  children,
  back,
}: {
  title: string;
  children: React.ReactNode;
  back?: () => void;
}) {
  return (
    <div className="veil">
      <section role="dialog" aria-label={title}>
        <h2>
          {title}
          {back && (
            <button aria-label="閉じる" onClick={back}>
              <X />
            </button>
          )}
        </h2>
        {children}
      </section>
    </div>
  );
}
export default function Home() {
  const [panel, setPanel] = useState(""),
    [selected, select] = useState(0),
    [sound, audio] = useState(false),
    [full, expand] = useState(false),
    [saved, store] = useState<Progress | null>(null),
    [game, start] = useState<Progress | null>(null),
    [h, show] = useState(status),
    [tips, hints] = useState(true),
    [fx, particles] = useState(true),
    [failed, error] = useState(false),
    [saving, busy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    keys = useRef(new Set<string>()),
    pause = useRef(false),
    progress = useRef(initial);
  useEffect(() => {
    if (sound) return cityAudio();
  }, [sound]);
  useEffect(() => {
    const local = loadLocalSave();
    if (local) store(local);
    fetch("/api/save")
      .then(async (r) => {
        if (!r.ok) return; // local-only mode (no database configured)
        const d: unknown = await r.json();
        if (isProgress(d)) {
          store(d);
          storeLocalSave(d);
        }
      })
      .catch(() => {
        if (!local) error(true);
      });
    const sync = () => expand(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  async function persist() {
    const p = { ...progress.current };
    store(p);
    const localOk = storeLocalSave(p);
    busy(true);
    try {
      const r = await fetch("/api/save", {
        method: "POST",
        body: JSON.stringify(p),
        keepalive: true,
      });
      // 503 means local-only mode; that is a successful save, not an error.
      error(!localOk && !r.ok);
    } catch {
      error(!localOk);
    } finally {
      busy(false);
    }
  }
  function launch(p: Progress) {
    setPanel("");
    show(status);
    start({
      ...p,
      stage: p.stage === 5 ? 0 : p.stage,
      x: p.stage === 5 ? initial.x : p.x,
    });
  }
  function activate(i: number) {
    if (i === 0) {
      if (saved) setPanel("reset");
      else launch(initial);
    } else if (i === 1) {
      if (saved) launch(saved);
    } else setPanel(labels[i]);
  }
  function close() {
    setPanel(game ? "pause" : "");
  }
  function title() {
    setPanel("");
    start(null);
    select(saved ? 1 : 0);
  }
  useEffect(() => {
    pause.current = !!panel;
    keys.current.clear();
  }, [panel]);
  useEffect(() => {
    if (!game) return;
    const controller = new AbortController();
    progress.current = { ...game };
    keys.current.clear();
    import("./drive")
      .then(({ play }) =>
        play(
          canvas.current!,
          controller.signal,
          progress.current,
          keys.current,
          () => pause.current,
          show,
          persist,
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setPanel("error");
      });
    return () => controller.abort();
  }, [game]);
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "Escape" && !e.repeat) {
        if (panel === "error") title();
        else if (panel === "pause") setPanel("");
        else if (panel) close();
        else if (game && h.ready && h.hp && h.stage < 5) setPanel("pause");
        return;
      }
      if (panel) return;
      if (game) {
        if (e.code === "Space" || e.code.startsWith("Arrow"))
          e.preventDefault();
        if (!e.repeat) keys.current.add(e.code);
        return;
      }
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if (!e.repeat) activate(selected);
      }
      if (["ArrowDown", "ArrowUp", "KeyW", "KeyS"].includes(e.code)) {
        e.preventDefault();
        (document.activeElement as HTMLElement)?.blur();
        const d = e.code === "ArrowUp" || e.code === "KeyW" ? -1 : 1;
        let next = (selected + d + 4) % 4;
        if (!saved && next === 1) next += d;
        select(next);
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => {
      keys.current.clear();
      if (game && h.ready && h.hp && h.stage < 5 && !panel) setPanel("pause");
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [panel, selected, saved, game, h.ready, h.hp, h.stage]);
  function pad(code: string, icon: React.ReactNode, name: string) {
    return (
      <button
        aria-label={name}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          keys.current.add(code);
        }}
        onLostPointerCapture={() => {
          if (code !== "KeyE") keys.current.delete(code);
        }}
      >
        {icon}
      </button>
    );
  }
  const toggle = (label: string, on: boolean, change: () => void) => (
    <button className="row" onClick={change}>
      {label}
      <b>{on ? "ON" : "OFF"}</b>
    </button>
  );
  return (
    <main>
      {!game ? (
        <>
          <div className="art" />
          {fx && (
            <div className="dust">
              {Array.from({ length: 42 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: ((i * 47) % 99) + "%",
                    bottom: ((i * 23) % 69) + "%",
                    animationDelay: `-${i * 2.7}s`,
                    animationDuration: `${6 + (i % 7)}s`,
                  }}
                />
              ))}
            </div>
          )}
          <header>
            <div className="system">
              <svg
                width="48"
                height="32"
                viewBox="0 0 54 34"
                fill="currentColor"
                aria-hidden
              >
                <path d="M0 31L14 3H24L10 31ZM14 31L26 7L32 18L39 3H50L36 31H28L24 24L20 31Z" />
              </svg>
              <em />
              <span />
              SYSTEM ONLINE
            </div>
            <div className="tools">
              <button
                aria-label={sound ? "ミュート" : "音声をオン"}
                onClick={() => audio(!sound)}
              >
                {sound ? <Volume2 /> : <VolumeX />}
              </button>
              <button
                aria-label="全画面切替"
                onClick={async () => {
                  try {
                    if (full) await document.exitFullscreen();
                    else await document.documentElement.requestFullscreen();
                  } catch {
                    setPanel("fullscreen");
                  }
                }}
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            </div>
          </header>
          <div className="menu">
            <h1 aria-label="NEO TOKYO">
              <span>ネオトーキョー</span>
            </h1>
            <nav>
              {labels.map((label, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={label}
                    className={selected === i ? "active" : ""}
                    disabled={i === 1 && !saved}
                    onFocus={() => select(i)}
                    onPointerEnter={() => {
                      if (i !== 1 || saved) select(i);
                    }}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      activate(i);
                    }}
                  >
                    <Icon
                      strokeWidth={2}
                      fill={i === 0 ? "currentColor" : "none"}
                    />
                    {label}
                    {selected === i && <ChevronsRight className="go" />}
                  </button>
                );
              })}
            </nav>
          </div>
          <footer>
            <div className="help">
              <kbd>
                <ChevronUp />
              </kbd>
              <kbd>
                <ChevronDown />
              </kbd>
              選択{" "}
              <kbd>
                Enter <CornerDownLeft />
              </kbd>
              決定
            </div>
            <div className="version">
              VER. 1.0.0 <i />
            </div>
          </footer>
        </>
      ) : (
        <div className="game">
          <canvas ref={canvas} />
          {!h.ready ? (
            <div className="loading">NEO TOKYO　//　LOADING...</div>
          ) : (
            <>
              <div className="objective">
                <small>MISSION　0{Math.min(5, h.stage + 1)} / 05</small>
                <h3>{missions[h.stage] ?? "任務完了"}</h3>
                {h.enemy
                  ? h.range > 155
                    ? "ドローンに接近せよ"
                    : Math.abs(h.side - progress.current.z) < 4.6
                      ? "照準ロック ・ 射撃せよ"
                      : h.side > progress.current.z
                        ? "右に移動して照準を合わせろ →"
                        : "← 左に移動して照準を合わせろ"
                  : "ゲートを通過せよ"}
                　{Math.ceil(h.range)} m
                <div className="bar">
                  <div style={{ width: h.hp + "%" }} />
                </div>
                HP {h.hp}　 / 　敵 HP {h.enemy}
              </div>
              <button
                className="pause"
                aria-label="ポーズ"
                onClick={() => setPanel("pause")}
              >
                <Pause />
              </button>
              <div
                className="aim"
                style={{
                  color:
                    h.enemy &&
                    h.range <= 155 &&
                    Math.abs(h.side - progress.current.z) < 4.6
                      ? "#ff5123"
                      : "white",
                }}
              >
                <Crosshair size={35} />
              </div>
              {h.shoot && <div className="shot" />}
              {h.hit && <div className="hurt" />}
              <div className="speed">
                {h.speed} <small>KM/H</small>
              </div>
              {tips && (
                <div className="instructions">
                  W S 前進・後退　 A D 左右移動　 SHIFT 加速　 E{" "}
                  {h.car ? "降車" : "乗車"}　 SPACE 連射　 ESC ポーズ
                </div>
              )}
              <div className="pad">
                <div>
                  {pad("KeyA", <ChevronLeft />, "左")}
                  {pad("KeyW", <ChevronUp />, "前進")}
                  {pad("KeyD", <ChevronRight />, "右")}
                  {pad("KeyS", <ChevronDown />, "後退")}
                </div>
                <aside>
                  {pad("KeyE", h.car ? <Footprints /> : <Car />, "乗降")}
                  {pad("Space", <Crosshair />, "射撃")}
                </aside>
              </div>
            </>
          )}
          {h.ready && (!h.hp || h.stage === 5) && (
            <Panel title={h.hp ? "ミッション完了" : "任務失敗"}>
              <p>
                {h.hp
                  ? "全区間を突破。ネオトーキョーの通信網が復旧した。"
                  : "機体が破壊された。敵を射程内に捉え、左右に移動しながら連射しよう。"}
              </p>
              <button
                className="row"
                onClick={() =>
                  launch(
                    h.hp ? initial : saved?.stage === h.stage ? saved : game,
                  )
                }
              >
                <RotateCcw /> {h.hp ? "もう一度プレイ" : "リトライ"}
              </button>
              <button className="row" onClick={title}>
                タイトルへ
              </button>
            </Panel>
          )}
        </div>
      )}
      {panel === "pause" && (
        <Panel title="ポーズ" back={() => setPanel("")}>
          <button className="row" onClick={() => setPanel("")}>
            再開
          </button>
          <button className="row" onClick={() => setPanel("設定")}>
            設定
          </button>
          <button
            className="row"
            disabled={saving}
            onClick={async () => {
              await persist();
              title();
            }}
          >
            セーブしてタイトルへ
          </button>
          {h.flat && <p>簡易描画モード</p>}
        </Panel>
      )}
      {panel === "設定" && (
        <Panel title="設定" back={close}>
          {toggle("環境音", sound, () => audio(!sound))}
          {toggle("操作ガイド", tips, () => hints(!tips))}
          {toggle("タイトルの火の粉", fx, () => particles(!fx))}
          <p>
            W / S：前進・後退　 A / D：左右移動
            <br />
            Shift：加速　 E：乗車・降車　 Esc：ポーズ
            <br />
            Space：射撃（長押しで連射）
            <br />
            155 m
            以内で敵と横位置を合わせて迎撃。各ゲート通過時に自動セーブされます。
          </p>
        </Panel>
      )}
      {panel === "クレジット" && (
        <Panel title="クレジット" back={close}>
          <h3>NEO TOKYO</h3>
          <p>
            都市マップ・レンダリング・環境音
            <br />© 2026 Yuichiro Okano
          </p>
          <p>
            <a
              href="https://github.com/shunichi19990314-oss/cyberpunk-3d-map-creation"
              target="_blank"
              rel="noreferrer"
            >
              cyberpunk-3d-map-creation ↗
            </a>
            <br />
            <a target="_blank" href="/licenses/neo.txt">
              MIT License ↗
            </a>
          </p>
          <p>Three.js　/　Lucide　/　IBM Plex Mono</p>
        </Panel>
      )}
      {panel === "reset" && (
        <Panel title="ニューゲーム" back={close}>
          <p>
            新しいゲームを始めますか？
            次のセーブで現在の進行状況が上書きされます。
          </p>
          <button className="row" onClick={() => launch(initial)}>
            ゲーム開始
            <ChevronsRight />
          </button>
          <button className="row" onClick={close}>
            キャンセル
          </button>
        </Panel>
      )}
      {panel === "error" && (
        <Panel title="描画エラー" back={title}>
          <p>都市を読み込めませんでした。ページを再読み込みしてください。</p>
        </Panel>
      )}
      {panel === "fullscreen" && (
        <Panel title="全画面表示" back={close}>
          <p>このブラウザでは全画面表示を利用できません。</p>
        </Panel>
      )}
      {failed && (
        <div className="notice">
          サーバーに接続できません。セーブはこのページ内のみ有効です。
        </div>
      )}
    </main>
  );
}
