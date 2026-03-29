// ═══════════════════════════════════════════════════════════════════
//  CosmicAPI.cjs — Electron / Node.js port of CosmicAPI.cs
// ═══════════════════════════════════════════════════════════════════

'use strict';

const http             = require('http');
const WebSocket        = require('ws');
const WebSocketServer  = WebSocket.Server;
const { execFileSync, spawn } = require('child_process');
const { existsSync }   = require('fs');
const path             = require('path');
const EventEmitter     = require('events');

const DEFAULT_WS_PORT   = 24950;
const MAX_PORT_TRIES    = 25;
const ROBLOX_PROC_NAMES = ['RobloxPlayerBeta', 'Windows10Universal'];
const INJECTOR_NAMES    = ['Cosmic-Injector.exe', 'Injector.exe'];

function _getInjectorCandidates() {
    const appData = process.env.APPDATA || '';
    const bases = [
        process.env.COSMIC_DIR || '',
        'C:\\Cosmic',
        appData ? path.join(appData, 'Cosmic') : '',
    ].filter(Boolean);

    const seen = new Set();
    const candidates = [];
    for (const base of bases) {
        for (const name of INJECTOR_NAMES) {
            const full = path.join(base, name);
            if (!seen.has(full)) {
                seen.add(full);
                candidates.push(full);
            }
        }
    }
    return candidates;
}

function getInjectorPath() {
    for (const candidate of _getInjectorCandidates()) {
        if (existsSync(candidate)) return candidate;
    }
    return null;
}

const _emitter   = new EventEmitter();
const _clients   = new Map();
const _injecting = new Set(); // pids currently being injected, prevents duplicate spawns
let   _server    = null;
let   _wss       = null;
let   _initialized = false;
let   _wsPort = DEFAULT_WS_PORT;

function on(event, listener)  { _emitter.on(event, listener); }
function off(event, listener) { _emitter.off(event, listener); }
function isRunning()          { return _initialized; }
function clientCount()        { return _clients.size; }

function initialize() {
    if (_initialized) return;
    _initialized = true;

    let attempts = 0;
    let port = DEFAULT_WS_PORT;

    const tryListen = () => {
        // Must completely destroy the old server object on EADDRINUSE in Node.js
        if (_wss) { try { _wss.close(); } catch(e) {} }
        if (_server) { try { _server.close(); } catch(e) {} }

        _server = http.createServer();
        _wss    = new WebSocketServer({ server: _server });

        _wss.on('connection', (ws, req) => {
            const pid = parseInt(req.headers['process-id'], 10);
            if (isNaN(pid)) { ws.close(); return; }

            const client = { pid, ws, userId: 0, gameId: 0 };
            _clients.set(pid, client);
            _injecting.delete(pid); // clear in-progress lock
            console.log('[Cosmic] Module connected: PID=' + pid);
            _emitter.emit('clientConnected', pid);

            ws.on('message', (data) => _processMessage(client, data.toString('utf8')));
            ws.on('close',   () => { _clients.delete(pid); _emitter.emit('clientDisconnected', pid); });
            ws.on('error',   () => { _clients.delete(pid); _emitter.emit('clientDisconnected', pid); });
        });

        _server.on('error', (err) => {
            if (err && err.code === 'EADDRINUSE' && attempts < MAX_PORT_TRIES) {
                attempts += 1;
                port += 1;
                console.warn('[Cosmic] Port ' + (port - 1) + ' in use, retrying on ' + port + '...');
                setTimeout(tryListen, 50);
                return;
            }

            _initialized = false;
            const message = err && err.message ? err.message : String(err);
            console.error('[Cosmic] Failed to start WebSocket server: ' + message);
        });

        _server.once('listening', () => {
            _wsPort = port;
            console.log('[Cosmic] WebSocket server listening on port ' + _wsPort);
            if (_wsPort !== DEFAULT_WS_PORT) {
                console.warn('[Cosmic] Using fallback port ' + _wsPort + '. Injector must support COSMIC_WS_PORT to connect.');
            }
        });

        _server.listen(port, '127.0.0.1');
    };

    tryListen();
}

function shutdown() {
    if (!_initialized) return;
    _initialized = false;
    _wsPort = DEFAULT_WS_PORT;
    _injecting.clear();
    for (const client of _clients.values()) {
        try { client.ws.close(1000, 'Shutdown'); } catch (e) {}
    }
    _clients.clear();
    try { if (_wss)    _wss.close();    } catch (e) {}
    try { if (_server) _server.close(); } catch (e) {}
    _wss = null; _server = null;
}

