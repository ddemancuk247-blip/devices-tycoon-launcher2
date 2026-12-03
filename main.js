const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');

const VERSION_URL = 'https://raw.githubusercontent.com/ddemancuk247-blip/devices-tycoon-launcher/main/version.json';

const BASE_DIR = process.env.PORTABLE_EXECUTABLE_DIR || __dirname;
const GAME_DIR = path.join(BASE_DIR, 'game');
const LOCAL_VERSION_FILE = path.join(GAME_DIR, 'local_version.json');
const TEMP_ZIP = path.join(BASE_DIR, 'game_update.zip');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 550,
    frame: false,
    resizable: false,
    backgroundColor: '#0f111a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('window-minimize', () => mainWindow.minimize());
ipcMain.on('window-close', () => mainWindow.close());

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'DevicesTycoonLauncher' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetchUrl(res.headers.location));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP помилка: ${res.statusCode}`));
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

ipcMain.handle('check-status', async () => {
  try {
    const rawData = await fetchUrl(VERSION_URL);
    const remoteData = JSON.parse(rawData);

    let localVersion = null;
    if (fs.existsSync(LOCAL_VERSION_FILE)) {
      const localData = JSON.parse(fs.readFileSync(LOCAL_VERSION_FILE, 'utf-8'));
      localVersion = localData.version;
    }

    const exeExists = fs.existsSync(path.join(GAME_DIR, 'DevicesTycoon.exe'));

    let status = 'play';
    if (!localVersion || !exeExists) {
      status = 'install';
    } else if (localVersion !== remoteData.version) {
      status = 'update';
    }

    return {
      success: true,
      status,
      localVersion: localVersion || 'Не встановлено',
      remoteData
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('download-game', async (event, remoteData) => {
  return new Promise((resolve) => {
    const downloadFile = (url) => {
      https.get(url, { headers: { 'User-Agent': 'DevicesTycoonLauncher' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return downloadFile(res.headers.location);
        }

        if (res.statusCode !== 200) {
          return resolve({ success: false, error: `Помилка завантаження: ${res.statusCode}` });
        }

        const totalBytes = parseInt(res.headers['content-length'], 10) || 0;
        let downloadedBytes = 0;

        const fileStream = fs.createWriteStream(TEMP_ZIP);

        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          fileStream.write(chunk);

          if (totalBytes > 0) {
            const percent = Math.round((downloadedBytes / totalBytes) * 100);
            const downloadedMB = (downloadedBytes / (1024 * 1024)).toFixed(1);
            const totalMB = (totalBytes / (1024 * 1024)).toFixed(1);
            mainWindow.webContents.send('download-progress', {
              percent,
              downloadedMB,
              totalMB,
              stage: 'downloading'
            });
          }
        });

        res.on('end', () => {
          fileStream.end();
          fileStream.on('finish', () => {
            try {
              mainWindow.webContents.send('download-progress', { stage: 'extracting' });

              if (!fs.existsSync(GAME_DIR)) {
                fs.mkdirSync(GAME_DIR, { recursive: true });
              }

              const zip = new AdmZip(TEMP_ZIP);
              zip.extractAllTo(GAME_DIR, true);

              fs.unlinkSync(TEMP_ZIP);

              fs.writeFileSync(
                LOCAL_VERSION_FILE,
                JSON.stringify({ version: remoteData.version }, null, 2)
              );

              resolve({ success: true });
            } catch (err) {
              resolve({ success: false, error: 'Помилка розпакування: ' + err.message });
            }
          });
        });
      }).on('error', (err) => {
        resolve({ success: false, error: err.message });
      });
    };

    downloadFile(remoteData.downloadUrl);
  });
});

function getFileHash(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', data => hash.update(data));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

ipcMain.handle('launch-game', async (event, checksums) => {
  try {
    if (checksums) {
      for (const [relativePath, expectedHash] of Object.entries(checksums)) {
        const fullPath = path.join(GAME_DIR, relativePath);
        if (!fs.existsSync(fullPath)) {
          return { success: false, error: `Відсутній файл: ${relativePath}` };
        }
        const actualHash = await getFileHash(fullPath);
        if (actualHash !== expectedHash.toLowerCase()) {
          return { success: false, error: `Файл пошкоджено або змінено: ${relativePath}` };
        }
      }
    }

    const exePath = path.join(GAME_DIR, 'DevicesTycoon.exe');
    if (!fs.existsSync(exePath)) {
      return { success: false, error: 'Виконуваний файл гри не знайдено!' };
    }

    const child = spawn(exePath, [], {
      cwd: GAME_DIR,
      detached: true,
      stdio: 'ignore'
    });
    child.unref();

    setTimeout(() => app.quit(), 1000);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});
