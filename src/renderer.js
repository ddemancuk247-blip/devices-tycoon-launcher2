const minBtn = document.getElementById('min-btn');
const closeBtn = document.getElementById('close-btn');
const actionBtn = document.getElementById('action-btn');
const statusText = document.getElementById('status-text');
const versionText = document.getElementById('version-text');
const progressFill = document.getElementById('progress-fill');
const newsList = document.getElementById('news-list');

let currentState = 'loading';
let remoteConfig = null;

minBtn.addEventListener('click', () => window.launcherAPI.minimize());
closeBtn.addEventListener('click', () => window.launcherAPI.close());

window.launcherAPI.onProgress((data) => {
  if (data.stage === 'downloading') {
    progressFill.style.width = `${data.percent}%`;
    statusText.textContent = `Завантаження: ${data.percent}% (${data.downloadedMB} / ${data.totalMB} МБ)`;
  } else if (data.stage === 'extracting') {
    progressFill.style.width = '100%';
    statusText.textContent = 'Розпакування файлів гри...';
  }
});

function renderNews(newsArray) {
  if (!newsArray || newsArray.length === 0) {
    newsList.innerHTML = '<div class="news-item"><p>Новин поки що немає.</p></div>';
    return;
  }
  newsList.innerHTML = newsArray.map(item => `
    <div class="news-item">
      <div class="news-date">${item.date}</div>
      <div class="news-title">${item.title}</div>
      <p>${item.text}</p>
    </div>
  `).join('');
}

async function init() {
  const result = await window.launcherAPI.checkStatus();

  if (!result.success) {
    statusText.textContent = `Помилка з'єднання: ${result.error}`;
    actionBtn.textContent = 'ПОВТОРИТИ';
    actionBtn.disabled = false;
    currentState = 'retry';
    return;
  }

  remoteConfig = result.remoteData;
  currentState = result.status;
  renderNews(remoteConfig.news);

  versionText.textContent = `Локальна: ${result.localVersion} | Актуальна: ${remoteConfig.version}`;
  actionBtn.disabled = false;

  if (currentState === 'install') {
    statusText.textContent = 'Гра не встановлена. Готово до завантаження.';
    actionBtn.textContent = 'ВСТАНОВИТИ';
    actionBtn.classList.remove('play-ready');
  } else if (currentState === 'update') {
    statusText.textContent = `Доступне оновлення до версії ${remoteConfig.version}!`;
    actionBtn.textContent = 'ОНОВИТИ';
    actionBtn.classList.remove('play-ready');
  } else {
    statusText.textContent = 'Клієнт оновлено та готовий до запуску.';
    progressFill.style.width = '100%';
    actionBtn.textContent = 'ГРАТИ';
    actionBtn.classList.add('play-ready');
  }
}

actionBtn.addEventListener('click', async () => {
  if (currentState === 'retry') {
    actionBtn.disabled = true;
    statusText.textContent = 'Повторна перевірка...';
    return init();
  }

  if (currentState === 'install' || currentState === 'update') {
    actionBtn.disabled = true;
    actionBtn.textContent = 'ЗАВАНТАЖЕННЯ...';
    progressFill.style.width = '0%';

    const res = await window.launcherAPI.downloadGame(remoteConfig);
    if (res.success) {
      await init();
    } else {
      statusText.textContent = res.error;
      actionBtn.textContent = 'СПРОБУВАТИ ЩЕ';
      actionBtn.disabled = false;
    }
    return;
  }

  if (currentState === 'play') {
    actionBtn.disabled = true;
    statusText.textContent = 'Перевірка цілісності файлів (SHA-256)...';

    const launchRes = await window.launcherAPI.launchGame(remoteConfig.checksums);
    if (!launchRes.success) {
      statusText.textContent = `Античіт: ${launchRes.error}`;
      actionBtn.textContent = 'ПЕРЕВСТАНОВИТИ';
      actionBtn.classList.remove('play-ready');
      actionBtn.disabled = false;
      currentState = 'install';
    } else {
      statusText.textContent = 'Запуск гри...';
    }
  }
});

init();
