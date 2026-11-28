'use strict';
/**
 * The player's side pane (app 0.7.0, service 0.6.0, caps comments / summary), on the right of the full-screen player
 * where the kit runs the screen, as the YouTube app's: the video shrinks to the left, the pane keeps the rest.
 *   Comments  the video's Top comments (the service's comments{}): author (the channel's own in cyan), when, the text,
 *             likes and replies; More comments at the end; scrolls (a finger, the controller turned on the list).
 *   Summary   Gemini's summary (the service's summary{}): a few sentences, then the key moments - a press on one
 *             jumps the video there. With no Gemini key on the car: how to get one (a QR code to Google AI Studio)
 *             and where to paste it (the Phone remote page); the key is never typed on the car.
 * Never while driving: the podcast view has no pane (main.js draws none there).
 *
 *   const pane = require('./pane')({ model, whole, translate, QR, fit, clock, C, LIT, LITB, focus, seek, openRemote, flash, dirty });
 *   pane.open('comments'|'summary'), pane.close(), pane.shown(), pane.width(SW)
 *   pane.draw(cv, x0, w, SH, tg, run)   overlay px (main.js's drawFull), tg as drawFull's (its targets)
 *   pane.touch(phase, sx, sy)           screen px; true when the pane took the gesture (a finger dragging its list)
 */
