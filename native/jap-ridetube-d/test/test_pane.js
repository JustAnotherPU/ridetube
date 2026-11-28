'use strict';
// Host test for the player's side pane (service 0.6.0): comments.js, gemini.js, and the daemon's comments / summary /
// gemini commands with the phone remote's key.   node test/test_pane.js
// The comment answers below follow the shapes yt-dlp 2026.11.23 reads (_comment_entries): the entity format and the
// older commentRenderer. They are built here, not recorded from YouTube.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../comments.js');
const G = require('../gemini.js');

const results = [];
async function t(name, fn) {
    try { await fn(); results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + '\n' + (e.stack || e)); }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-'));
const ID = 'aqz-KE-bpKQ', KEY = 'AIza' + 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q';
assert.ok(G.KEY_RE.test(KEY), 'the test key looks like one');

// ---- comment answers
const contToken = (tok) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: tok } } } });
const header = { onResponseReceivedEndpoints: [{ reloadContinuationItemsCommand: { slot: 'RELOAD_CONTINUATION_SLOT_HEADER', continuationItems: [{ commentsHeaderRenderer: {
    countText: { runs: [{ text: '1,234' }, { text: ' Comments' }] },
    sortMenu: { sortFilterSubMenuRenderer: { subMenuItems: [
        { title: 'Top', serviceEndpoint: { continuationCommand: { token: 'TOP' } } },
        { title: 'Newest first', serviceEndpoint: { continuationCommand: { token: 'NEW' } } }] } } } }] } }] };
const ent = (n, text, extra) => ({ entityKey: 'k' + n, payload: { commentEntityPayload: Object.assign({
    key: 'k' + n, properties: { commentId: 'c' + n, content: { content: text }, publishedTime: n + ' days ago' },
    author: { displayName: '@user' + n, channelId: 'UC' + n, isCreator: n === 2 },
    toolbar: { likeCountNotliked: n === 1 ? '1.2K' : '', replyCount: n === 1 ? '14' : '' } }, extra || {}) } });
const thread = (n, pinned) => ({ commentThreadRenderer: { commentViewModel: { commentViewModel: Object.assign({ commentKey: 'k' + n, toolbarStateKey: 'ts' + n }, pinned ? { pinnedText: 'Pinned by Blender' } : {}) } } });
const threads = (from, n, more) => {
    const items = [], muts = [];
    for (let i = from; i < from + n; i++) { items.push(thread(i, i === 1)); muts.push(ent(i, 'Comment number ' + i + (i === 3 ? '\r\n\n\n\nwith lines' : ''))); }
    if (more) items.push(contToken(more));
    return { onResponseReceivedEndpoints: [{ [from === 1 ? 'reloadContinuationItemsCommand' : 'appendContinuationItemsAction']: { continuationItems: items } }],
        frameworkUpdates: { entityBatchUpdate: { mutations: muts } } };
};
const old = { onResponseReceivedEndpoints: [{ reloadContinuationItemsCommand: { continuationItems: [
    { commentThreadRenderer: { comment: { commentRenderer: { commentId: 'o1', authorText: { simpleText: '@old' }, contentText: { runs: [{ text: 'Old ' }, { text: 'format' }] },
        publishedTimeText: { runs: [{ text: '3 years ago' }] }, voteCount: { simpleText: '57' }, replyCount: 2, pinnedCommentBadge: {}, authorIsChannelOwner: true } } } },
    { continuationItemRenderer: { button: { buttonRenderer: { command: { continuationCommand: { token: 'OLDMORE' } } } } } }] } }] };

// a fake ytRequest: the bodies asked, an answer per continuation token
function fakeYt(answers) {
    const f = async (method, url, headers, body, timeoutMs) => {
        f.calls.push({ method, url, headers, body, timeoutMs });
        if (f.fail) throw new Error('ECONNRESET');
        if (url.indexOf('https://www.youtube.com/youtubei/v1/next') === 0) {
            const a = answers[body.continuation];
            return a ? { status: 200, body: JSON.stringify(a) } : { status: 400, body: '{"error":{}}' };
        }
        return { status: 404, body: '' };
    };
    f.calls = [];
    return f;
}