/**
 * Find all running Roblox processes and inject into each one.
 * Non-blocking — fires injector in background for each PID.
 * Returns { [pid]: 'pending' | 'skipped:already_connected' | 'skipped:injection_in_progress' }
 */
function attach() {
    _ensureInit();
    const results = {};
    const pids = getRobloxProcesses();
    const injector = getInjectorPath();

    if (!injector) {
        const tried = _getInjectorCandidates().join(' | ');
        console.error('[Cosmic] Injector not found. Tried: ' + tried);
        for (const pid of pids) results[pid] = 'failed:injector_not_found';
        return results;
    }

    for (const pid of pids) {
        if (_clients.has(pid)) {
            results[pid] = 'skipped:already_connected';
            console.log('[Cosmic] PID=' + pid + ' already connected, skipping');
            continue;
        }
        if (_injecting.has(pid)) {
            results[pid] = 'skipped:injection_in_progress';
            console.log('[Cosmic] PID=' + pid + ' injection already in progress, skipping');
            continue;
        }
        _injecting.add(pid);
        results[pid] = 'pending';
        _runInjector(pid, injector);
    }
    return results;
}

/**
 * Spawn the injector for a single PID. Non-blocking, fire-and-forget.
 * Matches C# Attach(pid) behaviour — UseShellExecute=false, CreateNoWindow=true.
 */
function _runInjector(pid, injectorPath) {
    const injector = injectorPath || getInjectorPath();
    if (!injector || !existsSync(injector)) {
        const tried = _getInjectorCandidates().join(' | ');
        console.error('[Cosmic] Injector not found. Tried: ' + tried);
        _injecting.delete(pid);
        return;
    }

    console.log('[Cosmic] Spawning injector: ' + injector + ' ' + pid);

    // Using RunAsInvoker bypasses the UAC admin prompt and EACCES errors.
    // Setting cwd is CRITICAL so the injector can find its side-by-side .dll files.
    const child = spawn(injector, [String(pid)], {
        detached:    false,
        windowsHide: true,
        stdio:       'ignore',
        cwd:         path.dirname(injector),
        env: {
            ...process.env,
            __COMPAT_LAYER: 'RunAsInvoker',
            COSMIC_WS_PORT: String(_wsPort),
        },
    });

    child.on('error', (err) => {
        console.warn('[Cosmic] Injector spawn error PID=' + pid + ': ' + err.message);
        _injecting.delete(pid);
    });

    child.on('exit', (code) => {
        console.log('[Cosmic] Injector exit PID=' + pid + ' code=' + code + ' (' + getAttachStatusMessage(code) + ')');
        if (code !== 6) _injecting.delete(pid);
        setTimeout(() => _injecting.delete(pid), 10000);
    });
}

/**
 * Synchronous single-PID attach (for manual/direct calls).
 */
function attachPid(pid) {
    _ensureInit();
    const injector = getInjectorPath();
    if (!injector || !existsSync(injector)) {
        const tried = _getInjectorCandidates().join(' | ');
        throw new Error('Injector not found. Tried: ' + tried);
    }

    console.log('[Cosmic] attachPid: injecting PID=' + pid);
    try {
        execFileSync(injector, [String(pid)], {
            timeout:     30000,
            stdio:       'ignore',
            windowsHide: true,
            cwd:         path.dirname(injector),
            env: {
                ...process.env,
                __COMPAT_LAYER: 'RunAsInvoker',
                COSMIC_WS_PORT: String(_wsPort),
            },
        });
        return 6;
    } catch (err) {
        const code = (err.status != null) ? err.status : -1;
        console.warn('[Cosmic] attachPid exit code=' + code + ' (' + getAttachStatusMessage(code) + ')');
        return code;
    }
}

let _wmicAvailable = true;

/**
 * Get all running Roblox process IDs.
 * Tries wmic first (most reliable), falls back to tasklist.
 */
