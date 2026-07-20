// ---------- Состояние ----------

const DIFFICULTY_KEYS = ['easy', 'medium', 'hard', 'superhard'];
const DIFFICULTY_THEME_CLASS = ['theme-easy', 'theme-medium', 'theme-hard', 'theme-superhard'];

let profiles = [];
let activeProfile = '';
let difficulty = 1;
let roundState = 'notStarted'; // notStarted | running | finished
let roundDurationSeconds = 60;
let remainingSeconds = 60;
let score = 0;
let highScores = { easy: 0, medium: 0, hard: 0, superhard: 0 };
let correctAnswer = 0;
let lastA = 0;
let lastB = 0;
let lastOp = '+';
let wrongAttempts = 0;
let newRecordThisRound = false;
let roundTimerId = null;
let nextExampleTimerId = null;

let profileModalMode = 'create';
let profileModalTaken = [];

// ---------- Хранилище (localStorage вместо файлов) ----------

function loadProfileNames() {
    const raw = localStorage.getItem('mathapp_profiles');
    let names = raw ? JSON.parse(raw) : [];
    if (names.length === 0) {
        names = ['Игрок 1'];
    }
    return names;
}

function saveProfileNames() {
    localStorage.setItem('mathapp_profiles', JSON.stringify(profiles));
}

function profileStorageKey(name) {
    return `mathapp_profile_${name}`;
}

function loadProfileData(name) {
    const defaults = { easy: 0, medium: 0, hard: 0, superhard: 0, difficulty: 1, duration: 60, learningMode: false };
    const raw = localStorage.getItem(profileStorageKey(name));
    if (!raw) {
        return defaults;
    }
    return Object.assign(defaults, JSON.parse(raw));
}

function saveProfileData(name, data) {
    localStorage.setItem(profileStorageKey(name), JSON.stringify(data));
}

// ---------- Утилиты интерфейса ----------

function show(id) {
    document.getElementById(id).classList.remove('hidden');
}

