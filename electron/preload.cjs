'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electron', {
    // ── Window controls ───────────────────────────────────────────
    minimize:           ()        => ipcRenderer.send('win:minimize'),
    maximize:           ()        => ipcRenderer.send('win:maximize'),
    close:              ()        => ipcRenderer.send('win:close'),
    setAlwaysOnTop:     (v)       => ipcRenderer.send('win:alwaysOnTop', v),
    setTransparent:     (v)       => ipcRenderer.send('win:transparent', v),
    setWindowTransparency: (enabled, vibrancyType) => ipcRenderer.invoke('window:setTransparency', enabled, vibrancyType),
    restartApp:         ()        => ipcRenderer.send('app:restart'),
    setTray:            (v)       => ipcRenderer.send('win:tray', v),
    setSilentLaunch:    (v)       => ipcRenderer.send('win:silentLaunch', v),
    getSilentLaunch:    ()        => ipcRenderer.invoke('win:getSilentLaunch'),

    // ── Dialogs ───────────────────────────────────────────────────
    selectDirectory:    ()        => ipcRenderer.invoke('dialog:selectDirectory'),
    selectFile:         ()        => ipcRenderer.invoke('dialog:selectFile'),
    saveFileDialog:     (name)    => ipcRenderer.invoke('dialog:saveFileDialog', name),

    // ── Filesystem ────────────────────────────────────────────────
    saveFile:           (path, data) => ipcRenderer.invoke('fs:saveFile', path, data),
    readDir:            (path)    => ipcRenderer.invoke('fs:readDir', path),
    deleteFile:         (path)    => ipcRenderer.invoke('fs:deleteFile', path),
    readFile:           (path)    => ipcRenderer.invoke('fs:readFile', path),
    openFile:           (path)    => ipcRenderer.invoke('fs:openFile', path),
    showItemInFolder:   (path)    => ipcRenderer.invoke('fs:showItemInFolder', path),

    // ── Settings ──────────────────────────────────────────────────
    saveSettings:       (settings) => ipcRenderer.invoke('settings:save', settings),
    loadSettings:       ()        => ipcRenderer.invoke('settings:load'),

    // ── Logging ───────────────────────────────────────────────────
    toggleLogToFile:    (v)       => ipcRenderer.send('log:toggle', v),
    writeLog:           (m)       => ipcRenderer.send('log:write', m),

    // ── Discord ───────────────────────────────────────────────────
    setActivity:        (tabName) => ipcRenderer.send('set-discord-activity', tabName),

    // ── Themes ───────────────────────────────────────────────────
    getCurrentThemeCSS: ()        => ipcRenderer.invoke('get-current-theme-css'),
    notifyThemeChange:  (name)    => ipcRenderer.send('theme:change', name),
    onThemeChange: (callback) => {
        const handler = (_, themeName) => callback(themeName)
        ipcRenderer.on('theme:changed', handler)
        return () => ipcRenderer.removeListener('theme:changed', handler)
    },

    // ── Deep links ────────────────────────────────────────────────
    onDeepLink: (callback) => {
        ipcRenderer.on('deeplink:add-bookmark', (_, data) => callback(data))
    },

    // ── Console window ────────────────────────────────────────────
    openConsole:        ()        => ipcRenderer.send('console:open'),
    consoleMinimize:    ()        => ipcRenderer.send('console:minimize'),
    consoleMaximize:    ()        => ipcRenderer.send('console:maximize'),
    consoleClose:       ()        => ipcRenderer.send('console:close'),
    onConsoleClear:     (cb)      => ipcRenderer.on('console:clear', cb),

    // ── Tasks ─────────────────────────────────────────────────────
    onTask: (cb) => {
        const handler = (_, data) => cb(data)
        ipcRenderer.on('task:update', handler)
        return () => ipcRenderer.removeListener('task:update', handler)
    },

    // ── Cosmic ───────────────────────────────────────────────────
    cosmicInitialize:   ()        => ipcRenderer.invoke('cosmic:initialize'),
    cosmicShutdown:     ()        => ipcRenderer.invoke('cosmic:shutdown'),
    cosmicAttach:       ()        => ipcRenderer.invoke('cosmic:attach'),
    cosmicAttachPid:    (pid)     => ipcRenderer.invoke('cosmic:attachPid', pid),
    cosmicDetach:       ()        => ipcRenderer.invoke('cosmic:detach'),
    cosmicExecute:      (script)  => ipcRenderer.invoke('cosmic:execute', script),
    cosmicExecutePid:   (pid, script) => ipcRenderer.invoke('cosmic:executePid', pid, script),
    cosmicKillPid:      (pid)     => ipcRenderer.invoke('cosmic:killPid', pid),
    cosmicIsAttached:   ()        => ipcRenderer.invoke('cosmic:isAttached'),
    cosmicStatus:       ()        => ipcRenderer.invoke('cosmic:status'),
    cosmicGetClients:   ()        => ipcRenderer.invoke('cosmic:getClients'),
    cosmicGetRobloxProcesses: ()  => ipcRenderer.invoke('cosmic:getRobloxProcesses'),
    cosmicGetAttachStatusMessage: (code) => ipcRenderer.invoke('cosmic:getAttachStatusMessage', code),
    cosmicSetMaxFps:    (fps)     => ipcRenderer.invoke('cosmic:setMaxFps', fps),
    cosmicSetUnlockFps: (v)       => ipcRenderer.invoke('cosmic:setUnlockFps', v),
    cosmicSetAutoExecute:     (v) => ipcRenderer.invoke('cosmic:setAutoExecute', v),
    cosmicSetConsoleRedirect: (v) => ipcRenderer.invoke('cosmic:setConsoleRedirect', v),
    cosmicSetConsoleFilter:   (f) => ipcRenderer.invoke('cosmic:setConsoleFilter', f),

    // Cosmic events — return a cleanup function to remove the listener
    onCosmicClientConnected: (cb) => {
        const handler = (_, pid) => cb(pid)
        ipcRenderer.on('cosmic:clientConnected', handler)
        return () => ipcRenderer.removeListener('cosmic:clientConnected', handler)
    },
    onCosmicClientDisconnected: (cb) => {
        const handler = (_, pid) => cb(pid)
        ipcRenderer.on('cosmic:clientDisconnected', handler)
        return () => ipcRenderer.removeListener('cosmic:clientDisconnected', handler)
    },
    onCosmicOutput: (cb) => {
        // cb(pid, status, message) — status: 0=print 1=warn 2=error 3=info
        const handler = (_, data) => cb(data.pid, data.status, data.message)
        ipcRenderer.on('cosmic:output', handler)
        return () => ipcRenderer.removeListener('cosmic:output', handler)
    },
    onCosmicUserInfo: (cb) => {
        // cb(pid, userId, gameId)
        const handler = (_, data) => cb(data.pid, data.userId, data.gameId)
        ipcRenderer.on('cosmic:userInfo', handler)
        return () => ipcRenderer.removeListener('cosmic:userInfo', handler)
    },
})
