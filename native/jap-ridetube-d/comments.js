'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * comments.js - a video's comments for the player's side pane (service 0.6.0, cap comments). Node 8.
 *
 * The car asks YouTube's own web API (InnerTube `next`, the WEB client, anonymous) the way yt-dlp does
 * (yt_dlp/extractor/youtube/_video.py, `_comment_entries`, Unlicense): the first continuation is built from the
 * video id, its answer's header gives the "Top comments" sort, whose answer carries the first threads and a token for
 * more. Both shapes YouTube sends are read: the comment entities of `frameworkUpdates` (2024 on, `commentViewModel`)
 * and the older `commentRenderer`. Replies are not read (their count shows).
 *
 *   const C = require('./comments.js')
 *   C.first(id) -> the continuation token of the comment section, as yt-dlp's _generate_comment_continuation
 *   C.page(j)   -> {items: [comment], header: {count, top}|null, next: token|null, off: message|null}
 *   comment     {author, text, likes, when, replies, pinned, creator} (strings / bool; likes and replies as YouTube
 *               words them: "1.2K"; '' when none)
 *   new C.Comments(request, log) .get(id, more, hl, gl) -> {id, items, count, more} or throws Error(<an app key>)
 *   request(method, url, headers, body, timeoutMs) -> {status, body}: the daemon's ytRequest (the fetch uid)
 */
const YT = 'https://www.youtube.com';
const WEB = { clientName: 'WEB', clientVersion: '2.20260708.00.00' };   // yt-dlp 2026.11.23's INNERTUBE_CLIENTS.web
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const TEXT_MAX = 1500, AUTHOR_MAX = 80, ITEMS_MAX = 200, KEEP_MS = 10 * 60000, TIMEOUT_MS = 15000;