function hide(id) {
    document.getElementById(id).classList.add('hidden');
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function setControlsEnabled(options) {
    document.getElementById('profileSelect').disabled = !options.profile;
    document.getElementById('newProfileBtn').disabled = !options.profile;
    document.getElementById('renameProfileBtn').disabled = !options.profile;
    document.getElementById('difficultySelect').disabled = !options.difficulty;
    document.getElementById('durationSelect').disabled = !options.duration;
    document.getElementById('answerInput').disabled = !options.answer;
    document.getElementById('checkBtn').disabled = !options.check;
}

// ---------- Профили ----------

function refreshProfileSelect() {
    const select = document.getElementById('profileSelect');
    select.innerHTML = '';
    for (const name of profiles) {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        select.appendChild(option);
    }
}

function selectProfile(name) {
    document.getElementById('profileSelect').value = name;
    loadProfileSettings(name);
}

function loadProfileSettings(name) {
    activeProfile = name;
    const data = loadProfileData(name);

    highScores = { easy: data.easy, medium: data.medium, hard: data.hard, superhard: data.superhard };

    difficulty = data.difficulty;
    document.getElementById('difficultySelect').value = String(difficulty);

    roundDurationSeconds = data.duration;
    document.getElementById('durationSelect').value = String(roundDurationSeconds);

    document.getElementById('learningModeCheckbox').checked = data.learningMode;

    // Установка .value у <select> НЕ вызывает событие change (в отличие от WPF,
    // где SelectionChanged срабатывает при программной смене значения) —
    // поэтому обновляем тему и текст рекорда явно, а не полагаясь на обработчик.
    applyDifficultyTheme();
    updateHighScoreText();

    localStorage.setItem('mathapp_active_profile', name);
}

function newProfile() {
    openProfileModal('Новый профиль', '', profiles);
}

function renameProfile() {
    const taken = profiles.filter(name => name !== activeProfile);
    openProfileModal('Переименовать профиль', activeProfile, taken);
}

function openProfileModal(title, initialName, takenNames) {
    document.getElementById('profileModalTitle').textContent = title;
    profileModalMode = title === 'Новый профиль' ? 'create' : 'rename';
    profileModalTaken = takenNames;

    const input = document.getElementById('profileNameInput');
    input.value = initialName;
    hide('profileModalError');

    show('profileModal');
    input.focus();
    input.select();
}

function closeProfileModal() {
    hide('profileModal');
}

function confirmProfileModal() {
    const name = document.getElementById('profileNameInput').value.trim();
    const errorEl = document.getElementById('profileModalError');

    if (name.length === 0) {
        errorEl.textContent = 'Введите имя';
        show('profileModalError');
        return;
    }

    if (profileModalTaken.includes(name)) {
        errorEl.textContent = 'Такое имя уже есть';
        show('profileModalError');
        return;
    }

    if (profileModalMode === 'create') {
        profiles.push(name);
        saveProfileNames();
        refreshProfileSelect();
        selectProfile(name);
    } else {
        renameActiveProfile(name);
    }

    closeProfileModal();
}

function renameActiveProfile(newName) {
    const oldName = activeProfile;
    const index = profiles.indexOf(oldName);
    if (index < 0) {
        return;
    }

    const data = loadProfileData(oldName);
    localStorage.removeItem(profileStorageKey(oldName));
    saveProfileData(newName, data);

    profiles[index] = newName;
    saveProfileNames();
    refreshProfileSelect();
    selectProfile(newName);
}

// ---------- Тема по уровню сложности ----------

function applyDifficultyTheme() {
    document.body.className = DIFFICULTY_THEME_CLASS[difficulty];
}

function updateHighScoreText() {
    document.getElementById('highScoreText').textContent = `Рекорд: ${highScores[DIFFICULTY_KEYS[difficulty]]}`;
}

// ---------- Таймер и состояния раунда ----------

function updateTimerText() {
    document.getElementById('timerText').textContent = roundDurationSeconds === 0
        ? 'Время: не ограничено'
        : `Время: ${remainingSeconds} сек`;
}

function showNotStartedState() {
    roundState = 'notStarted';
    setControlsEnabled({ profile: true, difficulty: true, duration: true, answer: false, check: false });

    document.getElementById('startBtn').textContent = 'Начать';
    show('startBtn');
    hide('endRoundBtn');

    document.getElementById('exampleText').textContent = 'Нажми «Начать», чтобы играть';
    document.getElementById('feedbackText').textContent = '';
    hideSquareHint();

    remainingSeconds = roundDurationSeconds;
    updateTimerText();
    document.getElementById('scoreText').textContent = 'Счёт: 0';
}

function startRound() {
    roundState = 'running';
    score = 0;
    newRecordThisRound = false;

    document.getElementById('scoreText').textContent = 'Счёт: 0';
    remainingSeconds = roundDurationSeconds;
    updateTimerText();
    document.getElementById('feedbackText').textContent = '';

    setControlsEnabled({ profile: false, difficulty: false, duration: false, answer: true, check: true });

    if (roundDurationSeconds === 0) {
        hide('startBtn');
        show('endRoundBtn');
    } else {
        roundTimerId = setInterval(roundTick, 1000);
    }

    generateExample();
    document.getElementById('answerInput').focus();
}

function roundTick() {
    remainingSeconds--;
    updateTimerText();
    if (remainingSeconds <= 0) {
        endRound();
    }
}

function endRound() {
    roundState = 'finished';
    clearInterval(roundTimerId);
    clearTimeout(nextExampleTimerId);

    setControlsEnabled({ profile: true, difficulty: true, duration: true, answer: false, check: false });

    document.getElementById('startBtn').textContent = 'Играть снова';
    show('startBtn');
    hide('endRoundBtn');

    document.getElementById('exampleText').textContent = 'Раунд завершён!';
    hideSquareHint();

    const feedback = document.getElementById('feedbackText');
    if (newRecordThisRound) {
        feedback.style.color = 'var(--positive)';
        feedback.textContent = `Новый рекорд! Счёт: ${score}`;
        playFireworks();
    } else {
        feedback.style.color = '';
        feedback.textContent = `Финальный счёт: ${score}`;
    }
}

// ---------- Генерация примеров ----------

function generateExample() {
    let operators;
    if (difficulty === 0) {
        operators = ['+', '-'];
    } else if (difficulty === 1) {
        operators = ['+', '-', '*'];
    } else {
        operators = ['+', '-', '*', '/'];
    }

    const op = operators[randInt(0, operators.length - 1)];
    const factorMax = difficulty === 3 ? 20 : 12;

    let a, b;

    if (op === '+' || op === '-') {
        const max = [10, 20, 50, 100][difficulty];
        a = randInt(1, max);
        b = randInt(1, max);

        if (op === '-' && b > a) {
            [a, b] = [b, a];
        }

        correctAnswer = op === '+' ? a + b : a - b;
    } else if (op === '*') {
        a = randInt(2, factorMax);
        b = randInt(2, factorMax);
        correctAnswer = a * b;
    } else {
        b = randInt(2, factorMax);
        const quotient = randInt(2, factorMax);
        a = b * quotient;
        correctAnswer = quotient;
    }

    lastA = a;
    lastB = b;
    lastOp = op;
    wrongAttempts = 0;

    document.getElementById('exampleText').textContent = `${a} ${op} ${b} =`;
    document.getElementById('answerInput').value = '';
    document.getElementById('feedbackText').textContent = '';
    hideSquareHint();
}

// ---------- Проверка ответа ----------

function submitAnswer() {
    if (roundState !== 'running') {
        return;
    }

    const raw = document.getElementById('answerInput').value.trim();
    const feedback = document.getElementById('feedbackText');

    // /^-?\d+$/ — это аналог int.TryParse: проверяем ДО разбора, а не ловим исключение.
    if (!/^-?\d+$/.test(raw)) {
        feedback.style.color = 'var(--negative)';
        feedback.textContent = 'Введи число';
        return;
    }

    const answer = parseInt(raw, 10);

    if (answer === correctAnswer) {
        score++;
        document.getElementById('scoreText').textContent = `Счёт: ${score}`;
        updateHighScoreIfNeeded();

        feedback.style.color = 'var(--positive)';
        feedback.textContent = 'Верно!';
        document.getElementById('checkBtn').disabled = true;

        nextExampleTimerId = setTimeout(() => {
            if (roundState !== 'running') {
                return;
            }
            document.getElementById('checkBtn').disabled = false;
            generateExample();
        }, 1000);
    } else {
        wrongAttempts++;
        score = 0;
        document.getElementById('scoreText').textContent = 'Счёт: 0';
        feedback.style.color = 'var(--negative)';

        if (document.getElementById('learningModeCheckbox').checked && wrongAttempts >= 2) {
            feedback.textContent = buildExplanation();
            showSquareHint();
        } else {
            feedback.textContent = 'Неверно, попробуй ещё раз';
            hideSquareHint();
        }

        document.getElementById('answerInput').value = '';
    }
}

function updateHighScoreIfNeeded() {
    const key = DIFFICULTY_KEYS[difficulty];
    if (score > highScores[key]) {
        highScores[key] = score;
        updateHighScoreText();

        const data = loadProfileData(activeProfile);
        data[key] = score;
        saveProfileData(activeProfile, data);

        newRecordThisRound = true;
        playRecordAnimation();
    }
}

function playRecordAnimation() {
    const el = document.getElementById('highScoreText');
    el.classList.remove('record-pop');
    void el.offsetWidth; // форсируем перерасчёт стилей, чтобы анимация перезапустилась
    el.classList.add('record-pop');
}

// ---------- Режим обучения: текстовые объяснения ----------

function buildExplanation() {
    switch (lastOp) {
        case '+':
            return `У тебя ${lastA} синих квадратиков и ${lastB} оранжевых. Посчитай их все по одному, начиная с синих.`;
        case '-':
            return `Было ${lastA} квадратиков. Серым закрашено ${lastB} — их убираем. Посчитай, сколько синих осталось.`;
        case '*':
            return `Перед тобой ${lastB} групп(ы) по ${lastA} квадратиков в каждой. Посчитай, сколько квадратиков всего.`;
        case '/':
            return `${lastA} квадратиков разложили на группы по ${lastB} в каждой. Посчитай, сколько получилось групп.`;
        default:
            return '';
    }
}

// ---------- Режим обучения: квадратики ----------

function getSquareSize(totalCount) {
    if (totalCount <= 30) return 18;
    if (totalCount <= 60) return 13;
    if (totalCount <= 100) return 10;
    return 8;
}

function createSquare(color, size) {
    const el = document.createElement('div');
    el.className = 'hint-square';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.margin = `${size <= 10 ? 1 : 2}px`;
    el.style.background = color;
    el.style.borderRadius = `${size / 6}px`;
    return el;
}

function buildAdditionVisual(a, b) {
    const size = getSquareSize(a + b);
    const wrap = document.createElement('div');
    wrap.className = 'hint-wrap';
    for (let i = 0; i < a; i++) wrap.appendChild(createSquare('#4682B4', size));
    for (let i = 0; i < b; i++) wrap.appendChild(createSquare('#FFA500', size));
    return wrap;
}

function buildSubtractionVisual(removedCount, remainingCount) {
    const size = getSquareSize(removedCount + remainingCount);
    const wrap = document.createElement('div');
    wrap.className = 'hint-wrap';
    for (let i = 0; i < remainingCount; i++) wrap.appendChild(createSquare('#4682B4', size));
    for (let i = 0; i < removedCount; i++) wrap.appendChild(createSquare('#D3D3D3', size));
    return wrap;
}

function buildGroupedVisual(groupSize, groupCount, color) {
    const size = getSquareSize(groupSize * groupCount);
    const outer = document.createElement('div');
    outer.className = 'hint-wrap';

    for (let g = 0; g < groupCount; g++) {
        const box = document.createElement('div');
        box.className = 'hint-group';
        for (let i = 0; i < groupSize; i++) box.appendChild(createSquare(color, size));
        outer.appendChild(box);
    }

    return outer;
}

function showSquareHint() {
    const container = document.getElementById('hintContainer');
    container.innerHTML = '';

    let visual;
    if (lastOp === '+') visual = buildAdditionVisual(lastA, lastB);
    else if (lastOp === '-') visual = buildSubtractionVisual(lastB, correctAnswer);
    else if (lastOp === '*') visual = buildGroupedVisual(lastA, lastB, '#9370DB');
    else visual = buildGroupedVisual(lastB, correctAnswer, '#008080');

    container.appendChild(visual);
    show('hintContainer');
}

function hideSquareHint() {
    const container = document.getElementById('hintContainer');
    container.innerHTML = '';
    hide('hintContainer');
}

// ---------- Салют ----------

function playFireworks() {
    const layer = document.getElementById('fireworksLayer');
    layer.innerHTML = '';

    const rect = document.getElementById('app').getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const colors = ['#FFD700', '#FF4500', '#FF1493', '#32CD32', '#1E90FF', '#9370DB'];

    for (let i = 0; i < 30; i++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 60 + Math.random() * 90;
        const dx = Math.cos(angle) * distance;
        const dy = Math.sin(angle) * distance;

        const particle = document.createElement('div');
        particle.className = 'particle';
        particle.style.left = `${centerX}px`;
        particle.style.top = `${centerY}px`;
        particle.style.background = colors[randInt(0, colors.length - 1)];
        particle.style.setProperty('--dx', `${dx}px`);
        particle.style.setProperty('--dy', `${dy}px`);

        layer.appendChild(particle);
    }

    setTimeout(() => {
        layer.innerHTML = '';
    }, 1000);
}

// ---------- Таблица лидеров ----------

function openLeaderboard() {
    const rows = profiles.map(name => {
        const data = loadProfileData(name);
        const best = Math.max(data.easy, data.medium, data.hard, data.superhard);
        return { name, ...data, best };
    });

    rows.sort((a, b) => b.best - a.best);

    const medals = ['🥇 ', '🥈 ', '🥉 '];
    const medalClasses = ['medal-gold', 'medal-silver', 'medal-bronze'];

    const tbody = document.getElementById('leaderboardBody');
    tbody.innerHTML = '';

    rows.forEach((row, index) => {
        const tr = document.createElement('tr');
        if (index < 3) {
            tr.className = medalClasses[index];
        }

        const displayName = (index < 3 ? medals[index] : '') + row.name;

        tr.innerHTML = `
            <td>${escapeHtml(displayName)}</td>
            <td class="col-easy">${row.easy}</td>
            <td class="col-medium">${row.medium}</td>
            <td class="col-hard">${row.hard}</td>
            <td class="col-super">${row.superhard}</td>
            <td><strong>${row.best}</strong></td>
        `;

        tbody.appendChild(tr);
    });

    show('leaderboardModal');
}

function closeLeaderboard() {
    hide('leaderboardModal');
}

// ---------- Инициализация и обработчики событий ----------

function initEventListeners() {
    document.getElementById('startBtn').addEventListener('click', startRound);
    document.getElementById('endRoundBtn').addEventListener('click', endRound);
    document.getElementById('checkBtn').addEventListener('click', submitAnswer);
    document.getElementById('answerInput').addEventListener('keydown', event => {
        if (event.key === 'Enter') submitAnswer();
    });

    document.getElementById('profileSelect').addEventListener('change', event => {
        selectProfile(event.target.value);
    });

    document.getElementById('difficultySelect').addEventListener('change', event => {
        difficulty = parseInt(event.target.value, 10);
        applyDifficultyTheme();
        updateHighScoreText();

        const data = loadProfileData(activeProfile);
        data.difficulty = difficulty;
        saveProfileData(activeProfile, data);
    });

    document.getElementById('durationSelect').addEventListener('change', event => {
        roundDurationSeconds = parseInt(event.target.value, 10);

        const data = loadProfileData(activeProfile);
        data.duration = roundDurationSeconds;
        saveProfileData(activeProfile, data);

        if (roundState !== 'running') {
            remainingSeconds = roundDurationSeconds;
            updateTimerText();
        }
    });

    document.getElementById('learningModeCheckbox').addEventListener('change', event => {
        const data = loadProfileData(activeProfile);
        data.learningMode = event.target.checked;
        saveProfileData(activeProfile, data);
    });

    document.getElementById('newProfileBtn').addEventListener('click', newProfile);
    document.getElementById('renameProfileBtn').addEventListener('click', renameProfile);
    document.getElementById('profileModalCancel').addEventListener('click', closeProfileModal);
    document.getElementById('profileModalSave').addEventListener('click', confirmProfileModal);
    document.getElementById('profileNameInput').addEventListener('keydown', event => {
        if (event.key === 'Enter') confirmProfileModal();
    });

    document.getElementById('leaderboardBtn').addEventListener('click', openLeaderboard);
    document.getElementById('leaderboardClose').addEventListener('click', closeLeaderboard);
}

function init() {
    profiles = loadProfileNames();
    refreshProfileSelect();

    const lastProfile = localStorage.getItem('mathapp_active_profile');
    const initialProfile = profiles.includes(lastProfile) ? lastProfile : profiles[0];
    selectProfile(initialProfile);

    initEventListeners();
    showNotStartedState();
}

document.addEventListener('DOMContentLoaded', init);
