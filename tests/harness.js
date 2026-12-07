// ブラウザなしで dungeon/game.js を動かすための最小限の環境。
// DOM・Canvas・localStorage などを何もしない偽物に置き換えて、Node の vm で読み込む。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// どんなプロパティを読んでも・呼んでも壊れない何もしないオブジェクト（Canvas の描画などに使う）
function noop() {
  const f = function () { return proxy; };
  const proxy = new Proxy(f, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : proxy),
    set: () => true,
    apply: () => proxy,
  });
  return proxy;
}

function fakeElement(id) {
  const listeners = {};
  const el = {
    id, innerHTML: '', textContent: '', disabled: false, className: '', dataset: {},
    style: {}, children: [],
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch(type, ev = {}) { (listeners[type] || []).forEach(fn => fn(Object.assign({ preventDefault() {} }, ev))); },
    click() { el.dispatch('click'); },
    appendChild(c) { el.children.push(c); return c; },
    querySelector() { return fakeElement('q'); },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 600 }; },
    getContext() { return noop(); },
    width: 390, height: 600, scrollTop: 0,
  };
  // innerHTML を空にしたら子要素も消す（overlay のボタン一覧用）
  let html = '';
  Object.defineProperty(el, 'innerHTML', { get: () => html, set: v => { html = v; if (v === '') el.children = []; } });
  return el;
}

function loadGame({ seed = 1 } = {}) {
  const elements = {};
  const store = {};
  let timers = [];
  // テストを決定的にするため Math.random をシード付きにする
  let r = seed >>> 0;
  const rand = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const math = Object.create(Math); math.random = rand;
  const document = {
    getElementById: id => (elements[id] = elements[id] || fakeElement(id)),
    createElement: tag => fakeElement(tag),
    addEventListener() {},
  };
  const ctx = {
    Math: math, JSON, console, Object, Array, Set, Map, Proxy, Float32Array, Uint8Array, Promise, Date, String, Number, Boolean, RegExp, Symbol, Error,
    document,
    window: { addEventListener() {}, devicePixelRatio: 1, AudioContext: undefined },
    navigator: {},
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
      clear: () => { for (const k in store) delete store[k]; },
    },
    performance: { now: () => 0 },
    requestAnimationFrame() {},
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(__dirname, '..', 'dungeon', 'game.js'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'game.js' });
  const g = {
    // ゲーム内のグローバル（S, newGame など）を使う式を評価する
    // 戻り値のオブジェクトは JSON で複製して返す（vm の中と外でプロトタイプが違うため）
    run: src => { const v = vm.runInContext(src, ctx); return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; },
    el: id => document.getElementById(id),
    store,
    // 予約された setTimeout（演出待ち）をすべて実行する
    flushTimers() { let n = 0; while (timers.length && n++ < 100) { const t = timers; timers = []; t.forEach(fn => fn()); } },
    clearTimers() { timers = []; },
    // オーバーレイのボタンを押す（label の一部で探す）
    press(label) {
      const btn = g.el('ovButtons').children.find(b => b.textContent.includes(label));
      if (!btn) throw new Error(`button not found: ${label} / ${g.el('ovButtons').children.map(b => b.textContent).join(', ')}`);
      btn.click();
    },
    overlayTitle: () => g.el('ovTitle').textContent,
    overlayShown: () => g.el('overlay').classList.contains('show'),
  };
  return g;
}

module.exports = { loadGame };
