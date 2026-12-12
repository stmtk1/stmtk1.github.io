// ブラウザなしで dungeon/game.js を動かすための最小限の環境。
// DOM・Canvas・localStorage などを何もしない偽物に置き換えて、Node の vm で読み込む。
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const gamePath = path.join(root, "dungeon", "game.js");
const gameCode = fs.readFileSync(gamePath, "utf8");

type Listener = (ev: { preventDefault(): void }) => void;

export type FakeElement = {
  id: string;
  innerHTML: string;
  textContent: string;
  disabled: boolean;
  className: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  children: FakeElement[];
  classList: { add(c: string): void; remove(c: string): void; contains(c: string): boolean };
  addEventListener(type: string, fn: Listener): void;
  dispatch(type: string, ev?: object): void;
  click(): void;
  appendChild(c: FakeElement): FakeElement;
  [key: string]: unknown;
};

// どんなプロパティを読んでも・呼んでも壊れない何もしないオブジェクト（Canvas の描画などに使う）
function noop(): unknown {
  const f = function () {
    return proxy;
  };
  const proxy: unknown = new Proxy(f, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "length" ? 0 : proxy),
    set: () => true,
    apply: () => proxy,
  });
  return proxy;
}

function fakeElement(id: string): FakeElement {
  const listeners: Record<string, Listener[]> = {};
  const classes = new Set<string>();
  let html = "";
  const el: FakeElement = {
    id,
    innerHTML: "",
    textContent: "",
    disabled: false,
    className: "",
    dataset: {},
    style: {},
    children: [],
    classList: {
      add: (c) => void classes.add(c),
      remove: (c) => void classes.delete(c),
      contains: (c) => classes.has(c),
    },
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    dispatch(type, ev = {}) {
      (listeners[type] ?? []).forEach((fn) => fn(Object.assign({ preventDefault() {} }, ev)));
    },
    click() {
      el.dispatch("click");
    },
    appendChild(c) {
      el.children.push(c);
      return c;
    },
    querySelector: () => fakeElement("q"),
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 600 }),
    getContext: () => noop(),
    width: 390,
    height: 600,
    scrollTop: 0,
  };
  // innerHTML を空にしたら子要素も消す（overlay のボタン一覧用）
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (v: string) => {
      html = v;
      if (v === "") el.children = [];
    },
  });
  return el;
}

export type Game = {
  /** ゲーム内のグローバル（S, newGame など）を使う式を評価する。オブジェクトは JSON で複製して返す */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run(src: string): any;
  el(id: string): FakeElement;
  store: Record<string, string>;
  /** 予約された setTimeout（演出待ち）をすべて実行する */
  flushTimers(): void;
  clearTimers(): void;
  /** setInterval で登録された処理を 1 回ずつ実行する（長押しの連続移動など） */
  tickIntervals(): void;
  /** window のイベント（load など）を発生させる */
  windowEvent(type: string): void;
  /** document のイベント（gesturestart など）を発生させ、preventDefault されたかを返す */
  documentEvent(type: string): boolean;
  /** navigator.vibrate に渡されたパターン */
  vibrations: unknown[];
  /** navigator.serviceWorker.register に渡された URL */
  swRegistered: string[];
  /** キーボードのキーを押す（window の keydown を発生させる） */
  key(key: string): void;
  /** オーバーレイのボタンを押す（label の一部で探す） */
  press(label: string): void;
  /** オーバーレイのボタンを探す（label の一部で。exact: true なら完全一致） */
  button(label: string, exact?: boolean): FakeElement;
  overlayTitle(): string;
  overlayShown(): boolean;
};

