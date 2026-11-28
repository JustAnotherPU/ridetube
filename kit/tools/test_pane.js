'use strict';
// RideTube's side pane (app 0.7.0, apps/jap_ridetube/pane.js) and its model (yt.js comments / summary / gemini):
// against the kit's recorder (no SDK, no car): what is asked and when, late and foreign answers dropped, the pane's
// tabs, the list's scroll (the knob and a finger), the key moments seeking, no Gemini key shown as how to get one,
// and every state drawn in every language without a throw.   node kit/tools/test_pane.js
const assert = require('assert');
const path = require('path');
const { Model, clock } = require('../../apps/jap_ridetube/yt');
const { Recorder } = require('../runtime/record');
const QR = require('../runtime/qr');
const i18n = require('../runtime/i18n');

const results = [];
function t(name, fn) { try { fn(); results.push('ok    ' + name); } catch (e) { results.push('FAIL  ' + name + '\n' + (e.stack || e)); } }

const ID = 'aqz-KE-bpKQ';
function model(caps) {
    const sent = [];
    const m = new Model((o) => { sent.push(o); return true; }, { app: '0.7.0' });
    m.setConnected(true);
    m.onMsg({ ev: 'hello', service: '0.6.0', caps: caps || ['comments', 'summary', 'remote'] });
    m.onMsg({ ev: 'state', state: 'playing', id: ID, title: 'Big Buck Bunny', pct: 100 });
    m.sent = sent;
    return m;
}
const cmds = (m, cmd) => m.sent.filter((x) => x.cmd === cmd);
const C = { bg: '#0f0f0f', card: '#212121', ph: '#272727', text: '#f1f1f1', dim: '#aaaaaa', red: '#ff3f8e', cyan: '#3ad6ff', amber: '#ffd36b' };
const LIT = { literal: true }, LITB = { literal: true, font: 'bold' };
const fit = (cv, s, size, w, opts) => {
    s = String(s || '');
    if (cv.textWidth(s, size, opts) <= w) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const k = (lo + hi + 1) >> 1; if (cv.textWidth(s.slice(0, k) + '…', size, opts) <= w) lo = k; else hi = k - 1; }
    return s.slice(0, lo) + '…';
};
const whole = (key, values) => {
    const s = Object.prototype.hasOwnProperty.call(i18n.dict, key) ? i18n.t(key) : key;
    return values ? s.replace(/\{(\w+)\}/g, (_, n) => String(values[n])) : s;
};
function setup(m, o) {
    const st = { focus: null, seeks: [], dirty: 0, remote: 0, flashes: [] };
    const pane = require('../../apps/jap_ridetube/pane')(Object.assign({ model: m, whole, translate: i18n.t, QR, fit, clock, C, LIT, LITB,
        focus: () => st.focus, seek: (ms) => st.seeks.push(ms), dirty: () => { st.dirty++; }, openRemote: () => { st.remote++; },
        flash: (x) => st.flashes.push(x) }, o || {}));
    // a frame as drawFull draws it: the overlay at scale 1.2, the pane on the right of a 1600 x 600 overlay
    st.frame = () => {
        const cv = new Recorder(1600, 520);
        cv.place = { scale: 1.2, ox: 0, oy: 0, w: 1920, h: 720, full: true };
        const tg = (x, y, w, h, run, key, r, turn) => cv.target(x, y, w, h, run, key, r, turn);
        const SW = 1600 - pane.width(1600);
        pane.draw(cv, SW, 1600 - SW, 600, tg, (fn) => fn);
        st.cv = cv;
        return cv.targets;
    };
    st.keys = () => st.frame().map((x) => x.key);
    st.press = (key) => { const x = st.frame().find((y) => y.key === key); assert.ok(x, 'no ' + key + ' in ' + st.keys().join(' ')); x.run(); };
    return { pane, st };
}
const comments = (n, from) => Array.from({ length: n }, (_, i) => ({ author: '@u' + (i + (from || 0)), text: 'Comment ' + (i + (from || 0)) + ' ' + 'word '.repeat(i % 7 * 9), likes: i ? '' : '1.2K',
    when: '2 days ago', replies: i === 1 ? '4' : '', pinned: i === 0, creator: i === 2 }));

