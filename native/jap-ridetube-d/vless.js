'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
// Converts supported proxy share URIs to an Xray-core client config. Never log the URI or generated config.
const url = require('url');

function one(q, key, required) {
    const v = q[key];
    if (Array.isArray(v)) throw new Error('duplicate ' + key);
    if ((v === undefined || v === '') && required) throw new Error('missing ' + key);
    return v === undefined ? '' : String(v);
}
function parseRangeList(value, key) {
    if (!Array.isArray(value) || !value.length) throw new Error('invalid ' + key);
    return value.map(function (v) {
        v = String(v);
        if (!/^\d+(?:-\d+)?$/.test(v)) throw new Error('invalid ' + key);
        const p = v.split('-').map(Number);
        if (p[0] < 1 || (p.length === 2 && p[1] < p[0]) || p[p.length - 1] > 16384) throw new Error('invalid ' + key);
        return v;
    });
}
function parseRangeListAllowZero(value, key) {
    if (!Array.isArray(value) || !value.length) throw new Error('invalid ' + key);
    return value.map(function (v) {
        v = String(v);
        if (!/^\d+(?:-\d+)?$/.test(v)) throw new Error('invalid ' + key);
        const p = v.split('-').map(Number);
        if (p[0] < 0 || p[p.length - 1] > 10000 || (p.length === 2 && p[1] < p[0])) throw new Error('invalid ' + key);
        return v;
    });
}
function parseFragment(raw) {
    if (!raw) return null;
    let fm;
    try { fm = JSON.parse(raw); } catch (e) { throw new Error('invalid fm JSON'); }
    if (!fm || !fm.tcp || !Array.isArray(fm.tcp) || fm.tcp.length !== 1) throw new Error('unsupported fm format');
    const f = fm.tcp[0], settings = f && (f.settings || f);
    if (!settings || f.type !== 'fragment' || settings.packets !== 'tlshello') throw new Error('unsupported fm fragment');
    return { tcp: [{ type: 'fragment', settings: { packets: 'tlshello', lengths: parseRangeList(settings.lengths, 'fm lengths'), delays: parseRangeListAllowZero(settings.delays, 'fm delays') } }] };
}
const XHTTP_EXTRA_KEYS = [
    'xPaddingBytes', 'xPaddingObfsMode', 'xPaddingKey', 'xPaddingHeader', 'xPaddingPlacement', 'xPaddingMethod',
    'uplinkHTTPMethod', 'sessionIDPlacement', 'sessionIDKey', 'sessionIDTable', 'sessionIDLength',
    'seqPlacement', 'seqKey', 'uplinkDataPlacement', 'uplinkDataKey', 'uplinkChunkSize',
    'noGRPCHeader', 'noSSEHeader', 'scMaxEachPostBytes', 'scMaxConcurrentPosts', 'scMinPostsIntervalMs', 'scMaxBufferedPosts',
    'scStreamUpServerSecs', 'serverMaxHeaderBytes', 'xmux', 'downloadSettings', 'h2Params'
];
function parseXhttpExtra(raw) {
    if (!raw) return null;
    if (raw.length > 4096) throw new Error('XHTTP extra is too large');
    let value;
    try { value = JSON.parse(raw); } catch (e) { throw new Error('invalid XHTTP extra JSON'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('XHTTP extra must be a JSON object');
    Object.keys(value).forEach(function (key) {
        if (XHTTP_EXTRA_KEYS.indexOf(key) < 0) throw new Error('unsupported XHTTP extra field: ' + key);
    });
    return value;
}
function serverParts(u, defaultPort) {
    if (!u.hostname || (!u.port && !defaultPort) || (u.pathname && u.pathname !== '/')) throw new Error('expected a profile with host:port');
    const port = Number(u.port || defaultPort);
    if (!(port > 0 && port < 65536)) throw new Error('invalid server port');
    return { address: u.hostname, port: port };
}
function parseVless(uri, u) {
    const server = serverParts(u);
    const uuid = decodeURIComponent(u.auth || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) throw new Error('invalid VLESS UUID');
    const q = u.query || {};
    if (one(q, 'encryption', true) !== 'none') throw new Error('only encryption=none is supported');
    if (one(q, 'security', true) !== 'reality') throw new Error('only REALITY security is supported');
    let network = one(q, 'type', false) || 'tcp';
    if (network === 'splithttp') network = 'xhttp';
    if (['tcp', 'grpc', 'xhttp'].indexOf(network) < 0) throw new Error('supported VLESS transports are TCP, gRPC and XHTTP');
    const flow = one(q, 'flow', false);
    if (network === 'tcp' && flow !== 'xtls-rprx-vision') throw new Error('TCP REALITY requires flow=xtls-rprx-vision');
    if (network !== 'tcp' && flow) throw new Error('VLESS flow is supported only over TCP');
    const serverName = one(q, 'sni', true);
    const publicKey = one(q, 'pbk', true);
    const shortId = one(q, 'sid', true);
    const fingerprint = one(q, 'fp', true);
    const spiderX = one(q, 'spx', false);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(publicKey) || !/^[A-Fa-f0-9]{0,32}$/.test(shortId)) throw new Error('invalid REALITY key or short ID');
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(fingerprint)) throw new Error('invalid uTLS fingerprint');
    const profile = {
        protocol: 'vless', network: network, address: server.address, port: server.port, id: uuid,
        flow: flow, serverName: serverName, publicKey: publicKey, shortId: shortId,
        fingerprint: fingerprint, spiderX: spiderX
    };
    if (network === 'tcp') profile.finalmask = parseFragment(one(q, 'fm', false));
    if (network === 'grpc') {
        const mode = one(q, 'mode', false) || 'gun';
        if (mode !== 'gun' && mode !== 'multi') throw new Error('unsupported gRPC mode');
        profile.grpc = { serviceName: one(q, 'serviceName', false), authority: one(q, 'authority', false), multiMode: mode === 'multi' };
    }
    if (network === 'xhttp') {
        const mode = one(q, 'mode', false) || 'auto';
        if (['auto', 'packet-up', 'stream-up', 'stream-one'].indexOf(mode) < 0) throw new Error('unsupported XHTTP mode');
        profile.xhttp = { path: one(q, 'path', false) || '/', host: one(q, 'host', false), mode: mode, extra: parseXhttpExtra(one(q, 'extra', false)) };
    }
    return profile;
}
function parseHysteria2(uri, u) {
    const server = serverParts(u, 443);
    let auth;
    try { auth = decodeURIComponent(u.auth || ''); } catch (e) { throw new Error('invalid Hysteria 2 password encoding'); }
    if (!auth || auth.length > 1024) throw new Error('Hysteria 2 password is missing or too long');
    const q = u.query || {};
    const serverName = one(q, 'sni', false) || server.address;
    const alpn = one(q, 'alpn', false) || 'h3';
    const protocols = alpn.split(',').map((x) => x.trim()).filter(Boolean);
    if (!protocols.length || protocols.indexOf('h3') < 0 || protocols.length > 8) throw new Error('Hysteria 2 requires ALPN h3');
    if (one(q, 'insecure', false) === '1' || one(q, 'insecure', false) === 'true') throw new Error('Hysteria 2 insecure TLS is not supported');
    const unsupported = ['obfs', 'obfs-password', 'pinSHA256', 'peer'];
    unsupported.forEach((key) => { if (one(q, key, false)) throw new Error('Hysteria 2 option is not supported: ' + key); });
    return { protocol: 'hysteria2', network: 'hysteria', address: server.address, port: server.port, auth: auth, serverName: serverName, alpn: protocols };
}
function parseUri(uri) {
    if (typeof uri !== 'string' || uri.length > 8192 || /[\x00-\x20\x7f]/.test(uri)) throw new Error('invalid proxy URI');
    let u;
    try { u = url.parse(uri, true); } catch (e) { throw new Error('invalid proxy URI'); }
    if (u.protocol === 'vless:') return parseVless(uri, u);
    if (u.protocol === 'hysteria2:' || u.protocol === 'hy2:') return parseHysteria2(uri, u);
    throw new Error('supported profiles start with vless://, hysteria2:// or hy2://');
}
function inbound(socksPort) {
    socksPort = socksPort || 10808;
    if (!(socksPort > 0 && socksPort < 65536)) throw new Error('invalid SOCKS port');
    return {
        listen: '127.0.0.1', port: socksPort, protocol: 'socks',
        settings: { auth: 'noauth', udp: false }, tag: 'ridetube-socks'
    };
}
function makeConfig(profile, socksPort) {
    if (!profile || !profile.address) throw new Error('profile required');
    const protocol = profile.protocol || 'vless';   // profiles created before the Xray import feature have no protocol field
    const config = { log: { loglevel: 'warning' }, inbounds: [inbound(socksPort)], outbounds: [] };
    if (protocol === 'hysteria2') {
        config.outbounds.push({
            protocol: 'hysteria', tag: 'ridetube-hysteria2',
            settings: { version: 2, address: profile.address, port: profile.port },
            streamSettings: {
                network: 'hysteria', security: 'tls',
                tlsSettings: { serverName: profile.serverName, alpn: profile.alpn },
                hysteriaSettings: { version: 2, auth: profile.auth }
            }
        });
        return config;
    }
    if (protocol !== 'vless') throw new Error('unsupported proxy protocol');
    const reality = { serverName: profile.serverName, fingerprint: profile.fingerprint, publicKey: profile.publicKey, shortId: profile.shortId };
    if (profile.spiderX) reality.spiderX = profile.spiderX;
    const stream = { network: profile.network || 'tcp', security: 'reality', realitySettings: reality };
    if (profile.flow) {
        config.outbounds.push({
            protocol: 'vless', tag: 'ridetube-vless',
            settings: { vnext: [{ address: profile.address, port: profile.port, users: [{ id: profile.id, encryption: 'none', flow: profile.flow }] }] },
            streamSettings: stream
        });
    } else {
        config.outbounds.push({
            protocol: 'vless', tag: 'ridetube-vless',
            settings: { vnext: [{ address: profile.address, port: profile.port, users: [{ id: profile.id, encryption: 'none' }] }] },
            streamSettings: stream
        });
    }
    const outbound = config.outbounds[0];
    if (profile.network === 'grpc') {
        outbound.streamSettings.grpcSettings = { serviceName: profile.grpc.serviceName, multiMode: profile.grpc.multiMode };
        if (profile.grpc.authority) outbound.streamSettings.grpcSettings.authority = profile.grpc.authority;
    } else if (profile.network === 'xhttp') {
        outbound.streamSettings.xhttpSettings = { path: profile.xhttp.path, mode: profile.xhttp.mode };
        if (profile.xhttp.host) outbound.streamSettings.xhttpSettings.host = profile.xhttp.host;
        if (profile.xhttp.extra) outbound.streamSettings.xhttpSettings.extra = profile.xhttp.extra;
    } else if (profile.finalmask) outbound.streamSettings.finalmask = profile.finalmask;
    return config;
}
function fromUri(uri, socksPort) { return makeConfig(parseUri(uri), socksPort); }
module.exports = { parseUri: parseUri, makeConfig: makeConfig, fromUri: fromUri };
