'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * gemini.js - a video's summary by Google's Gemini (service 0.6.0, cap summary). Node 8.
 *
 * The user's own Gemini API key (free at https://aistudio.google.com/apikey), pasted on the phone remote's page,
 * is kept on the car in state/gemini.json (root's, 0600) and goes only to generativelanguage.googleapis.com, in the
 * x-goog-api-key header (never in a URL, an argv or the log). Gemini reads the public YouTube video itself (the API's
 * YouTube URL input), so nothing of the video leaves the car: only its watch URL, its title and the app's language.
 *
 *   const G = require('./gemini.js')
 *   G.KEY_RE                  what a Gemini API key looks like ("AIza" + 35)
 *   new G.Gemini(o)           o: {file, request(method, url, headers, body, timeoutMs), log, models?}
 *     .has()                  a key is kept
 *     .save(key) / .forget()  kept / deleted (throws on a bad key or a write that fails)
 *     .summary(id, meta, lang) -> {id, text, points: [[ms, text]], model} or throws Error(<an app key>):
 *                             'no key', 'key refused', 'quota', 'summary offline', 'summary failed', 'bad id'
 *   G.parse(text)             the model's JSON -> {text, points} (null when it is not that)
 *   G.toMs("1:02:03")         -> 3723000 (null when not a time)
 */
const fs = require('fs');
const path = require('path');

const KEY_RE = /^AIza[0-9A-Za-z_-]{35}$/;
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
// the newest Flash first through Google's own alias, then named ones: a model gone (404) tries the next
const MODELS = ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-2.5-flash'];
const TIMEOUT_MS = 120000;           // Gemini watches the video first: a long one takes a minute
const KEEP_MS = 6 * 3600000, KEEP_MAX = 20, POINTS_MAX = 10, TEXT_MAX = 1200, POINT_MAX = 240;
const LANGS = { en: 'English', fr: 'French', nl: 'Dutch', de: 'German', es: 'Spanish', it: 'Italian', pt: 'Portuguese', ru: 'Russian', zh: 'Simplified Chinese', ko: 'Korean' };

const SCHEMA = {
    type: 'OBJECT',
    properties: {
        summary: { type: 'STRING' },
        points: { type: 'ARRAY', items: { type: 'OBJECT', properties: { time: { type: 'STRING' }, text: { type: 'STRING' } }, required: ['time', 'text'] } }
    },
    required: ['summary', 'points']
};

function toMs(t) {
    const m = /^\s*(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\s*$/.exec(String(t || ''));
    if (!m || Number(m[3]) > 59 || (m[1] !== undefined && Number(m[2]) > 59)) return null;
    return ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000;
}
const clean = (s, n) => {
    s = String(s || '').replace(/\*\*|__|`/g, '').replace(/^\s*[-*•]\s+/gm, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return s.length > n ? s.slice(0, n - 1).replace(/\s+$/, '') + '…' : s;
};
function parse(text) {
    let j = null;
    try { j = JSON.parse(String(text || '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')); } catch (e) { return null; }
    if (!j || typeof j !== 'object' || typeof j.summary !== 'string' || !j.summary.trim()) return null;
    const points = (Array.isArray(j.points) ? j.points : []).map((p) => (p && typeof p === 'object' ? [toMs(p.time), clean(p.text, POINT_MAX)] : null))
        .filter((p) => p && p[0] !== null && p[1]).sort((a, b) => a[0] - b[0]).slice(0, POINTS_MAX);
    return { text: clean(j.summary, TEXT_MAX), points: points };
}
function prompt(meta, lang) {
    const l = LANGS[String(lang || 'en').split('-')[0]] || 'English';
    const about = meta && meta.title ? ' The video is "' + String(meta.title).slice(0, 200) + '"' + (meta.channel ? ' by ' + String(meta.channel).slice(0, 100) : '') + '.' : '';
    return 'Summarize this YouTube video for a passenger reading it on a car\'s screen.' + about +
        ' In "summary", write 2 to 4 short sentences: what the video is about and its main takeaway.' +
        ' In "points", list 3 to 8 key moments in the order they happen, each with "time" (when it starts in the video, as M:SS or H:MM:SS) and "text" (one short sentence).' +
        ' Plain text only, no markdown. Write everything in ' + l + '.';
}

function Gemini(o) {
    this.o = o;
    this.models = (o.models || MODELS).slice();
    this.kept = {};          // id/lang -> {t, answer}
    this.busy = {};          // id/lang -> the request on its way
}
Gemini.prototype.key = function () {
    try {
        const j = JSON.parse(fs.readFileSync(this.o.file, 'utf8'));
        return j && typeof j.key === 'string' && KEY_RE.test(j.key) ? j.key : null;
    } catch (e) { return null; }
};
Gemini.prototype.has = function () { return !!this.key(); };
// written as the account is (ytd.js Account.save): a new 0600 file renamed over the old one
Gemini.prototype.save = function (key) {
    if (!KEY_RE.test(String(key))) throw new Error('not a Gemini API key');
    const f = this.o.file, tmp = f + '.tmp', dir = path.dirname(f);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, 0o700);
    try { fs.unlinkSync(tmp); } catch (e) { /* none */ }
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try { fs.writeSync(fd, JSON.stringify({ key: key })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, f);
    this.kept = {};
};
Gemini.prototype.forget = function () {
    try { fs.unlinkSync(this.o.file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    this.kept = {};
};
Gemini.prototype.summary = function (id, meta, lang) {
    if (!ID_RE.test(String(id))) return Promise.reject(new Error('bad id'));
    const k = id + '/' + (lang || 'en'), now = Date.now();
    Object.keys(this.kept).forEach((x) => { if (now - this.kept[x].t >= KEEP_MS) delete this.kept[x]; });
    if (this.kept[k]) return Promise.resolve(this.kept[k].answer);
    if (this.busy[k]) return this.busy[k];
    const key = this.key();
    if (!key) return Promise.reject(new Error('no key'));
    const p = this.ask(key, id, meta, lang).then((a) => {
        delete this.busy[k];
        const ks = Object.keys(this.kept);
        if (ks.length >= KEEP_MAX) delete this.kept[ks.sort((x, y) => this.kept[x].t - this.kept[y].t)[0]];
        this.kept[k] = { t: Date.now(), answer: a };
        return a;
    }, (e) => { delete this.busy[k]; throw e; });
    this.busy[k] = p;
    return p;
};
Gemini.prototype.ask = async function (key, id, meta, lang) {
    const body = {
        contents: [{ parts: [{ file_data: { file_uri: 'https://www.youtube.com/watch?v=' + id } }, { text: prompt(meta, lang) }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, mediaResolution: 'MEDIA_RESOLUTION_LOW', temperature: 0.3 }
    };
    const h = { 'x-goog-api-key': key };
    for (let i = 0; i < this.models.length; i++) {
        const model = this.models[i];
        let r;
        try { r = await this.o.request('POST', API + model + ':generateContent', h, body, TIMEOUT_MS); } catch (e) {
            this.o.log('summary: ' + model + ': ' + String(e.message).slice(0, 120));
            throw new Error('summary offline');
        }
        let j = null;
        try { j = JSON.parse(r.body); } catch (e) { /* not JSON */ }
        const err = j && j.error && typeof j.error === 'object' ? j.error : null;
        const msg = err ? String(err.status || '') + ' ' + String(err.message || '').slice(0, 160) : '';
        if (r.status === 404) { this.o.log('summary: ' + model + ' not found, next'); continue; }
        if (r.status !== 200) {
            this.o.log('summary: ' + model + ' ' + r.status + (msg ? ' ' + msg : ''));
            if (r.status === 429) throw new Error('quota');
            if (r.status === 401 || r.status === 403 || /API_KEY_INVALID|API key not valid/i.test(msg)) throw new Error('key refused');
            if (r.status >= 500) throw new Error('summary offline');
            throw new Error('summary failed');
        }
        const c = j && Array.isArray(j.candidates) ? j.candidates[0] : null;
        const parts = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
        const text = parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
        const a = parse(text);
        if (!a) {
            this.o.log('summary: ' + model + ' answered no summary' + (c && c.finishReason ? ' (' + c.finishReason + ')' : ''));
            throw new Error('summary failed');
        }
        if (i > 0) this.models = this.models.slice(i).concat(this.models.slice(0, i));   // the one that answered, first next time
        this.o.log('summary: ' + model + ', ' + a.points.length + ' points');
        return { id: id, text: a.text, points: a.points, model: model };
    }
    throw new Error('summary failed');
};

module.exports = { Gemini: Gemini, KEY_RE: KEY_RE, MODELS: MODELS, parse: parse, toMs: toMs, prompt: prompt };