t('model: hello with cap summary asks gemini; comments asked once per video, more only when there is more; foreign and late answers dropped', () => {
    const m = model();
    assert.deepStrictEqual(cmds(m, 'gemini'), [{ cmd: 'gemini' }]);
    assert.strictEqual(m.loadComments(ID), true);
    assert.strictEqual(m.loadComments(ID), false, 'on its way');
    m.onMsg({ ev: 'comments', id: 'XXXXXXXXXX1', items: comments(3) });
    assert.strictEqual(m.comments.items.length, 0, 'another video');
    m.onMsg({ ev: 'comments', id: ID, items: comments(20).concat([null, 7]), count: '1,234 Comments', more: true });
    assert.deepStrictEqual([m.comments.items.length, m.comments.count, m.comments.more, m.comments.loading], [20, '1,234 Comments', true, false]);
    assert.strictEqual(m.loadComments(ID), false, 'had');
    assert.strictEqual(m.loadComments(ID, true), true);
    assert.strictEqual(m.comments.items.length, 20, 'the shown ones stay while more come');
    m.onMsg({ ev: 'comments', id: ID, items: comments(40), more: false });
    assert.strictEqual(m.loadComments(ID, true), false, 'no more');
    assert.deepStrictEqual(cmds(m, 'comments'), [{ cmd: 'comments', id: ID }, { cmd: 'comments', id: ID, more: true }]);
    m.onMsg({ ev: 'comments', id: ID, error: 'comments offline' });
    assert.strictEqual(m.comments.items.length, 40, 'an error keeps what shows');
    const old = model(['remote']);
    assert.strictEqual(old.loadComments(ID), false, 'an older service: nothing asked');
    assert.deepStrictEqual(cmds(old, 'gemini'), []);
});

t('model: the summary asked once, again after an error; a key saved on the phone asks again the one that wanted it', () => {
    const m = model();
    m.onMsg({ ev: 'gemini', key: false });
    assert.strictEqual(m.summarize(ID), true);
    m.onMsg({ ev: 'summary', id: ID, error: 'no key' });
    assert.strictEqual(m.gemini.key, false);
    m.onMsg({ ev: 'gemini', key: true, saved: true });
    assert.deepStrictEqual(cmds(m, 'summary').length, 2, 'asked again by itself');
    m.onMsg({ ev: 'summary', id: ID, text: 'A rabbit gets even.', points: [[12000, 'Morning'], ['x', 'bad'], [-1, 'bad'], [485000, 'The end']], model: 'gemini-flash-latest' });
    assert.deepStrictEqual([m.summary.text, m.summary.points], ['A rabbit gets even.', [[12000, 'Morning'], [485000, 'The end']]]);
    assert.strictEqual(m.summarize(ID), false, 'had');
    m.forgetGemini();
    assert.deepStrictEqual(cmds(m, 'gemini').slice(-1)[0], { cmd: 'gemini', forget: true });
    assert.strictEqual(m.summary, null);
});

t('pane: Comments asks the comments; the list scrolls with the knob, a finger drags it; More comments, Close', () => {
    const m = model();
    m.onMsg({ ev: 'gemini', key: true });
    const { pane, st } = setup(m);
    assert.strictEqual(pane.shown(), false);
    pane.open('comments');
    assert.ok(pane.shown());
    assert.deepStrictEqual(cmds(m, 'comments'), [{ cmd: 'comments', id: ID }]);
    assert.deepStrictEqual(st.keys().sort(), ['pane:close', 'pane:comments', 'pane:list', 'pane:summary'], 'loading: the list and the tabs');
    m.onMsg({ ev: 'comments', id: ID, items: comments(30), count: '1,234 Comments', more: true });
    let tg = st.frame();
    assert.ok(tg.every((x) => x.key !== 'pane:more'), 'More is below the fold');
    const list = tg.find((x) => x.key === 'pane:list');
    for (let i = 0; i < 400; i++) list.turn(1);
    assert.ok(st.keys().indexOf('pane:more') >= 0, 'turned to the end: More comments');
    st.press('pane:more');
    assert.deepStrictEqual(cmds(m, 'comments').slice(-1)[0], { cmd: 'comments', id: ID, more: true });
    for (let i = 0; i < 400; i++) list.turn(-1);
    // a finger: down on the list, dragged up 300 screen px: it scrolls, and the gesture is the pane's
    assert.strictEqual(pane.touch(1, 1500 * 1.2, 400 * 1.2), false, 'down: the kit may still press');
    assert.strictEqual(pane.touch(2, 1500 * 1.2, 395 * 1.2), false, 'under 14 px: not yet a drag');
    assert.strictEqual(pane.touch(2, 1500 * 1.2, 100 * 1.2), true);
    assert.strictEqual(pane.touch(3, 1500 * 1.2, 100 * 1.2), true, 'let go after a drag: no press');
    assert.strictEqual(pane.touch(1, 200, 200), false, 'beside the pane: not its');
    m.comments = null;
    pane.open('comments');
    m.onMsg({ ev: 'comments', id: ID, error: 'comments offline' });
    for (let i = 0; i < 5; i++) st.frame();
    assert.strictEqual(cmds(m, 'comments').length, 3, 'an error: never asked again by itself');
    st.press('pane:retry');
    assert.strictEqual(cmds(m, 'comments').length, 4, 'Try again');
    st.press('pane:close');
    assert.strictEqual(pane.shown(), false);
});