function getRobloxProcesses() {
    const pids = [];

    // Method 1: wmic
    if (_wmicAvailable) {
        try {
            const out = execFileSync('wmic', ['process', 'get', 'Name,ProcessId', '/FORMAT:CSV'], {
                encoding: 'utf8', windowsHide: true,
            });
            for (const line of out.split('\n')) {
                const lower = line.toLowerCase();
                for (const name of ROBLOX_PROC_NAMES) {
                    if (lower.includes(name.toLowerCase())) {
                        const parts = line.trim().split(',');
                        const pid   = parseInt(parts[parts.length - 1], 10);
                        if (!isNaN(pid)) {
                            pids.push(pid);
                        }
                    }
                }
            }
            if (pids.length > 0) return pids;
        } catch (err) {
            _wmicAvailable = false; // Never try again if it fails once (e.g. Win 11 removed wmic)
        }
    }

    // Method 2: tasklist fallback
    try {
        const out = execFileSync('tasklist', ['/FO', 'CSV', '/NH'], {
            encoding: 'utf8', windowsHide: true,
        });
        for (const line of out.split('\n')) {
            const lower = line.toLowerCase();
            for (const name of ROBLOX_PROC_NAMES) {
                if (lower.includes(name.toLowerCase())) {
                    const parts = line.split(',');
                    if (parts.length >= 2) {
                        const pid = parseInt(parts[1].replace(/[^0-9]/g, ''), 10);
                        if (!isNaN(pid)) {
                            console.log('[Cosmic] Found via tasklist: ' + name + ' PID=' + pid);
                            pids.push(pid);
                        }
                    }
                }
            }
        }
        if (pids.length === 0) console.log('[Cosmic] No Roblox processes found via tasklist');
    } catch (err) {
        console.warn('[Cosmic] tasklist failed: ' + err.message);
    }

    return pids;
}

function getClients() { _ensureInit(); return [..._clients.keys()]; }
function getWsPort()  { return _wsPort; }

function getAttachStatusMessage(exitCode) {
    switch (exitCode) {
        case  6: return 'Success';
        case -1: return 'Initialization failure';
        case  0: return 'Failed to open Roblox process';
        case  1: return 'Roblox version mismatch';
        case  2: return 'Module DLL not found or corrupt';
        case  3: return 'Memory operation failed';
        case  4: return 'PDB download failed';
        case  5: return 'Injection timeout';
        default: return 'Unknown exit code: ' + exitCode;
    }
}

function execute(script)         { _ensureInit(); _broadcast(script); }
function executePid(pid, script) { _ensureInit(); _sendTo(pid, script); }
function setMaxFps(fps)          { _sendSetting('Max-Fps', String(fps)); }
function setUnlockFps(v)         { _sendSetting('Unlock-Fps', v); }
function setAutoExecute(v)       { _sendSetting('Auto-Execute', v); }
function setConsoleRedirect(v)   { _sendSetting('Console-Redirect', v); }
function setConsoleFilter(f)     { _sendSetting('Console-Filter', f); }

function _ensureInit() {
    if (!_initialized) throw new Error('Cosmic.initialize() must be called first.');
}

function _broadcast(message) {
    for (const client of _clients.values()) {
        if (client.ws.readyState === WebSocket.OPEN) {
            try { client.ws.send(message); } catch (e) {}
        }
    }
}

function _sendTo(pid, message) {
    const client = _clients.get(pid);
    if (client && client.ws.readyState === WebSocket.OPEN) {
        try { client.ws.send(message); } catch (e) {}
    }
}

function _sendSetting(name, value) {
    _ensureInit();
    const json = (typeof value === 'boolean')
        ? '{"Name":"' + name + '","Value":' + value + '}'
        : '{"Name":"' + name + '","Value":"' + value + '"}';
    _broadcast(json);
}

function _processMessage(client, message) {
    if (!message || message[0] !== '{') return;
    try {
        const obj = JSON.parse(message);
        if ('Status' in obj && 'Message' in obj) {
            _emitter.emit('output', client.pid, obj.Status, obj.Message);
        } else if ('UserId' in obj && 'GameId' in obj) {
            client.userId = obj.UserId;
            client.gameId = obj.GameId;
            _emitter.emit('userInfo', client.pid, client.userId, client.gameId);
        }
    } catch (e) {}
}

module.exports = {
    initialize, shutdown, isRunning, clientCount,
    on, off,
    getWsPort,
    attach, attachPid, getRobloxProcesses, getClients, getAttachStatusMessage,
    execute, executePid,
    setMaxFps, setUnlockFps, setAutoExecute, setConsoleRedirect, setConsoleFilter,
};
