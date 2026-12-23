const { app, BrowserWindow, shell } = require('electron')
const http = require('http')
const fs = require('fs')
const path = require('path')

const DIST_DIR = path.join(__dirname, '..', 'dist')

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

let server = null

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const httpServer = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0]
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '')
      let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath)

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html')
      }

      const ext = path.extname(filePath).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' })
      fs.createReadStream(filePath).pipe(res)
    })

    const tryListen = (port) => {
      httpServer.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && port === 5173) {
          tryListen(5174)
        } else {
          reject(err)
        }
      })
      httpServer.listen(port, 'localhost', () => {
        resolve({ httpServer, port })
      })
    }

    tryListen(5173)
  })
}

async function createWindow() {
  const { httpServer, port } = await startStaticServer()
  server = httpServer

  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'QR Patrol',
    icon: path.join(DIST_DIR, 'icons', 'icon-512.png'),
    backgroundColor: '#0B1220',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      zoomFactor: 0.8,
    },
  })

  win.maximize()

  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(0.8)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  await win.loadURL(`http://localhost:${port}/`)
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (server) server.close()
  if (process.platform !== 'darwin') app.quit()
})
