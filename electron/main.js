import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, shell } from 'electron'
import { createRequire } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import DiscordRPC from 'discord-rpc'
import { Buffer } from 'buffer'
import fs from 'fs'
import process from 'process'
import { exec } from 'child_process'

process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION]', err)
})
process.on('unhandledRejection', (err) => {
    console.error('[UNHANDLED REJECTION]', err)
})

const require = createRequire(import.meta.url)
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const Cosmic = require('./CosmicAPI.cjs')

const clientId = '1480805181405925427'
DiscordRPC.register(clientId)
const rpc = new DiscordRPC.Client({ transport: 'ipc' })

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

let mainWindow = null
let tray = null
let logStream = null

// ── Cosmic event forwarding ───────────────────────────────────────

Cosmic.on('clientConnected', (pid) => {
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('cosmic:clientConnected', pid)
})

Cosmic.on('clientDisconnected', (pid) => {
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('cosmic:clientDisconnected', pid)
})

Cosmic.on('output', (pid, status, message) => {
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('cosmic:output', { pid, status, message })
      if (consoleWindow && !consoleWindow.isDestroyed())
          consoleWindow.webContents.send('cosmic:output', { pid, status, message })
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send('cosmic:userInfo', { pid, userId, gameId })
})

// ── Cosmic IPC handlers ───────────────────────────────────────────

