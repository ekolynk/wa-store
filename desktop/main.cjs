const { app, BrowserWindow, dialog, ipcMain, safeStorage } = require('electron')
const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const PORT = 3000
const GOWA_PORT = 3001
const DEVICE_ID = 'wa-store'
let gowaProcess
let serverProcess
let mainWindow
let setupWindow
let quitting = false

const userDir = app.getPath('userData')
const configPath = path.join(userDir, 'config.json')
const gowaDataDir = path.join(userDir, 'gowa-data')
const logDir = path.join(userDir, 'logs')
const logPath = path.join(logDir, 'wa-store.log')

function writeLog(message) {
  try {
    fs.mkdirSync(logDir, { recursive: true })
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8')
  } catch (error) {
    console.error('Unable to write WA Store log:', error)
  }
}

function readLogTail(maxChars = 5000) {
  try {
    return fs.readFileSync(logPath, 'utf8').slice(-maxChars)
  } catch {
    return 'Belum ada log aplikasi.'
  }
}

function readConfig() {
  try {
    const stored = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    if (!stored.encrypted) return stored
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows credential encryption is unavailable.')
    const decrypt = value => value ? safeStorage.decryptString(Buffer.from(value, 'base64')) : ''
    return {
      ...stored,
      geminiApiKey: decrypt(stored.geminiApiKey),
      adminPassword: decrypt(stored.adminPassword),
      sessionPassword: decrypt(stored.sessionPassword),
      gowaWebhookSecret: decrypt(stored.gowaWebhookSecret),
      gowaAdminPassword: decrypt(stored.gowaAdminPassword),
    }
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

function saveConfig(values) {
  const current = readConfig()
  const config = {
    geminiApiKey: String(values.geminiApiKey || '').trim(),
    adminPassword: String(values.adminPassword || '').trim(),
    sessionPassword: current.sessionPassword || randomBytes(32).toString('hex'),
    gowaWebhookSecret: current.gowaWebhookSecret || randomBytes(32).toString('hex'),
    gowaAdminUsername: current.gowaAdminUsername || `wastore_${randomBytes(6).toString('hex')}`,
    gowaAdminPassword: current.gowaAdminPassword || randomBytes(24).toString('hex'),
  }
  if (!config.geminiApiKey || config.adminPassword.length < 8) {
    throw new Error('Gemini API key dan password admin (minimal 8 karakter) wajib diisi.')
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows tidak menyediakan penyimpanan kredensial terenkripsi. WA Store tidak akan menyimpan API key dalam teks biasa.')
  }
  const encrypt = value => safeStorage.encryptString(value).toString('base64')
  const stored = {
    encrypted: true,
    gowaAdminUsername: config.gowaAdminUsername,
    geminiApiKey: encrypt(config.geminiApiKey),
    adminPassword: encrypt(config.adminPassword),
    sessionPassword: encrypt(config.sessionPassword),
    gowaWebhookSecret: encrypt(config.gowaWebhookSecret),
    gowaAdminPassword: encrypt(config.gowaAdminPassword),
  }
  fs.mkdirSync(userDir, { recursive: true })
  fs.writeFileSync(configPath, JSON.stringify(stored, null, 2), { mode: 0o600 })
  writeLog('Konfigurasi awal berhasil disimpan (nilai rahasia tidak dicatat).')
  return config
}

function resourcePath(...parts) {
  return app.isPackaged
    ? path.join(process.resourcesPath, ...parts)
    : path.join(__dirname, '..', ...parts)
}

function startChild(executable, args, options, label) {
  writeLog(`Memulai proses ${label}: ${executable} ${args.join(' ')}`)
  const child = spawn(executable, args, { ...options, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout?.on('data', chunk => writeLog(`[${label}:stdout] ${chunk.toString().trimEnd()}`))
  child.stderr?.on('data', chunk => writeLog(`[${label}:stderr] ${chunk.toString().trimEnd()}`))
  child.on('error', error => {
    writeLog(`[${label}:error] ${error.stack || error.message}`)
    if (!quitting) dialog.showErrorBox(`${label} gagal dijalankan`, error.message)
  })
  child.on('exit', (code, signal) => {
    writeLog(`[${label}:exit] code=${code ?? 'null'}, signal=${signal ?? 'none'}`)
    if (!quitting && code !== 0) {
      dialog.showErrorBox(`${label} berhenti`, `Proses berhenti (code ${code ?? 'null'}, signal ${signal ?? 'none'}).\n\nLog: ${logPath}\n\n${readLogTail(2500)}`)
    }
  })
  return child
}

async function startServices(config) {
  fs.mkdirSync(gowaDataDir, { recursive: true })
  writeLog('===== Memulai layanan WA Store =====')
  writeLog(`Mode aplikasi: ${app.isPackaged ? 'packaged' : 'development'}; platform=${process.platform}; arch=${process.arch}; Electron=${process.versions.electron}; Node=${process.versions.node}`)
  const gowaExe = resourcePath('gowa', 'whatsapp.exe')
  const serverEntry = resourcePath('app', '.output', 'server', 'index.mjs')
  writeLog(`GoWA executable exists=${fs.existsSync(gowaExe)}; server entry exists=${fs.existsSync(serverEntry)}`)
  if (!fs.existsSync(gowaExe)) throw new Error('File GoWA tidak ditemukan di dalam installer.')
  if (!fs.existsSync(serverEntry)) throw new Error('Build server WA Store tidak ditemukan.')

  const gowaEnv = {
    ...process.env,
    APP_HOST: '127.0.0.1',
    APP_PORT: String(GOWA_PORT),
    APP_BASIC_AUTH: `${config.gowaAdminUsername}:${config.gowaAdminPassword}`,
    APP_ALLOW_UNAUTHENTICATED: 'false',
    APP_STATICS_REQUIRE_AUTH: 'true',
    APP_UI_ENABLED: 'false',
    WHATSAPP_WEBHOOK_SECRET: config.gowaWebhookSecret,
    WHATSAPP_WEBHOOK_EVENTS: 'message,device.connected,device.disconnected,device.qr',
  }
  gowaProcess = startChild(gowaExe, ['rest'], { cwd: gowaDataDir, env: gowaEnv }, 'GoWA')

  const serverEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    HOST: '127.0.0.1',
    PORT: String(PORT),
    WA_STORE_DB_PATH: path.join(userDir, 'wa-store.sqlite'),
    GOOGLE_GENERATIVE_AI_API_KEY: config.geminiApiKey,
    NUXT_ADMIN_PASSWORD: config.adminPassword,
    NUXT_SESSION_PASSWORD: config.sessionPassword,
    NUXT_GOWA_BASE_URL: `http://127.0.0.1:${GOWA_PORT}`,
    NUXT_GOWA_API_KEY: '',
    NUXT_GOWA_BASIC_AUTH: Buffer.from(`${config.gowaAdminUsername}:${config.gowaAdminPassword}`).toString('base64'),
    NUXT_GOWA_DEVICE_ID: DEVICE_ID,
    NUXT_GOWA_WEBHOOK_SECRET: config.gowaWebhookSecret,
  }
  serverProcess = startChild(process.execPath, [serverEntry], { cwd: userDir, env: serverEnv }, 'WA Store server')
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    if (serverProcess?.exitCode !== null && serverProcess?.exitCode !== undefined) {
      throw new Error(`Server WA Store berhenti sebelum siap (exit code ${serverProcess.exitCode}).\n\nLog: ${logPath}\n\n${readLogTail(4000)}`)
    }
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/api/whatsapp/status`)
      if (response.ok) {
        writeLog('Server WA Store siap menerima koneksi.')
        return
      }
      writeLog(`Pemeriksaan server mengembalikan HTTP ${response.status}.`)
    } catch (error) {
      if (i === 0 || i % 10 === 9) writeLog(`Menunggu server: ${error.message}`)
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw new Error(`WA Store tidak merespons setelah 60 detik. Log: ${logPath}\n\n${readLogTail(4000)}`)
}

function openMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    title: 'WA Store',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  })
  mainWindow.loadURL(`http://127.0.0.1:${PORT}/admin`)
  mainWindow.on('closed', () => { mainWindow = null })
}

function openSetupWindow(config = {}) {
  setupWindow = new BrowserWindow({
    width: 620,
    height: 760,
    resizable: false,
    title: 'Pengaturan awal WA Store',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  setupWindow.loadFile(path.join(__dirname, 'setup.html'))
  setupWindow.webContents.once('did-finish-load', () => {
    setupWindow.webContents.send('setup:initial', {
      geminiApiKey: config.geminiApiKey || '',
      adminPassword: config.adminPassword || '',
    })
  })
  setupWindow.on('closed', () => { setupWindow = null })
}

function stopChildren() {
  for (const child of [serverProcess, gowaProcess]) {
    if (child && !child.killed) child.kill()
  }
  serverProcess = undefined
  gowaProcess = undefined
}

ipcMain.handle('setup:save', async (_event, values) => {
  try {
    const config = saveConfig(values)
    await startServices(config)
    await waitForServer()
    if (setupWindow) setupWindow.close()
    openMainWindow()
    return { ok: true }
  } catch (error) {
    writeLog(`[setup:failure] ${error.stack || error.message}`)
    stopChildren()
    dialog.showErrorBox('WA Store belum bisa dijalankan', error.message)
    return { ok: false, error: error.message }
  }
})

app.whenReady().then(async () => {
  try {
    const config = readConfig()
    if (config.geminiApiKey && config.adminPassword) {
      await startServices(config)
      await waitForServer()
      openMainWindow()
    } else {
      openSetupWindow(config)
    }
  } catch (error) {
    writeLog(`[startup:failure] ${error.stack || error.message}`)
    stopChildren()
    dialog.showErrorBox('WA Store belum bisa dijalankan', error.message)
    openSetupWindow({})
  }
})

app.on('before-quit', () => {
  quitting = true
  writeLog('Aplikasi ditutup; menghentikan layanan.')
  stopChildren()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