async function main() {
    await t('comments: the first token is yt-dlp\'s _generate_comment_continuation', async () => {
        // python3 -c 'import base64;v="aqz-KE-bpKQ";print(base64.b64encode(f"\x12\r\x12\x0b{v}\x18\x062\x27\x22\x11\x22\x0b{v}0\x00x\x020\x00B\x10comments-section".encode()).decode())'
        assert.strictEqual(C.first(ID), 'Eg0SC2Fxei1LRS1icEtRGAYyJyIRIgthcXotS0UtYnBLUTAAeAIwAEIQY29tbWVudHMtc2VjdGlvbg==');
    });

    await t('comments: the entity format (author, text, likes, when, replies, pinned, creator), the header, the more token', async () => {
        const h = C.page(header);
        assert.deepStrictEqual(h, { items: [], header: { count: '1,234 Comments', top: 'TOP' }, next: null, off: null });
        const p = C.page(threads(1, 3, 'MORE1'));
        assert.strictEqual(p.next, 'MORE1');
        assert.deepStrictEqual(p.items[0], { author: '@user1', text: 'Comment number 1', likes: '1.2K', when: '1 days ago', replies: '14', pinned: true, creator: false });
        assert.strictEqual(p.items[1].creator, true);
        assert.strictEqual(p.items[2].text, 'Comment number 3\n\nwith lines', 'CR LF and blank runs folded');
    });

    await t('comments: the older commentRenderer, a button\'s more token; garbage gives nothing, never throws', async () => {
        const p = C.page(old);
        assert.deepStrictEqual(p.items, [{ author: '@old', text: 'Old format', likes: '57', when: '3 years ago', replies: '2', pinned: true, creator: true }]);
        assert.strictEqual(p.next, 'OLDMORE');
        [null, 7, 'x', [], {}, { onResponseReceivedEndpoints: 'x' }, { onResponseReceivedEndpoints: [null, { reloadContinuationItemsCommand: { continuationItems: [null, 3, { commentThreadRenderer: {} }] } }] }]
            .forEach((j) => assert.deepStrictEqual(C.page(j).items, [], JSON.stringify(j)));
        const long = C.page({ onResponseReceivedEndpoints: [{ appendContinuationItemsAction: { continuationItems: [thread(9)] } }],
            frameworkUpdates: { entityBatchUpdate: { mutations: [ent(9, 'x'.repeat(5000))] } } });
        assert.strictEqual(long.items[0].text.length, 1500, 'a long comment clipped');
    });

    await t('comments: Comments.get asks the section, then Top comments; kept 10 min; more adds the next page; one request for two asks', async () => {
        const yt = fakeYt({ [C.first(ID)]: header, TOP: threads(1, 20, 'P2'), P2: threads(21, 20, null) });
        const c = new C.Comments(yt, () => {});
        const [a, b] = await Promise.all([c.get(ID, false, 'fr', 'BE'), c.get(ID, false, 'fr', 'BE')]);
        assert.strictEqual(a, b, 'the same answer');
        assert.deepStrictEqual([a.items.length, a.count, a.more], [20, '1,234 Comments', true]);
        assert.deepStrictEqual(yt.calls.map((x) => x.body.continuation), [C.first(ID), 'TOP']);
        assert.deepStrictEqual(yt.calls[0].body.context.client, { clientName: 'WEB', clientVersion: C.WEB.clientVersion, hl: 'fr', gl: 'BE' });
        assert.strictEqual(yt.calls[0].url, 'https://www.youtube.com/youtubei/v1/next?prettyPrint=false');
        assert.strictEqual(yt.calls[0].headers['X-YouTube-Client-Name'], '1');
        assert.ok(!yt.calls[0].headers.Authorization, 'anonymous');
        await c.get(ID, false, 'fr', 'BE');
        assert.strictEqual(yt.calls.length, 2, 'kept');
        const m = await c.get(ID, true, 'fr', 'BE');
        assert.deepStrictEqual([m.items.length, m.more, m.items[20].text], [40, false, 'Comment number 21']);
        assert.strictEqual(yt.calls.length, 3);
        assert.deepStrictEqual(await c.get(ID, true, 'fr', 'BE'), m, 'no more: the kept ones, nothing asked');
        assert.strictEqual(yt.calls.length, 3);
        c.kept.t -= C.KEEP_MS;
        await c.get(ID, false, 'fr', 'BE');
        assert.strictEqual(yt.calls.length, 5, 'after 10 min: asked again');
        await c.get(ID, false, 'de', 'DE');
        assert.strictEqual(yt.calls.length, 7, 'another language: asked again');
    });

    await t('comments: turned off, offline, bad id, an answer without the header', async () => {
        const off = { contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ itemSectionRenderer: { contents: [{ messageRenderer: { text: { runs: [{ text: 'Comments are turned off.' }] } } }] } }] } } } } };
        await assert.rejects(new C.Comments(fakeYt({ [C.first(ID)]: off }), () => {}).get(ID), /^Error: comments off$/);
        await assert.rejects(new C.Comments(fakeYt({ [C.first(ID)]: {} }), () => {}).get(ID), /^Error: comments off$/, 'nothing at all');
        const logs = [], y = fakeYt({});
        y.fail = true;
        await assert.rejects(new C.Comments(y, (l) => logs.push(l)).get(ID), /^Error: comments offline$/);
        assert.deepStrictEqual(logs, ['comments: ECONNRESET']);
        await assert.rejects(new C.Comments(fakeYt({}), () => {}).get(ID), /^Error: comments offline$/, 'a 400');
        await assert.rejects(new C.Comments(fakeYt({}), () => {}).get('../../etc'), /^Error: bad id$/);
        const direct = await new C.Comments(fakeYt({ [C.first(ID)]: threads(1, 2, null) }), () => {}).get(ID);
        assert.deepStrictEqual([direct.items.length, direct.count, direct.more], [2, '', false], 'threads in the first answer: kept as they are');
    });

    // ---- Gemini
    const answer = (obj, st) => ({ status: st || 200, body: JSON.stringify(obj) });
    const good = { candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: JSON.stringify({ summary: '**Big Buck Bunny** gets even.', points: [
        { time: '8:05', text: 'The end' }, { time: '0:12', text: 'A morning' }, { time: 'soon', text: 'dropped' }, { time: '1:02:03', text: 'Later' }] }) }] }, finishReason: 'STOP' }] };
    function fakeGemini(byModel) {
        const f = async (method, url, headers, body, timeoutMs) => {
            f.calls.push({ method, url, headers, body, timeoutMs });
            const m = /\/models\/([^:]+):generateContent$/.exec(url);
            const a = m && byModel[m[1]];
            if (a instanceof Error) throw a;
            return a || answer({ error: { code: 404, status: 'NOT_FOUND', message: 'no model' } }, 404);
        };
        f.calls = [];
        return f;
    }

    await t('gemini: toMs and parse (markdown and bullets out, points sorted, bad times dropped)', async () => {
        assert.deepStrictEqual(['0:00', '8:05', '61:00', '1:02:03', '10:59:59', '1:60', '1:61:00', 'x', '', null, '12'].map(G.toMs),
            [0, 485000, 3660000, 3723000, 39599000, null, null, null, null, null, null]);
        const p = G.parse('```json\n{"summary":"- **Hi** there","points":[{"time":"1:00","text":"b"},{"time":"0:30","text":"a"},{"time":"?","text":"x"},null]}\n```');
        assert.deepStrictEqual(p, { text: 'Hi there', points: [[30000, 'a'], [60000, 'b']] });
        ['', 'nope', '{}', '{"summary":""}', '[1]', 'null'].forEach((x) => assert.strictEqual(G.parse(x), null, x));
        assert.ok(/Write everything in French\.$/.test(G.prompt({ title: 'T', channel: 'C' }, 'fr')) && G.prompt(null, 'xx').indexOf('English') > 0);
    });

    await t('gemini: the key kept 0600, refused when it is not one, forgotten', async () => {
        const g = new G.Gemini({ file: path.join(tmp, 'state', 'gemini.json'), request: null, log: () => {} });
        assert.strictEqual(g.has(), false);
        assert.throws(() => g.save('AIza-too-short'), /not a Gemini API key/);
        assert.throws(() => g.save(KEY + '\n'), /not a Gemini API key/);
        g.save(KEY);
        assert.strictEqual(g.has(), true);
        assert.strictEqual(fs.statSync(path.join(tmp, 'state', 'gemini.json')).mode & 0o777, 0o600);
        g.forget(); g.forget();
        assert.strictEqual(g.has(), false);
    });

    await t('gemini: the summary (the YouTube URL, the key in a header only, JSON schema, low resolution); kept; a gone model tries the next', async () => {
        const req = fakeGemini({ 'gemini-3.5-flash': answer(good) }), logs = [];
        const g = new G.Gemini({ file: path.join(tmp, 'g1.json'), request: req, log: (l) => logs.push(l) });
        await assert.rejects(g.summary(ID, null, 'fr'), /^Error: no key$/);
        assert.strictEqual(req.calls.length, 0, 'no key: nothing asked');
        g.save(KEY);
        const [a, b] = await Promise.all([g.summary(ID, { title: 'Big Buck Bunny', channel: 'Blender' }, 'fr'), g.summary(ID, null, 'fr')]);
        assert.strictEqual(a, b);
        assert.deepStrictEqual(a, { id: ID, text: 'Big Buck Bunny gets even.', points: [[12000, 'A morning'], [485000, 'The end'], [3723000, 'Later']], model: 'gemini-3.5-flash' });
        assert.deepStrictEqual(req.calls.map((x) => x.url.split('/models/')[1]), ['gemini-flash-latest:generateContent', 'gemini-3.5-flash:generateContent']);
        const c0 = req.calls[1];
        assert.deepStrictEqual(c0.headers, { 'x-goog-api-key': KEY });
        assert.ok(c0.url.indexOf(KEY) < 0 && logs.join('\n').indexOf(KEY) < 0, 'the key: never in a URL or the log');
        assert.deepStrictEqual(c0.body.contents[0].parts[0], { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + ID } });
        assert.ok(c0.body.contents[0].parts[1].text.indexOf('"Big Buck Bunny" by Blender') > 0);
        assert.strictEqual(c0.body.generationConfig.mediaResolution, 'MEDIA_RESOLUTION_LOW');
        assert.strictEqual(c0.body.generationConfig.responseMimeType, 'application/json');
        assert.strictEqual(c0.timeoutMs, 120000);
        await g.summary(ID, null, 'fr');
        assert.strictEqual(req.calls.length, 2, 'kept');
        await g.summary('XXXXXXXXXX1', null, 'fr');
        assert.strictEqual(req.calls[2].url.split('/models/')[1], 'gemini-3.5-flash:generateContent', 'the model that answered goes first');
        g.save(KEY);
        await g.summary(ID, null, 'fr');
        assert.strictEqual(req.calls.length, 4, 'a new key: asked again');
    });

    await t('gemini: errors by kind: refused key, quota, offline, a 500, a video Gemini cannot read, no model left, bad id', async () => {
        const err = (code, status, message) => answer({ error: { code, status, message } }, code);
        const cases = [
            [err(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.'), 'key refused'],
            [err(403, 'PERMISSION_DENIED', 'denied'), 'key refused'],
            [err(429, 'RESOURCE_EXHAUSTED', 'quota'), 'quota'],
            [new Error('timeout'), 'summary offline'],
            [err(503, 'UNAVAILABLE', 'overloaded'), 'summary offline'],
            [err(400, 'INVALID_ARGUMENT', 'Video is private'), 'summary failed'],
            [answer({ candidates: [{ finishReason: 'SAFETY' }] }), 'summary failed']];
        for (const [a, want] of cases) {
            const g = new G.Gemini({ file: path.join(tmp, 'g2.json'), request: fakeGemini({ 'gemini-flash-latest': a }), log: () => {} });
            g.save(KEY);
            await assert.rejects(g.summary(ID, null, 'en'), new RegExp('^Error: ' + want + '$'), want);
        }
        const none = new G.Gemini({ file: path.join(tmp, 'g2.json'), request: fakeGemini({}), log: () => {} });
        await assert.rejects(none.summary(ID, null, 'en'), /^Error: summary failed$/, 'every model 404');
        await assert.rejects(none.summary('nope', null, 'en'), /^Error: bad id$/);
    });

    // ---- the daemon: the commands, the caps, the phone's key
    await t('daemon: hello lists comments and summary; comments / summary / gemini answered; the phone remote keeps a key, never searches it; reports leave it out', async () => {
        const ytdjs = require('../ytd.js');
        assert.ok(ytdjs.CAPS.indexOf('comments') >= 0 && ytdjs.CAPS.indexOf('summary') >= 0);
        const evs = [];
        const yt = fakeYt({ [C.first(ID)]: header, TOP: threads(1, 3, null) });
        const gem = fakeGemini({ 'gemini-flash-latest': answer(good) });
        const req = (m, u, h, b, to) => (u.indexOf('generativelanguage') >= 0 ? gem(m, u, h, b, to) : yt(m, u, h, b, to));
        const stateDir = path.join(tmp, 'dstate');
        const d = new ytdjs.Daemon({ ramDir: null, cacheDir: path.join(tmp, 'cache'), logDir: tmp, stateDir: stateDir, sock: path.join(tmp, 'ctl.sock'),
            noSetuid: true, ytRequest: req, accountFile: path.join(stateDir, 'account.json'), log: () => {} });
        d.emit = (o) => evs.push(o);
        const last = (ev) => evs.filter((x) => x.ev === ev).slice(-1)[0];
        const settle = () => new Promise((r) => setTimeout(r, 30));
        d.onLine(JSON.stringify({ cmd: 'hello', app: '0.7.0', lang: 'fr', region: 'BE' }));
        assert.ok(last('hello').caps.indexOf('summary') >= 0);
        d.onLine(JSON.stringify({ cmd: 'comments', id: ID })); await settle();
        assert.deepStrictEqual([last('comments').id, last('comments').items.length, last('comments').more], [ID, 3, false]);
        assert.strictEqual(yt.calls[0].body.context.client.hl, 'fr', 'hello\'s language');
        d.onLine(JSON.stringify({ cmd: 'comments', id: 'bad' })); await settle();
        assert.deepStrictEqual(last('comments'), { ev: 'comments', id: 'bad', error: 'bad id' });
        d.onLine(JSON.stringify({ cmd: 'gemini' }));
        assert.deepStrictEqual(last('gemini'), { ev: 'gemini', key: false });
        d.onLine(JSON.stringify({ cmd: 'summary', id: ID })); await settle();
        assert.deepStrictEqual(last('summary'), { ev: 'summary', id: ID, error: 'no key' });
        // the phone: remote.sock's gemini_key, through the Remote's own line handler
        const replies = [], r = { acted: 0, timers: [] };
        const conn = { write: (l) => replies.push(JSON.parse(l)) };
        d.rc.touch = () => {};
        d.rc.onLine(r, conn, JSON.stringify({ rid: 1, cmd: 'gemini_key', key: 'AIzaNOPE' }));
        d.rc.onLine(r, conn, JSON.stringify({ rid: 2, cmd: 'gemini_key', key: KEY }));
        r.acted = 0;
        d.client = {};   // (an app is there: a search would be carried out)
        d.rc.onLine(r, conn, JSON.stringify({ rid: 3, cmd: 'search', q: 'my key ' + KEY }));
        assert.deepStrictEqual(replies, [{ rid: 1, error: 'Not allowed' }, { rid: 2, ok: true }, { rid: 3, error: 'Paste the Gemini key alone' }]);
        assert.ok(!evs.some((x) => x.ev === 'remote_do'), 'never searched');
        assert.deepStrictEqual(last('gemini'), { ev: 'gemini', key: true, saved: true });
        assert.ok(JSON.stringify(evs).indexOf(KEY) < 0, 'the key never goes to the app');
        assert.strictEqual(fs.statSync(path.join(stateDir, 'gemini.json')).mode & 0o777, 0o600);
        d.onLine(JSON.stringify({ cmd: 'summary', id: ID })); await settle();
        assert.deepStrictEqual(last('summary').points.length, 3);
        assert.strictEqual(last('summary').model, 'gemini-flash-latest');
        assert.ok(/Write everything in French/.test(gem.calls[0].body.contents[0].parts[1].text));
        // a log report: the key as a secret, and any key-shaped text
        assert.ok(d.known().secrets.indexOf(KEY) >= 0, 'the kept key is a report secret');
        assert.strictEqual(ytdjs.redactLog('key=' + KEY + ' end', { secrets: [] }, 's'), 'key=[secret] end');
        d.onLine(JSON.stringify({ cmd: 'gemini', forget: true }));
        assert.deepStrictEqual(last('gemini'), { ev: 'gemini', key: false });
        assert.ok(!fs.existsSync(path.join(stateDir, 'gemini.json')));
    });

    console.log(results.join('\n'));
    const bad = results.filter((x) => x.indexOf('FAIL') === 0).length;
    console.log(bad ? bad + ' FAILED' : 'pane: all ok');
    process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