function first(id) {
    // yt-dlp: f'\x12\r\x12\x0b{video_id}\x18\x062\'"\x11"\x0b{video_id}0\x00x\x020\x00B\x10comments-section'
    const s = '\x12\r\x12\x0b' + id + '\x18\x062\'"\x11"\x0b' + id + '0\x00x\x020\x00B\x10comments-section';
    return Buffer.from(s, 'latin1').toString('base64');
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' ? x : '');
const runs = (x) => (!isObj(x) ? '' : typeof x.simpleText === 'string' ? x.simpleText
    : Array.isArray(x.runs) ? x.runs.map((r) => (isObj(r) && typeof r.text === 'string' ? r.text : '')).join('') : '');
const clip = (s, n) => { s = String(s || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+$/, '') + '…' : s; };

// a continuation command's token: {continuationCommand:{token}}, or inside a commandExecutorCommand's commands
function tokenOf(ep) {
    if (!isObj(ep)) return null;
    const cmds = arr(isObj(ep.commandExecutorCommand) ? ep.commandExecutorCommand.commands : null).concat([ep]);
    for (let i = 0; i < cmds.length; i++) {
        const c = cmds[i];
        if (isObj(c) && isObj(c.continuationCommand) && typeof c.continuationCommand.token === 'string') return c.continuationCommand.token;
    }
    return null;
}
// the "more" token at a list's end: continuationItemRenderer's endpoint, or its button's command
function moreToken(items) {
    for (let i = 0; i < items.length; i++) {
        const r = isObj(items[i]) ? items[i].continuationItemRenderer : null;
        if (!isObj(r)) continue;
        const b = isObj(r.button) && isObj(r.button.buttonRenderer) ? r.button.buttonRenderer.command : null;
        const t = tokenOf(r.continuationEndpoint) || tokenOf(b);
        if (t) return t;
    }
    return null;
}
// the comment entities of an answer, by entityKey
function entities(j) {
    const m = {};
    const f = isObj(j) && isObj(j.frameworkUpdates) && isObj(j.frameworkUpdates.entityBatchUpdate) ? j.frameworkUpdates.entityBatchUpdate.mutations : null;
    arr(f).forEach((x) => { if (isObj(x) && typeof x.entityKey === 'string' && isObj(x.payload)) m[x.entityKey] = x.payload; });
    return m;
}
function fromEntity(vm, ents) {
    const keys = [vm.commentKey, vm.toolbarStateKey].filter((k) => typeof k === 'string');
    let c = null;
    keys.forEach((k) => { const p = ents[k]; if (p && isObj(p.commentEntityPayload)) c = p.commentEntityPayload; });
    if (!c) return null;
    const pr = isObj(c.properties) ? c.properties : {}, au = isObj(c.author) ? c.author : {}, tb = isObj(c.toolbar) ? c.toolbar : {};
    const text = isObj(pr.content) ? str(pr.content.content) : '';
    if (!text && !str(au.displayName)) return null;
    return {
        author: clip(au.displayName, AUTHOR_MAX), text: clip(text, TEXT_MAX), likes: str(tb.likeCountNotliked).trim() || str(tb.likeCountLiked).trim(),
        when: str(pr.publishedTime), replies: str(tb.replyCount).trim(), pinned: typeof vm.pinnedText === 'string', creator: au.isCreator === true
    };
}
function fromRenderer(r, thread) {
    const text = runs(r.contentText);
    if (!r.commentId && !text) return null;
    const rep = isObj(thread) && isObj(thread.replies) && isObj(thread.replies.commentRepliesRenderer) ? thread.replies.commentRepliesRenderer : null;
    const rc = typeof r.replyCount === 'number' ? (r.replyCount ? String(r.replyCount) : '') : rep ? runs(rep.moreText).replace(/\D+/g, '') : '';
    return {
        author: clip(runs(r.authorText), AUTHOR_MAX), text: clip(text, TEXT_MAX), likes: runs(r.voteCount).trim(), when: runs(r.publishedTimeText),
        replies: rc, pinned: !!r.pinnedCommentBadge, creator: r.authorIsChannelOwner === true
    };
}
// one answer of the comment section
function page(j) {
    const out = { items: [], header: null, next: null, off: null };
    if (!isObj(j)) return out;
    const ents = entities(j);
    arr(j.onResponseReceivedEndpoints).forEach((ep) => {
        if (!isObj(ep)) return;
        const cmd = ep.reloadContinuationItemsCommand || ep.appendContinuationItemsAction;
        const items = arr(isObj(cmd) ? cmd.continuationItems : null);
        items.forEach((it) => {
            if (!isObj(it)) return;
            const h = it.commentsHeaderRenderer;
            if (isObj(h)) {
                const sub = isObj(h.sortMenu) && isObj(h.sortMenu.sortFilterSubMenuRenderer) ? arr(h.sortMenu.sortFilterSubMenuRenderer.subMenuItems) : [];
                const top = isObj(sub[0]) ? (tokenOf(sub[0].serviceEndpoint) || moreToken([sub[0]])) : null;
                out.header = { count: (runs(h.countText) || runs(h.commentsCount)).trim(), top: top };
                return;
            }
            const th = isObj(it.commentThreadRenderer) ? it.commentThreadRenderer : null;
            const vm = th && isObj(th.commentViewModel) && isObj(th.commentViewModel.commentViewModel) ? th.commentViewModel.commentViewModel
                : isObj(it.commentViewModel) ? it.commentViewModel : null;
            let c = null;
            if (vm) c = fromEntity(vm, ents);
            else {
                const r = th && isObj(th.comment) && isObj(th.comment.commentRenderer) ? th.comment.commentRenderer : isObj(it.commentRenderer) ? it.commentRenderer : null;
                if (r) c = fromRenderer(r, th);
            }
            if (c) out.items.push(c);
        });
        out.next = out.next || moreToken(items);
    });
    // "Comments are turned off": a messageRenderer instead of threads
    const sect = isObj(j.contents) ? JSON.stringify(j.contents).match(/"messageRenderer":\{"text":\{"runs":\[\{"text":"([^"]{1,200})"/) : null;
    if (sect && !out.items.length && !out.header) out.off = sect[1];
    return out;
}

/**
 * The daemon's side: one video's comments at a time, kept KEEP_MS (the pane opened again shows them at once).
 * get(id, false): the first page (from the cache when fresh); get(id, true): the next page added to the kept ones.
 */
function Comments(request, log) {
    this.request = request;
    this.log = log || (() => {});
    this.kept = null;        // {id, hl, gl, t, items, count, next}
    this.busy = null;        // the request on its way: {key, p}
}
Comments.prototype.ask = function (token, hl, gl) {
    const client = Object.assign({}, WEB, hl ? { hl: hl } : {}, gl ? { gl: gl } : {});
    const body = { context: { client: client }, continuation: token };
    const h = { 'User-Agent': UA, 'X-YouTube-Client-Name': '1', 'X-YouTube-Client-Version': WEB.clientVersion, Origin: YT };
    return Promise.resolve(this.request('POST', YT + '/youtubei/v1/next?prettyPrint=false', h, body, TIMEOUT_MS)).then((r) => {
        let j = null;
        try { j = JSON.parse(r.body); } catch (e) { /* not JSON */ }
        if (r.status !== 200 || !j) throw new Error('next ' + r.status);
        return page(j);
    });
};
Comments.prototype.get = function (id, more, hl, gl) {
    if (!ID_RE.test(String(id))) return Promise.reject(new Error('bad id'));
    hl = hl || null; gl = gl || null;
    const k = this.kept, same = !!k && k.id === id && k.hl === hl && k.gl === gl && Date.now() - k.t < KEEP_MS;
    if (!more && same) return Promise.resolve(this.answer(k));
    if (more && (!same || !k.next)) return Promise.resolve(same ? this.answer(k) : { id: id, items: [], count: '', more: false });
    const key = id + '/' + (more ? k.items.length : 0) + '/' + hl + '/' + gl;
    if (this.busy && this.busy.key === key) return this.busy.p;      // the same ask twice: one request
    const p = (more ? this.more(k) : this.load(id, hl, gl)).then((x) => { if (this.busy && this.busy.p === p) this.busy = null; return x; },
        (e) => { if (this.busy && this.busy.p === p) this.busy = null; throw e; });
    this.busy = { key: key, p: p };
    return p;
};
Comments.prototype.load = async function (id, hl, gl) {
    let a;
    try {
        a = await this.ask(first(id), hl, gl);
        // the header names the sort: Top comments is asked; threads already there (some answers skip the header): kept
        if (a.header && a.header.top && !a.items.length) {
            const count = a.header.count;
            a = await this.ask(a.header.top, hl, gl);
            if (!a.header) a.header = { count: count };
        }
    } catch (e) {
        this.log('comments: ' + e.message);
        throw new Error('comments offline');
    }
    if (!a.items.length && (a.off || !a.next)) throw new Error('comments off');
    this.kept = { id: id, hl: hl, gl: gl, t: Date.now(), items: a.items.slice(0, ITEMS_MAX), count: a.header ? a.header.count || '' : '', next: a.next };
    return this.answer(this.kept);
};
Comments.prototype.more = async function (k) {
    let a;
    try { a = await this.ask(k.next, k.hl, k.gl); } catch (e) {
        this.log('comments: ' + e.message);
        throw new Error('comments offline');
    }
    if (this.kept !== k) return this.answer(this.kept);   // another video meanwhile
    k.items = k.items.concat(a.items).slice(0, ITEMS_MAX);
    k.next = k.items.length >= ITEMS_MAX ? null : a.next;
    k.t = Date.now();
    return this.answer(k);
};
Comments.prototype.answer = function (k) { return { id: k.id, items: k.items, count: k.count, more: !!k.next }; };
Comments.prototype.forget = function () { this.kept = null; };

module.exports = { first: first, page: page, Comments: Comments, WEB: WEB, ITEMS_MAX: ITEMS_MAX, KEEP_MS: KEEP_MS };