ipcMain.handle('cosmic:initialize', () => {
    try {
        Cosmic.initialize()
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:shutdown', () => {
    try {
        Cosmic.shutdown()
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:attach', async () => {
    try {
        const results = Cosmic.attach()
        return { success: true, results }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:attachPid', async (_, pid) => {
    try {
        const exitCode = Cosmic.attachPid(pid)
        return { success: true, exitCode, message: Cosmic.getAttachStatusMessage(exitCode) }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:detach', () => {
    try {
        Cosmic.shutdown()
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:execute', (_, script) => {
    try {
        Cosmic.execute(script)
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:executePid', (_, pid, script) => {
    try {
        Cosmic.executePid(pid, script)
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:killPid', (_, pid) => {
    try {
        process.kill(pid)
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('cosmic:isAttached', () => {
    return Cosmic.clientCount() > 0
})

ipcMain.handle('cosmic:status', () => {
    return {
        running: Cosmic.isRunning(),
        wsPort: Cosmic.getWsPort ? Cosmic.getWsPort() : 24950,
        clientCount: Cosmic.clientCount(),
        clients: Cosmic.isRunning() ? Cosmic.getClients() : [],
    }
})

ipcMain.handle('cosmic:getClients', () => {
    try {
        return Cosmic.getClients()
    } catch (_) {
        return []
    }
})

ipcMain.handle('cosmic:getRobloxProcesses', () => {
    try {
        return Cosmic.getRobloxProcesses()
    } catch (_) {
        return []
    }
})

ipcMain.handle('cosmic:getAttachStatusMessage', (_, exitCode) => {
    return Cosmic.getAttachStatusMessage(exitCode)
})

ipcMain.handle('cosmic:setMaxFps', (_, fps) => {
    try { Cosmic.setMaxFps(fps); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

ipcMain.handle('cosmic:setUnlockFps', (_, enabled) => {
    try { Cosmic.setUnlockFps(enabled); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

ipcMain.handle('cosmic:setAutoExecute', (_, enabled) => {
    try { Cosmic.setAutoExecute(enabled); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

ipcMain.handle('cosmic:setConsoleRedirect', (_, enabled) => {
    try { Cosmic.setConsoleRedirect(enabled); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

ipcMain.handle('cosmic:setConsoleFilter', (_, filter) => {
    try { Cosmic.setConsoleFilter(filter); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

// ── Discord RPC ───────────────────────────────────────────────────

ipcMain.on('set-discord-activity', async (event, tabName) => {
    if (!rpc) return
    await rpc.setActivity({
        details: `Editing ${tabName || 'Untitled tab'}`,
        state: 'Synapse V3',
        largeImageKey: 'logo',
        largeImageText: 'Synapse V3',
        startTimestamp: new Date(),
        instance: false,
    })
})

rpc.login({ clientId }).catch(console.error)

// ── Theme ─────────────────────────────────────────────────────────

ipcMain.handle('get-current-theme-css', async () => {
    try {
        const settingsPath = path.join(app.getPath('userData'), 'settings.json')
        let themeId = 'hollywood-classic'
        if (fs.existsSync(settingsPath)) {
            const data = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'))
            themeId = data.selectedTheme || 'hollywood-classic'
        }
        const cssPath = path.join(__dirname, `renderer/default-themes/_prebuilt-${themeId}.css`)
        if (fs.existsSync(cssPath)) return fs.readFileSync(cssPath, 'utf-8')
    } catch (_) {}
    return null
})

// ── Settings ──────────────────────────────────────────────────────

ipcMain.handle('settings:save', async (_, settings) => {
    try {
        const settingsPath = path.join(app.getPath('userData'), 'settings.json')
        fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2))
        return { success: true }
    } catch (err) {
        return { success: false, error: err.message }
    }
})

ipcMain.handle('settings:load', async () => {
    try {
        const settingsPath = path.join(app.getPath('userData'), 'settings.json')
        if (fs.existsSync(settingsPath)) return JSON.parse(fs.readFileSync(settingsPath, 'utf-8'))
        return {}
    } catch (_) { return {} }
})

// ── Window transparency ───────────────────────────────────────────

ipcMain.handle('window:setTransparency', async (_, enabled, vibrancyType = 'dark') => {
    if (!mainWindow || mainWindow.isDestroyed()) return false
    try {
        if (enabled) {
            mainWindow.setBackgroundColor('#00000000')
            if (process.platform === 'darwin') {
                try { mainWindow.setVibrancy(vibrancyType || 'appearance-based') }
                catch (err) {
                    try { mainWindow.setVibrancy('appearance-based') } catch (_) {}
                }
            }
        } else {
            mainWindow.setBackgroundColor('#1c1917')
            if (process.platform === 'darwin') {
                try { mainWindow.setVibrancy(null) } catch (_) {}
            }
        }
        return true
    } catch (_) { return false }
})

// ── Logging ───────────────────────────────────────────────────────

function startLogFile() {
    const logPath = join(app.getPath('userData'), 'console.log')
    logStream = fs.createWriteStream(logPath, { flags: 'a' })
    logStream.write(`\n--- Session started: ${new Date().toISOString()} ---\n`)
}

function stopLogFile() {
    if (logStream) { logStream.end(); logStream = null }
}

// ── Tray ──────────────────────────────────────────────────────────

function buildTrayIcon() {
    const base = isDev ? join(__dirname, '../public/assets') : join(process.resourcesPath, 'assets')
    let icon
    try {
        icon = nativeImage.createFromPath(join(base, 'tray.png'))
        if (icon.isEmpty()) throw new Error('file not found or unreadable')
    } catch (err) {
        console.warn('[Tray] Icon load failed:', err.message)
        icon = nativeImage.createEmpty()
    }
    icon.setTemplateImage(true)
    return icon
}

function hideToTray() {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.hide()
    if (process.platform === 'darwin') app.dock.hide()
}

function showWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.show()
    mainWindow.focus()
    if (process.platform === 'darwin') app.dock.show()
}

function buildContextMenu() {
    return Menu.buildFromTemplate([
        { label: 'Show hollywood', click: () => showWindow() },
        { type: 'separator' },
        { label: 'Quit', click: () => { app.isQuitting = true; app.quit() } },
    ])
}

function createTray() {
    if (tray) return
    tray = new Tray(buildTrayIcon())
    tray.setToolTip('hollywood')
    tray.setContextMenu(buildContextMenu())
    tray.on('click', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
            if (mainWindow.isFocused()) hideToTray()
            else showWindow()
        } else {
            showWindow()
        }
    })
}

function destroyTray() {
    if (tray) { tray.destroy(); tray = null }
}

// ── Main window ───────────────────────────────────────────────────

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 900,
        height: 500,
        minWidth: 600,
        minHeight: 400,
        useContentSize: true,
        frame: false,
        transparent: false,
        backgroundColor: '#1c1917',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: join(__dirname, 'preload.cjs'),
        },
    })

    if (isDev) {
        mainWindow.loadURL('http://localhost:5173')
        mainWindow.webContents.on('did-finish-load', () => {
            mainWindow.webContents.openDevTools({ mode: 'detach' })
        })
    } else {
        mainWindow.loadFile(join(__dirname, '../dist/index.html'))
    }

    mainWindow.on('destroyed', () => { mainWindow = null })

    mainWindow.on('minimize', (e) => {
        if (tray) { e.preventDefault(); hideToTray() }
    })

    mainWindow.on('close', (e) => {
        if (app.isQuitting) return
        if (tray) { e.preventDefault(); mainWindow.hide(); if (process.platform === 'darwin') app.dock.hide(); return }
        e.preventDefault()
        const choice = dialog.showMessageBoxSync(mainWindow, {
            type: 'question',
            buttons: ['Quit', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            title: 'Quit hollywood',
            message: 'Are you sure you want to quit?',
        })
        if (choice === 0) { app.isQuitting = true; app.quit() }
    })
}

// ── Protocol / single instance ────────────────────────────────────

if (process.defaultApp) {
    if (process.argv.length >= 2)
        app.setAsDefaultProtocolClient('synx', process.execPath, [process.argv[1]])
} else {
    app.setAsDefaultProtocolClient('synx')
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
    app.quit()
} else {
    app.on('second-instance', (_event, argv) => {
        const url = argv.find(a => a.startsWith('synx://'))
        if (url) handleDeepLink(url)
        if (mainWindow) showWindow()
    })
}

function handleDeepLink(url) {
    if (!mainWindow || mainWindow.isDestroyed()) return
    try {
        const withoutScheme = url.replace(/^synx:\/\//, '')
        const slashIdx = withoutScheme.indexOf('/')
        const command = slashIdx === -1 ? withoutScheme : withoutScheme.slice(0, slashIdx)
        const payload  = slashIdx === -1 ? '' : withoutScheme.slice(slashIdx + 1)
        if (command === 'add-bookmark') {
            const data = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))
            mainWindow.webContents.send('deeplink:add-bookmark', data)
            showWindow()
        }
    } catch (_) {}
}

// ── App init ──────────────────────────────────────────────────────

function initializeAppFolders() {
    const userData = app.getPath('userData')
    for (const folder of ['themes', 'bin', 'config', 'scripts', 'logs', 'plugins']) {
        const folderPath = join(userData, folder)
        try {
            if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true })
        } catch (err) {
            console.warn(`[AppInit] Failed to create folder ${folderPath}:`, err.message)
        }
    }
}

app.whenReady().then(() => {
    initializeAppFolders()
    Cosmic.initialize()
    createWindow()
    createTray()

    app.on('open-url', (event, url) => { event.preventDefault(); handleDeepLink(url) })
    app.on('activate', () => { if (mainWindow) showWindow(); else createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

app.on('before-quit', () => {
    app.isQuitting = true
    Cosmic.shutdown()
    stopLogFile()
})

// ── Console window ────────────────────────────────────────────────

let consoleWindow = null

ipcMain.on('console:open', () => {
    if (consoleWindow && !consoleWindow.isDestroyed()) { consoleWindow.focus(); return }
    consoleWindow = new BrowserWindow({
        width: 800,
        height: 500,
        minWidth: 400,
        minHeight: 200,
        title: 'Console',
        frame: false,
        roundedCorners: false,
        backgroundColor: '#1c1917',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: join(__dirname, 'preload.cjs'),
        },
    })
    if (isDev) consoleWindow.loadURL('http://localhost:5173/?window=console')
    else consoleWindow.loadFile(join(__dirname, '../dist/Console.html'))
    consoleWindow.on('closed', () => { consoleWindow = null })
})

ipcMain.on('console:minimize', () => { if (consoleWindow && !consoleWindow.isDestroyed()) consoleWindow.minimize() })
ipcMain.on('console:maximize', () => { if (consoleWindow && !consoleWindow.isDestroyed()) consoleWindow.isMaximized() ? consoleWindow.restore() : consoleWindow.maximize() })
ipcMain.on('console:close',    () => { if (consoleWindow && !consoleWindow.isDestroyed()) consoleWindow.close() })

// ── Window controls ───────────────────────────────────────────────

ipcMain.on('win:minimize', () => { if (tray) hideToTray(); else if (mainWindow) mainWindow.minimize() })
ipcMain.on('win:maximize', () => { if (mainWindow && mainWindow.isMaximized()) mainWindow.restore(); else if (mainWindow) mainWindow.maximize() })
ipcMain.on('win:close', () => {
    if (tray) { hideToTray(); return }
    const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question', buttons: ['Quit', 'Cancel'],
        defaultId: 1, cancelId: 1,
        title: 'Quit hollywood', message: 'Are you sure you want to quit?',
    })
    if (choice === 0) { app.isQuitting = true; app.quit() }
})
ipcMain.on('win:alwaysOnTop', (_, value) => { if (mainWindow) mainWindow.setAlwaysOnTop(value) })
ipcMain.on('win:transparent', (_, value) => {
    const configPath = join(app.getPath('userData'), 'config.json')
    let config = {}
    try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')) } catch (_) {}
    config.transparentWindow = value
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))
})
ipcMain.on('win:tray', (_, value) => { if (value) createTray(); else { destroyTray(); showWindow() } })
ipcMain.on('log:toggle', (_, value) => { if (value) startLogFile(); else stopLogFile() })
ipcMain.on('log:write', (_, message) => { if (logStream) logStream.write(`[${new Date().toISOString()}] ${message}\n`) })

ipcMain.handle('win:getSilentLaunch', () => {
    const configPath = join(app.getPath('userData'), 'config.json')
    try { return JSON.parse(fs.readFileSync(configPath, 'utf8')).silentLaunch || false } catch (_) { return false }
})
ipcMain.on('win:silentLaunch', (_, value) => {
    const configPath = join(app.getPath('userData'), 'config.json')
    let config = {}
    try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')) } catch (_) {}
    config.silentLaunch = value
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))
})

// ── Dialogs & filesystem ──────────────────────────────────────────

ipcMain.handle('dialog:selectDirectory', async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })
    return result.canceled ? null : result.filePaths[0]
})
ipcMain.handle('dialog:selectFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'] })
    return result.canceled ? null : result.filePaths[0]
})
ipcMain.handle('dialog:saveFileDialog', async (_, defaultPath) => {
    const result = await dialog.showSaveDialog(mainWindow, { defaultPath })
    return result.canceled ? null : result.filePath
})
ipcMain.handle('fs:readDir', async (_, dirPath) => {
    try {
        return fs.readdirSync(dirPath, { withFileTypes: true }).map(e => ({
            name: e.name, isDir: e.isDirectory(), path: join(dirPath, e.name),
        }))
    } catch (_) { return [] }
})
ipcMain.handle('fs:deleteFile', async (_, filePath) => {
    try { fs.unlinkSync(filePath); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})
ipcMain.handle('fs:readFile', async (_, filePath) => {
    try { return fs.readFileSync(filePath, 'utf-8') } catch (_) { return null }
})
ipcMain.handle('fs:openFile', async (_, filePath) => {
    try { require('child_process').exec(`open "${filePath}"`); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})
ipcMain.handle('fs:showItemInFolder', async (_, filePath) => {
    try { shell.showItemInFolder(filePath); return { success: true } }
    catch (err) { return { success: false, error: err.message } }
})

// ── Themes ────────────────────────────────────────────────────────

ipcMain.handle('theme:getUserThemesDir', () => {
    const themesDir = join(app.getPath('userData'), 'themes')
    if (!fs.existsSync(themesDir)) fs.mkdirSync(themesDir, { recursive: true })
    return themesDir
})
ipcMain.handle('theme:listCustomThemes', async () => {
    const themesDir = join(app.getPath('userData'), 'themes')
    if (!fs.existsSync(themesDir)) return []
    try {
        const themes = []
        for (const entry of fs.readdirSync(themesDir, { withFileTypes: true })) {
            if (entry.isDirectory()) {
                const cssPath = join(themesDir, entry.name, 'theme.css')
                if (fs.existsSync(cssPath)) themes.push({ id: entry.name, name: entry.name, path: cssPath })
            }
        }
        return themes
    } catch (_) { return [] }
})
ipcMain.handle('theme:loadCustomTheme', async (_, themePath) => {
    try { return fs.readFileSync(themePath, 'utf8') } catch (_) { return null }
})
ipcMain.handle('theme:openThemesFolder', () => {
    const themesDir = join(app.getPath('userData'), 'themes')
    if (!fs.existsSync(themesDir)) fs.mkdirSync(themesDir, { recursive: true })
    shell.openPath(themesDir)
})