module.exports = function sidePane(o) {
    const { model, whole, translate, QR, fit, clock, C, LIT, LITB } = o;
    let tab = null;                       // null (closed) | 'comments' | 'summary'
    let sy = 0, maxY = 0, lastId = null;  // the list's scroll (overlay px), how far it goes, the video it was for
    let body = null, drag = null;         // the list's rect on screen {x0, y0, x1, y1, s}; a finger on it {y, sy, moved}
    let removeArmed = 0;                  // "Remove the Gemini key" pressed once: until then a second press removes it
    const AI_STUDIO = 'https://aistudio.google.com/apikey';
    const wraps = new Map();              // text|width|size -> lines (text widths are costly on the car)

    function want() {
        if (!tab || !model.id) return;
        // asked once per video: an error stays on screen until Try again (never asked again frame after frame)
        if (tab === 'comments') { if (!model.comments || model.comments.id !== model.id) model.loadComments(model.id); } else if (model.gemini && model.gemini.key && (!model.summary || model.summary.id !== model.id)) model.summarize(model.id);
    }
    function open(t) {
        if (t !== 'comments' && t !== 'summary') return;
        if (tab !== t) sy = 0;
        tab = t;
        want();
        o.dirty();
    }
    const close = () => { tab = null; drag = null; body = null; o.dirty(); };
    const shown = () => !!tab && !!model.id && (model.can('comments') || model.can('summary'));
    const width = (SW) => Math.round(Math.max(440, Math.min(640, SW * 0.38)));
    function scrollBy(dy) {
        const y = Math.max(0, Math.min(maxY, sy + dy)), moved = y !== sy;
        sy = y;
        if (moved) o.dirty();
        return moved;
    }

    // lines of at most w px; words wider than a line are cut; n lines at most (the last one ellipsised)
    function wrap(cv, text, size, w, n, opts) {
        const k = size + '|' + w + '|' + n + '|' + text;
        let v = wraps.get(k);
        if (v) return v;
        v = [];
        String(text || '').split('\n').forEach((para) => {
            let line = '';
            para.split(/\s+/).filter(Boolean).forEach((word) => {
                const tryL = line ? line + ' ' + word : word;
                if (cv.textWidth(tryL, size, opts) <= w) { line = tryL; return; }
                if (line) v.push(line);
                line = word;
                while (cv.textWidth(line, size, opts) > w && line.length > 1) {
                    let m = line.length - 1;
                    while (m > 1 && cv.textWidth(line.slice(0, m), size, opts) > w) m--;
                    v.push(line.slice(0, m)); line = line.slice(m);
                }
            });
            v.push(line);
        });
        while (v.length > 1 && !v[v.length - 1]) v.pop();
        if (v.length > n) { v = v.slice(0, n); v[n - 1] = fit(cv, v[n - 1] + ' …', size, w, opts); }
        if (wraps.size > 600) wraps.clear();
        wraps.set(k, v);
        return v;
    }

    // glyphs: a thumb up (likes), a speech bubble (replies, the player's Comments control), a pin, Gemini's spark
    const thumbGlyph = (cv, x, y, c) => { cv.roundRect(x - 9, y - 2, 6, 12, 1.5, c); cv.roundRect(x - 1, y - 2, 12, 12, 3, c); cv.quad([[x - 1, y - 1], [x + 2, y - 11], [x + 6, y - 10], [x + 5, y - 1]], c); };
    const bubble = (cv, x, y, k, c) => { cv.strokeRoundRect(x - 14 * k, y - 11 * k, 28 * k, 20 * k, 6 * k, Math.max(2, 3 * k), c); cv.quad([[x - 7 * k, y + 8 * k], [x - 9 * k, y + 15 * k], [x + 1 * k, y + 8 * k], [x - 7 * k, y + 8 * k]], c); };
    const pinGlyph = (cv, x, y, c) => { cv.circle(x, y - 4, 6, c); cv.line(x, y, x, y + 9, 2.5, c); };
    const spark = (cv, x, y, r, c) => { cv.quad([[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28]], c); cv.quad([[x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]], c); };

    const commentsError = (e) => (e === 'comments off' ? whole('No comments for this video')
        : e === 'comments offline' ? whole("Comments didn't load - try again") : whole(e));
    const summaryError = (e) => (e === 'key refused' ? whole('Gemini refused the key - paste a new one on the Phone remote')
        : e === 'quota' ? whole("Gemini's free quota is used up for now - try again later")
            : e === 'summary offline' ? whole("Gemini didn't answer - try again")
                : e === 'summary failed' ? whole("Gemini couldn't summarize this video (private, members-only or too long?)") : whole(e));

    function draw(cv, x0, w, SH, tg, run) {
        if (model.id !== lastId) { lastId = model.id; sy = 0; removeArmed = 0; }
        want();
        const pad = 28, x1 = x0 + w, iw = w - 2 * pad, top = 104, bot = SH - 12, s = cv.place ? cv.place.scale : 1;
        const fk = o.focus();
        cv.fillRect(x0, 0, w, SH, '#0f0f0f');
        cv.fillRect(x0, 0, 2, SH, '#272727');
        // the list first (the header and the foot are drawn over its ends)
        let y = top + 12 - sy;
        const vis = (h) => y + h > top && y < bot;                 // a block (y..y+h) shows
        const visWhole = (h) => y >= top && y + h <= bot;          // shows whole: its target can be pressed
        const note = (text, color) => {
            wrap(cv, text, 24, iw, 6, LIT).forEach((l) => { if (vis(32)) cv.text(l, x0 + pad, y + 26, 24, color || C.dim, LIT); y += 32; });
            y += 12;
        };
        const button = (label, key, fn, light) => {
            const bw = Math.min(iw, cv.textWidth(label, 24, LITB) + 56), h = 56, f = fk === key;
            if (vis(h)) {
                cv.roundRect(x0 + pad, y, bw, h, h / 2, f ? '#3ea6ff' : light ? '#ffffff' : '#272727');
                cv.text(label, x0 + pad + bw / 2, y + 36, 24, light && !f ? '#0f0f0f' : '#ffffff', { literal: true, font: 'bold', align: 'center' });
            }
            if (visWhole(h)) tg(x0 + pad, y, bw, h, run(fn), key, h / 2);
            y += h + 18;
        };
        if (tab === 'comments') {
            const c = model.comments && model.comments.id === model.id ? model.comments : null;
            if (!model.can('comments')) note(whole('Comments need a newer jap-ridetube-d tool on the car'));
            else if (!c || (c.loading && !c.items.length)) note(translate('Loading comments...'));
            else if (c.error && !c.items.length) {
                note(commentsError(c.error), '#ff8a80');
                if (c.error !== 'comments off') button(translate('Try again'), 'pane:retry', () => { model.comments = null; model.loadComments(model.id); });
            } else {
                c.items.forEach((it) => {
                    const lines = wrap(cv, it.text, 24, iw, 10, LIT), head = it.author + (it.when ? '  ·  ' + it.when : '');
                    const h = 34 + lines.length * 32 + (it.likes || it.replies ? 40 : 6) + 22;
                    if (vis(h)) {
                        let hx = x0 + pad;
                        if (it.pinned) { pinGlyph(cv, hx + 7, y + 18, C.dim); hx += 24; }
                        if (it.creator) {
                            const aw = cv.textWidth(it.author, 20, LITB) + 20;
                            cv.roundRect(hx, y + 2, aw, 30, 15, '#3a3a3a');
                            cv.text(it.author, hx + 10, y + 24, 20, '#ffffff', LITB);
                            if (it.when) cv.text(fit(cv, '·  ' + it.when, 20, x1 - pad - hx - aw - 10, LIT), hx + aw + 10, y + 24, 20, C.dim, LIT);
                        } else cv.text(fit(cv, head, 20, x1 - pad - hx, LIT), hx, y + 24, 20, C.dim, LIT);
                        lines.forEach((l, i) => cv.text(l, x0 + pad, y + 34 + 26 + i * 32, 24, C.text, LIT));
                        const fy = y + 34 + lines.length * 32 + 30;
                        let lx = x0 + pad;
                        if (it.likes) { thumbGlyph(cv, lx + 10, fy - 8, C.dim); cv.text(it.likes, lx + 30, fy, 20, C.dim, LIT); lx += 50 + cv.textWidth(it.likes, 20, LIT); }
                        if (it.replies) { bubble(cv, lx + 12, fy - 8, 0.6, C.dim); cv.text(it.replies, lx + 30, fy, 20, C.dim, LIT); }
                    }
                    y += h;
                });
                if (c.loading) note(translate('Loading comments...'));
                else if (c.error) { note(commentsError(c.error), '#ff8a80'); button(translate('Try again'), 'pane:more', () => model.loadComments(model.id, true)); }
                else if (c.more) button(translate('More comments'), 'pane:more', () => model.loadComments(model.id, true));
            }
        } else {
            const g = model.gemini, sm = model.summary && model.summary.id === model.id ? model.summary : null;
            const noKey = (g && !g.key) || (sm && sm.error === 'no key');
            if (!model.can('summary')) note(whole('Summaries need a newer jap-ridetube-d tool on the car'));
            else if (!g) note(translate('Loading...'));
            else if (noKey) {
                // how to get a key: Google AI Studio (a QR code to it), then paste it on the Phone remote page
                cv.text(translate('Summarize with Gemini'), x0 + pad, y + 30, 30, '#ffffff', LITB);
                y += 52;
                note(whole('Get a free Gemini API key at aistudio.google.com/apikey, then paste it on the Phone remote page (RideTube menu, Phone remote).'));
                const mod = 4, side = (QR.encode(AI_STUDIO).length + 8) * mod;   // (with its quiet zone, as the player's On phone card)
                if (vis(side + 12)) {
                    cv.roundRect(x0 + pad - 6, y - 6, side + 12, side + 12, 14, '#ffffff');
                    QR.draw(cv, AI_STUDIO, x0 + pad, y, mod);
                    cv.text(fit(cv, translate('Scan to get a key'), 22, iw - side - 30, LIT), x0 + pad + side + 24, y + side / 2 + 8, 22, C.dim, LIT);
                }
                y += side + 30;
                if (o.openRemote) button(translate('Open the Phone remote'), 'pane:remote', o.openRemote, true);
            } else if (!sm || sm.loading) {
                spark(cv, x0 + pad + 16, y + 22, 16, C.cyan);
                cv.text(fit(cv, translate('Gemini is watching the video...'), 24, iw - 44, LIT), x0 + pad + 44, y + 30, 24, C.dim, LIT);
                y += 60;
            } else if (sm.error) {
                note(summaryError(sm.error), '#ff8a80');
                button(translate('Try again'), 'pane:retry', () => { model.summary = null; model.summarize(model.id); });
                if (sm.error === 'key refused' && o.openRemote) button(translate('Open the Phone remote'), 'pane:remote', o.openRemote);
            } else {
                wrap(cv, sm.text, 26, iw, 30, LIT).forEach((l) => { if (vis(36)) cv.text(l, x0 + pad, y + 28, 26, C.text, LIT); y += 36; });
                y += 18;
                if (sm.points.length) {
                    if (vis(40)) cv.text(translate('Key moments'), x0 + pad, y + 28, 24, '#ffffff', LITB);
                    y += 48;
                    sm.points.forEach((p, i) => {
                        const tt = clock(p[0]), tw = cv.textWidth(tt, 22, LITB) + 28, lines = wrap(cv, p[1], 22, iw - tw - 16, 4, LIT);
                        const h = Math.max(48, lines.length * 30 + 18), key = 'pane:t' + i, f = fk === key, past = model.elapsed >= p[0] && (!sm.points[i + 1] || model.elapsed < sm.points[i + 1][0]);
                        if (vis(h)) {
                            if (f) cv.roundRect(x0 + pad - 10, y - 4, iw + 20, h, 12, '#272727');
                            cv.roundRect(x0 + pad, y + 4, tw, 36, 18, past ? C.red : '#1f3a4a');
                            cv.text(tt, x0 + pad + tw / 2, y + 30, 22, '#ffffff', { literal: true, font: 'bold', align: 'center' });
                            lines.forEach((l, k) => cv.text(l, x0 + pad + tw + 16, y + 30 + k * 30, 22, C.text, LIT));
                        }
                        if (visWhole(h)) tg(x0 + pad - 10, y - 4, iw + 20, h, run(() => o.seek(p[0])), key, 12);
                        y += h + 8;
                    });
                }
                y += 12;
                note(whole('Summary by Gemini: it can make mistakes'), '#717171');
                const armed = Date.now() < removeArmed;
                button(armed ? translate('Press again to remove') : translate('Remove the Gemini key'), 'pane:forget', () => {
                    if (Date.now() < removeArmed) { removeArmed = 0; model.forgetGemini(); if (o.flash) o.flash(translate('Gemini key removed')); return; }
                    removeArmed = Date.now() + 5000;
                });
            }
        }
        const listEnd = y + sy;
        maxY = Math.max(0, listEnd - (bot - 24));
        if (sy > maxY) sy = maxY;
        // the list's place: the controller turned on it scrolls (a press does nothing), a finger drags it
        tg(x0, top, w, bot - top, () => {}, 'pane:list', 0, (d) => { scrollBy(d * 120); });
        body = { sx: x0, w, y0: top, y1: bot, s };
        // the header over the list's top: the two tabs and Close
        cv.fillRect(x0 + 2, 0, w - 2, top, '#0f0f0f');
        let tx = x0 + pad;
        [['comments', translate('Comments')], ['summary', translate('Summary')]].forEach(([k, label]) => {
            const on = tab === k, key = 'pane:' + k, f = fk === key, lw = cv.textWidth(label, 24, LITB) + (k === 'summary' ? 70 : 48), h = 52;
            cv.roundRect(tx, 30, lw, h, h / 2, f ? '#3ea6ff' : on ? '#ffffff' : '#272727');
            const fg = on && !f ? '#0f0f0f' : '#ffffff';
            if (k === 'summary') spark(cv, tx + 28, 56, 11, on && !f ? '#1a73e8' : C.cyan);
            cv.text(label, tx + (k === 'summary' ? 46 : 24), 64, 24, fg, LITB);
            tg(tx, 30, lw, h, run(() => open(k)), key, h / 2);
            tx += lw + 12;
        });
        const kx = x1 - pad - 24, fc = fk === 'pane:close';
        cv.circle(kx, 56, 26, fc ? '#ffffff' : '#272727');
        cv.line(kx - 9, 47, kx + 9, 65, 4, fc ? '#0f0f0f' : '#ffffff'); cv.line(kx - 9, 65, kx + 9, 47, 4, fc ? '#0f0f0f' : '#ffffff');
        tg(kx - 32, 24, 64, 64, run(close), 'pane:close', 32);
        // the count under the tabs (Comments), a thin scroll bar
        const c = model.comments && model.comments.id === model.id ? model.comments : null;
        if (tab === 'comments' && c && c.count && tx + 10 < kx - 40) cv.text(fit(cv, c.count, 20, kx - 40 - tx, LIT), tx + 6, 64, 20, C.dim, LIT);
        if (maxY > 0) {
            const vh = bot - top, th = Math.max(40, vh * vh / (vh + maxY)), ty = top + (vh - th) * (sy / maxY);
            cv.roundRect(x1 - 8, ty, 4, th, 2, '#ffffff40');
        }
        cv.fillRect(x0 + 2, bot, w - 2, SH - bot, '#0f0f0f');
    }

    // a finger on the list: dragged more than 14 px, it scrolls (and no press runs); else the press is the kit's
    function touch(phase, sx, sy0) {
        const b = body;
        if (!tab || !b) { drag = null; return false; }
        const x = sx / b.s, y = sy0 / b.s;   // (drawFull draws the overlay at the screen's origin: overlay px = screen px / scale)
        if (phase === 1) { drag = x >= b.sx && x < b.sx + b.w && y >= b.y0 && y < b.y1 ? { y, sy, moved: false } : null; return false; }
        if (!drag) return false;
        if (phase === 2) {
            if (!drag.moved && Math.abs(y - drag.y) > 14) drag.moved = true;
            if (drag.moved) { const want = Math.max(0, Math.min(maxY, drag.sy - (y - drag.y))); if (want !== sy) { sy = want; o.dirty(); } return true; }
            return false;
        }
        const took = drag.moved;
        drag = null;
        return took;
    }

    return { open, close, shown, width, draw, touch, tab: () => tab, scrollBy, bubble, onSaved: () => { if (tab === 'summary') want(); } };
};