export function loadGame({ seed = 1, storage = {} }: { seed?: number; storage?: Record<string, string> } = {}): Game {
  let intervals: Array<() => void> = [];
  const vibrations: unknown[] = [];
  const swRegistered: string[] = [];
  const elements: Record<string, FakeElement> = {};
  // storage: 読み込む前から localStorage に入っている値（前回までの記録・壊れたデータなど）
  const store: Record<string, string> = { ...storage };
  let timers: Array<() => void> = [];
  // テストを決定的にするため Math.random をシード付きにする
  let r = seed >>> 0;
  const rand = () => {
    r = (r + 0x6d2b79f5) >>> 0;
    let t = r;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const math = Object.create(Math);
  math.random = rand;
  const documentListeners: Record<string, Listener[]> = {};
  const document = {
    getElementById: (id: string) => (elements[id] ??= fakeElement(id)),
    createElement: (tag: string) => fakeElement(tag),
    addEventListener(type: string, fn: Listener) {
      (documentListeners[type] ??= []).push(fn);
    },
  };
  const windowListeners: Record<string, Listener[]> = {};
  const ctx: Record<string, unknown> = {
    Math: math, JSON, console, Object, Array, Set, Map, Proxy, Float32Array, Uint8Array, Promise, Date,
    String, Number, Boolean, RegExp, Symbol, Error,
    document,
    window: {
      addEventListener(type: string, fn: Listener) {
        (windowListeners[type] ??= []).push(fn);
      },
      devicePixelRatio: 1,
      // 効果音は何もしない偽の AudioContext で鳴らす（呼び出しが壊れないことを確かめる）
      AudioContext: function () {
        return noop();
      },
    },
    navigator: {
      vibrate: (p: unknown) => {
        vibrations.push(p);
        return true;
      },
      serviceWorker: {
        register: (url: string) => {
          swRegistered.push(url);
          // 登録に失敗しても、ゲームが例外を出さずに続くことを確かめるため失敗させる
          return Promise.reject(new Error("テスト環境では登録しない"));
        },
      },
    },
    localStorage: {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: unknown) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => {
        delete store[k];
      },
      clear: () => {
        for (const k in store) delete store[k];
      },
    },
    performance: { now: () => 0 },
    requestAnimationFrame() {},
    setTimeout(fn: () => void) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    setInterval(fn: () => void) {
      intervals.push(fn);
      return intervals.length;
    },
    clearInterval() {
      intervals = [];
    },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(gameCode, ctx, { filename: gamePath });

  const g: Game = {
    // vm の中と外でプロトタイプが違うため、オブジェクトは JSON で複製して返す
    run: (src) => {
      const v = vm.runInContext(src, ctx);
      return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;
    },
    el: (id) => document.getElementById(id),
    store,
    flushTimers() {
      let n = 0;
      while (timers.length && n++ < 100) {
        const t = timers;
        timers = [];
        t.forEach((fn) => fn());
      }
    },
    clearTimers() {
      timers = [];
    },
    button(label, exact = false) {
      const buttons = g.el("ovButtons").children;
      const btn = buttons.find((b) => (exact ? b.textContent === label : String(b.textContent).includes(label)));
      if (!btn) throw new Error(`button not found: ${label} / ${buttons.map((b) => b.textContent).join(", ")}`);
      return btn;
    },
    tickIntervals() {
      intervals.slice().forEach((fn) => fn());
    },
    windowEvent(type) {
      (windowListeners[type] ?? []).forEach((fn) => fn({ preventDefault() {} }));
    },
    documentEvent(type) {
      let prevented = false;
      (documentListeners[type] ?? []).forEach((fn) => fn({ preventDefault: () => void (prevented = true) }));
      return prevented;
    },
    vibrations,
    swRegistered,
    key(key) {
      (windowListeners.keydown ?? []).forEach((fn) => fn(Object.assign({ key, preventDefault() {} })));
    },
    press(label) {
      g.button(label).click();
    },
    overlayTitle: () => String(g.el("ovTitle").textContent),
    overlayShown: () => g.el("overlay").classList.contains("show"),
  };
  return g;
}

type StartOptions = { seed?: number; cls?: string; mode?: string; clear?: boolean; skills?: string[] };

/** 新しいゲームを始めた状態を作る（clear: false でなければ敵・罠・アイテムを消す。
 *  技は最初は何も覚えていないので、技のテストは skills で覚えた状態にする（learnSkill を通さず足すだけ）） */
export function start(opts: StartOptions = {}): Game {
  const g = loadGame({ seed: opts.seed ?? 1 });
  g.run(`hideOverlay(); newGame(${JSON.stringify(opts.cls ?? "warrior")}, ${JSON.stringify(opts.mode ?? "normal")});`);
  if (opts.clear !== false) g.run("S.enemies = []; S.traps = []; S.items = [];");
  if (opts.skills) g.run(`S.p.skills.push(...${JSON.stringify(opts.skills)}); updateHud();`);
  return g;
}

/** プレイヤーの (dx,dy) 先を床にして、その座標を返す */
export function floorAt(g: Game, dx: number, dy: number): [number, number] {
  return g.run(`(() => { const x = S.p.x + ${dx}, y = S.p.y + ${dy}; S.map[idx(x, y)] = FLOOR; return [x, y]; })()`);
}

/** ゲーム内の乱数 rnd() を固定値にする（確率で決まる処理を確実に起こす・起こさないため） */
export function fixRnd(g: Game, value: number): void {
  g.run(`rnd = () => ${value}`);
}

/** プレイヤーから (dx,dy) の位置を床にして、起きている敵を置く。props で hp などを上書きできる */
export function putEnemy(g: Game, kind: string, dx: number, dy: number, props: Record<string, unknown> = {}): void {
  const [x, y] = floorAt(g, dx, dy);
  g.run(`S.enemies.push(Object.assign(makeMonster(${JSON.stringify(kind)}, ${x}, ${y}, S.depth), { awake: true }, ${JSON.stringify(props)}))`);
}

/** rnd() が values を順番に返すようにする（最後まで行ったら先頭に戻る） */
export function seqRnd(g: Game, values: number[]): void {
  g.run(`(() => { const v = ${JSON.stringify(values)}; let i = 0; rnd = () => v[i++ % v.length]; })()`);
}