t('pane: Summary with no key shows how to get one (Open the Phone remote); with one, the moments seek; Remove the key needs two presses', () => {
    const m = model();
    m.onMsg({ ev: 'gemini', key: false });
    const { pane, st } = setup(m);
    pane.open('summary');
    assert.deepStrictEqual(cmds(m, 'summary'), [], 'no key: nothing asked');
    st.press('pane:remote');
    assert.strictEqual(st.remote, 1);
    m.onMsg({ ev: 'gemini', key: true, saved: true });
    st.frame();
    assert.deepStrictEqual(cmds(m, 'summary'), [{ cmd: 'summary', id: ID }], 'the key came: asked when drawn');
    m.onMsg({ ev: 'summary', id: ID, text: 'A big rabbit gets even with three bullies.', points: [[12000, 'Morning in the meadow'], [485000, 'The end']], model: 'x' });
    st.press('pane:t1');
    assert.deepStrictEqual(st.seeks, [485000]);
    st.press('pane:forget');
    assert.ok(m.gemini.key, 'once: armed only');
    st.press('pane:forget');
    assert.deepStrictEqual(cmds(m, 'gemini').slice(-1)[0], { cmd: 'gemini', forget: true });
    assert.deepStrictEqual(st.flashes.length, 1);
    m.onMsg({ ev: 'gemini', key: true });
    st.frame();
    assert.strictEqual(cmds(m, 'summary').length, 2, 'the key again: asked again');
    m.onMsg({ ev: 'summary', id: ID, error: 'quota' });
    for (let i = 0; i < 5; i++) st.frame();
    assert.strictEqual(cmds(m, 'summary').length, 2, 'an error: never asked again by itself');
    st.press('pane:retry');
    assert.strictEqual(cmds(m, 'summary').length, 3, 'Try again');
});

t('pane: every state draws in every language, nothing thrown, each frame has the tabs and Close', () => {
    const langs = ['en'].concat(i18n.languages().filter((l) => l !== 'en'));
    const states = [
        (m) => {}, (m) => m.onMsg({ ev: 'comments', id: ID, error: 'comments off' }), (m) => m.onMsg({ ev: 'comments', id: ID, error: 'comments offline' }),
        (m) => m.onMsg({ ev: 'comments', id: ID, items: comments(12), count: '12', more: true }),
        (m) => m.onMsg({ ev: 'comments', id: ID, items: [{ author: '@x', text: 'y'.repeat(1500), likes: '', when: '', replies: '', pinned: false, creator: false }], more: false })];
    const sums = [(m) => m.onMsg({ ev: 'gemini', key: false }), (m) => m.onMsg({ ev: 'gemini', key: true }),
        (m) => { m.onMsg({ ev: 'gemini', key: true }); m.summarize(ID); ['key refused', 'quota', 'summary offline', 'summary failed'].forEach((e) => { m.summary.error = e; m.summary.loading = false; }); },
        (m) => { m.onMsg({ ev: 'gemini', key: true }); m.summarize(ID); m.onMsg({ ev: 'summary', id: ID, text: 'Long text. '.repeat(80), points: Array.from({ length: 10 }, (_, i) => [i * 60000, 'Point ' + i + ' with words '.repeat(5)]) }); }];
    try {
        langs.forEach((lang) => {
            i18n.setLanguage(lang);
            states.forEach((f) => { const m = model(); const { pane, st } = setup(m); pane.open('comments'); f(m); const k = st.keys(); assert.ok(['pane:comments', 'pane:summary', 'pane:close'].every((x) => k.indexOf(x) >= 0), lang); });
            sums.forEach((f) => { const m = model(); const { pane, st } = setup(m); f(m); pane.open('summary'); const k = st.keys(); assert.ok(k.indexOf('pane:close') >= 0, lang); });
            const old = model(['remote']);
            const p = setup(old);
            p.pane.open('comments');
            assert.strictEqual(p.pane.shown(), false, 'an older service: no pane');
        });
    } finally { i18n.setLanguage('en'); }
});

console.log(results.join('\n'));
const bad = results.filter((x) => x.indexOf('FAIL') === 0).length;
console.log(bad ? bad + ' FAILED' : 'pane: all ok');
process.exit(bad ? 1 : 0);
