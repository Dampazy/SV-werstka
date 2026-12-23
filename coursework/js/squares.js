// Настройки игры
const ROUNDS_PER_GAME = 5;
const GAME_SECONDS = 60;
const HISTORY_LIMIT = 5;
const HINT_PENALTY = 30;
const REVIEW_PENALTY = 20;
const MEMORY_SECONDS_BY_SIZE = { 3: 8, 4: 12, 5: 18, 6: 25 };
const PALETTE = [
  '#db624c', 
  '#478abb', 
  '#e8bd45', 
  '#568d66', 
  '#9353b5', 
  '#ec8cba'  
];


const LEVELS = {
  easy: {
    size: 3,
    colors: 6,
    count: 10,
    points: 100
  },
  normal: {
    size: 3,
    colors: 4,
    count: 12,
    points: 150,
    spinning: true
  },
  hard: {
    size: 3,
    colors: 4,
    count: 14,
    points: 200,
    memory: true,
    exact: true
  }
};


function rotateSquare(square) {
  return square.map((row, y) => {
    return row.map((cell, x) => square[square.length - 1 - x][y]);
  });
}
// Находим общий ключ для всех поворотов одного рисунка.
function getSquareKey(square) {
  const keys = [];
  for (let i = 0; i < 4; i++) {
    keys.push(square.flat().join(''));
    square = rotateSquare(square);
  }

  return keys.sort()[0];
}

function createRound(size, colors, count, allowRotations = true) {
  const squares = [];
  const keys = new Set();
  let attempts = 0;
  while (squares.length < count && attempts < 10000) {
    attempts++;
    const square = Array.from({ length: size }, () => {
      return Array.from({ length: size }, () => {
        return Math.floor(Math.random() * colors);
      });
    });
    const key = getSquareKey(square);
    if (!keys.has(key)) {
      keys.add(key);
      squares.push(square);
    }
  }
  if (squares.length !== count) {
    throw new Error('Не удалось создать разные квадраты');
  }
  const answer = Math.floor(Math.random() * count);
  let target = squares[answer].map((row) => [...row]);
  
  if (allowRotations) {
    for (let i = Math.floor(Math.random() * 4); i > 0; i--) {
      target = rotateSquare(target);
    }
  }
  return {
    squares,
    target,
    answer
  };
}


function getCardPositions(count, width, height, cardWidth = 88, cardHeight = 105) {
  const margin = Math.min(20, Math.max(0, (width - cardWidth) / 2));
  for (let retry = 0; retry < 12; retry++) {
    const positions = [];
    for (let i = 0; i < count; i++) {
      let found = false;
      for (let attempt = 0; attempt < 500; attempt++) {
        const x = margin + Math.random() * Math.max(0, width - cardWidth - margin * 2);
        const y = 20 + Math.random() * Math.max(0, height - cardHeight - 40);
        const overlaps = positions.some((position) => {
          return (
            Math.abs(position.x - x) < cardWidth + 18 &&
            Math.abs(position.y - y) < cardHeight + 18
          );
        });
        if (overlaps) {
          continue;
        }
        positions.push({
          x,
          y
        });
        found = true;
        break;
      }
      if (!found) {
        break;
      }
    }
    if (positions.length === count) {
      return {
        positions,
        height
      };
    }
    height = Math.ceil(height * 1.2); // На узком экране добавляем место вниз.
  }
  // Запасной вариант даже для крайне неудачной последовательности случайных чисел.
  const positions = [];
  let y = 20;
  for (let i = 0; i < count; i++) {
    positions.push({
      x: margin + Math.random() * Math.max(0, width - cardWidth - margin * 2),
      y
    });
    y += cardHeight + 20 + Math.random() * 40;
  }
  return {
    positions,
    height: y + 20
  };
}

// Элементы страницы и состояние игры
function getElement(id) {
  return document.getElementById(id);
}
const board = getElement('board');
const settingsForm = getElement('game-settings');
const HISTORY_STORAGE_KEY = 'webstart-squares-v1';
let currentRound;
let roundSettings;
let deadline;
let isGameRunning = false;
let timedGame = true;
let correctAnswers = 0;
let clockInterval;
let nextRoundTimeout;
let hintTimeout;
let memoryTimeout;
let reviewTimeout;
let hintUsed = false;
let reviewUsed = false;
let isRoundActive = false;
let isTabHeld = false;
let score = 0;
let roundNumber = 0;
let totalMistakes = 0;
let hintsUsed = 0;
let gameHistory = [];

// Сохранённые результаты
function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    if (Array.isArray(saved)) {
      gameHistory = saved
        .filter((item) => {
          return (
            item &&
            typeof item.name === 'string' &&
            Number.isFinite(item.score) &&
            typeof item.date === 'string'
          );
        })
        .slice(0, HISTORY_LIMIT);
    }
  } catch {
    getElement('save-note').textContent = 'Сохранение недоступно. Можно играть без него.';
  }
}

function showHistory() {
  getElement('history').replaceChildren();
  gameHistory.forEach((item) => {
    const historyItem = document.createElement('li');
    historyItem.textContent = `${item.name}: ${item.score} очков · ${item.date}`;
    getElement('history').append(historyItem);
  });
  getElement('empty-history').hidden = gameHistory.length > 0;
  getElement('best').textContent = gameHistory.length
    ? Math.max(...gameHistory.map((item) => item.score))
    : 0;
}
// Подготовка и отображение раунда
function createSquareElement(square) {
  const grid = document.createElement('span');
  grid.className = 'color-square';
  grid.style.setProperty('--size', square.length);
  grid.setAttribute('aria-hidden', 'true');
  square.flat().forEach((color) => {
    const cell = document.createElement('span');
    cell.style.backgroundColor = PALETTE[color];
    grid.append(cell);
  });
  return grid;
}

function readSettings() {
  const level = LEVELS[getElement('difficulty').value];
  return {
    ...level,
    size: Number(getElement('size').value) || level.size,
    timed: timedGame
  };
}

function updateClock() {
  if (!isGameRunning) {
    return;
  }
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  getElement('time').textContent = seconds;
  getElement('time').classList.toggle('running-out', seconds <= 10);
  if (seconds === 0) {
    finishTimedGame();
  }
}

// Завершает партию поражением, если пять правильных ответов не набраны за минуту.
function finishTimedGame() {
  finishGame('Время вышло. Нужно выбрать пять правильных квадратов.');
}

function startRound() {
  if (!isGameRunning) {
    return;
  }
  if (timedGame && Date.now() >= deadline) {
    finishTimedGame();
    return;
  }
  roundSettings = readSettings();
  currentRound = createRound(
    roundSettings.size,
    roundSettings.colors,
    roundSettings.count,
    !roundSettings.exact
  );
  roundNumber++;
  clearTimeout(memoryTimeout);
  board.classList.remove('is-memorizing');
  isRoundActive = !roundSettings.memory;
  hintUsed = false;
  reviewUsed = false;
  clearTimeout(reviewTimeout);
  clearTimeout(hintTimeout);
  updateHintButtons();
  board.classList.add('is-playing');
  board.classList.toggle('is-spinning', Boolean(roundSettings.spinning));
  getElement('round').textContent = `${roundNumber} / ${ROUNDS_PER_GAME}`;
  getElement('message').textContent = roundSettings.exact
    ? 'Найди копию образца по памяти. Поворот вручную не считается ошибкой.'
    : 'Найди квадрат, который совпадает с образцом при повороте.';
  getElement('target').replaceChildren(createSquareElement(currentRound.target));
  getElement('target-note').textContent = roundSettings.exact
    ? 'Изначально все варианты стоят прямо. Их можно поворачивать вручную.'
    : 'Повороты на 90°, 180° и 270° считаются совпадением.';
  renderCards();
  arrangeCards();
  getElement('time').classList.remove('running-out');
  if (roundSettings.memory) {
    beginMemorization();
  } else {
    beginSearch();
  }
}

function beginMemorization() {
  // В минутной партии таймер идёт и во время запоминания.
  const memorySeconds = MEMORY_SECONDS_BY_SIZE[roundSettings.size];
  board.classList.add('is-memorizing');
  getElement('target-note').textContent =
    `Запомни точное расположение цветов. Через ${memorySeconds} сек. образец скроется. Поворачивать его не нужно.`;
  getElement('message').textContent =
    'Запомни образец. Затем появятся варианты для выбора.';
  memoryTimeout = setTimeout(() => {
    hideTarget();
    board.classList.remove('is-memorizing');
    getElement('message').textContent =
      'Найди копию по памяти. Tab + ЛКМ — влево, Tab + ПКМ — вправо.';
    beginSearch();
  }, memorySeconds * 1000);
}

//поворот на среднемуровне
function renderCards() {
  board.replaceChildren();
  currentRound.squares.forEach((square, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'square-card';
    card.setAttribute('aria-label', `Квадрат ${index + 1}`);
    card.style.setProperty('--tilt', '0deg');
    card.style.setProperty('--spin-duration', `${[8, 16, 24][index % 3]}s`);
    card.style.setProperty('--spin-delay', `${-Math.random() * 30}s`);
    const turnGrid = document.createElement('span');
    turnGrid.className = 'turn-grid';
    turnGrid.append(createSquareElement(square));
    card.append(turnGrid);
    const number = document.createElement('span');
    number.textContent = index + 1;
    card.append(number);
    setupControls(card, turnGrid, index);
    board.append(card);
  });
}

function arrangeCards() {
  const count = board.children.length;
  if (!count) return;
  const width = board.clientWidth;
  const height = board.clientHeight;
  let best = { size: 0, cols: 1, rows: count };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const size = Math.min(width / cols, height / rows);
    if (size > best.size) best = { size, cols, rows };
  }
  const cardSize = Math.max(24, Math.min(112, Math.floor(Math.min(best.size / 1.45, height / best.rows - 30))));
  board.style.setProperty('--card-size', `${cardSize}px`);
  const slots = Array.from({ length: best.cols * best.rows }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  Array.from(board.children).forEach((card, i) => {
    const slot = slots[i];
    const cellW = width / best.cols;
    const cellH = height / best.rows;
    card.style.left = `${(slot % best.cols) * cellW + 4 + Math.random() * Math.max(0, cellW - card.offsetWidth - 8)}px`;
    card.style.top = `${Math.floor(slot / best.cols) * cellH + 4 + Math.random() * Math.max(0, cellH - card.offsetHeight - 8)}px`;
    if (card.classList.contains("hinted")) placeCard(card, card.offsetLeft, card.offsetTop);
  });
}

function beginSearch() {
  isRoundActive = true;
  updateHintButtons();
  if (!timedGame) {
    getElement('time').textContent = '∞';
  }
}

function revealTarget() {
  if (roundSettings.memory) {
    getElement('target').textContent = '';
    getElement('target').replaceChildren(createSquareElement(currentRound.target));
    getElement('target-note').textContent = 'Образец снова открыт для сравнения.';
  }
}

function hideTarget() {
  getElement('target').replaceChildren();
  getElement('target').textContent = '?';
  getElement('target-note').textContent =
    'Образец скрыт. Ищи точную копию без поворотов.';
}

function stopHints() {
  clearTimeout(hintTimeout);
  clearTimeout(reviewTimeout);
  getElement('review').disabled = true;
  getElement('hint').disabled = true;
  board.querySelectorAll('button').forEach((card) => card.classList.remove('hinted'));
}
// Подсказки: одно использование на всю партию, независимо от типа.
function updateHintButtons() {
  const hintAvailable = isRoundActive && hintsUsed === 0;
  getElement('hint').disabled = !hintAvailable;
  getElement('review').hidden = !roundSettings.memory;
  getElement('review').disabled = !hintAvailable || !roundSettings.memory;
  getElement('hint').textContent =
    hintsUsed > 0 ? 'Использовано' : `Подсказка · −${HINT_PENALTY}`;
  getElement('review').textContent =
    hintsUsed > 0
      ? 'Использовано'
      : `Повтор · −${REVIEW_PENALTY}`;
}

// Подсказки
function reviewTarget() {
  if (!isRoundActive || !roundSettings.memory || hintsUsed > 0) {
    return;
  }
  if (roundSettings.timed && Date.now() >= deadline) {
    return finishTimedGame();
  }
  reviewUsed = true;
  hintsUsed++;
  updateHintButtons();
  revealTarget();
  getElement('target-note').textContent =
    'Образец открыт на 3 секунды. Время поиска продолжает идти.';
  getElement('message').textContent =
    `Повторный просмотр: −${REVIEW_PENALTY} очков от награды за этот раунд.`;
  reviewTimeout = setTimeout(hideTarget, 3000);
}

function showHint() {
  if (!isRoundActive || hintsUsed > 0) {
    return;
  }
  if (roundSettings.timed && Date.now() >= deadline) {
    return finishTimedGame();
  }
  hintUsed = true;
  hintsUsed++;
  updateHintButtons();
  const card = board.children[currentRound.answer];
  card.classList.add('hinted');
  placeCard(card, card.offsetLeft, card.offsetTop);
  getElement('message').textContent =
    `Правильный квадрат увеличен на 2 секунды. Награда за раунд уменьшится на ${HINT_PENALTY} очков.`;
  hintTimeout = setTimeout(() => {
    return card.classList.remove('hinted');
  }, 2000);
}
// Повороты, метки и перетаскивание
function placeCard(card, x, y) {
  // Запас учитывает вращение сетки; перетаскивание не выходит за поле.
  const scale = card.classList.contains('hinted') ? 1.5 : 1;
  const margin = 4 + ((scale - 1) * card.offsetHeight) / 2;
  const maxX = Math.max(margin, board.clientWidth - card.offsetWidth - margin);
  const maxY = Math.max(margin, board.clientHeight - card.offsetHeight - margin);
  card.style.left = `${Math.max(margin, Math.min(x, maxX))}px`;
  card.style.top = `${Math.max(margin, Math.min(y, maxY))}px`;
}


//поворот
function setupControls(card, turnGrid, index) {
  let angle = 0;
  let drag = null;
  let suppressClick = false;
  card.setAttribute('aria-pressed', 'false');
  function turn(delta) {
    if (!isRoundActive || card.disabled) {
      return;
    }
    angle += delta;
    turnGrid.style.transform = `rotate(${angle}deg)`;
  }
  function mark() {
    if (!isRoundActive || card.disabled) {
      return;
    }
    const marked = card.classList.toggle('marked');
    card.setAttribute('aria-pressed', String(marked));
  }
  card.addEventListener('click', (event) => {
    if (suppressClick && event.detail !== 0) {
      suppressClick = false;
      return;
    }
    if (!isTabHeld) {
      chooseSquare(index, card);
    }
  });
  card.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
  card.addEventListener('auxclick', (event) => {
    if (event.button === 1) {
      event.preventDefault();
      mark();
    }
  });
  card.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'm') {
      event.preventDefault();
      mark();
    }
  });
  card.addEventListener('pointerdown', (event) => {
    if (event.button === 1) {
      event.preventDefault();
    } 
    if (isTabHeld && (event.button === 0 || event.button === 2)) {
      turn(event.button === 0 ? -90 : 90);
      suppressClick = true;
      return;
    }
    if (!isRoundActive || card.disabled || event.button !== 0) {
      return;
    }
    suppressClick = false;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: card.offsetLeft,
      top: card.offsetTop,
      moved: false
    };
    card.setPointerCapture(event.pointerId);
  });

  //перетаскивание
  card.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId || !isRoundActive) {
      return;
    }
    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 6) {
      return;
    }
    drag.moved = true;
    suppressClick = true;
    card.classList.add('dragging');
    placeCard(card, drag.left + deltaX, drag.top + deltaY);
  });
  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) {
      return;
    }
    
    suppressClick = drag.moved || event.type === 'pointercancel';
    drag = null;
    card.classList.remove('dragging');
    if (card.hasPointerCapture(event.pointerId)) {
      card.releasePointerCapture(event.pointerId);
    }
  }
  card.addEventListener('pointerup', endDrag);
  card.addEventListener('pointercancel', endDrag);
  card.addEventListener('lostpointercapture', (event) => {
    if (drag && drag.id === event.pointerId) {
      suppressClick = true;
      drag = null;
      card.classList.remove('dragging');
    }
  });
}



// Проверка ответа и завершение партии
function chooseSquare(index, card) {
  if (!isRoundActive || card.disabled) {
    return;
  }
  // Проверяем срок и при клике, если вкладка была в фоне.
  if (roundSettings.timed && Date.now() >= deadline) {
    return finishTimedGame();
  }
  if (index !== currentRound.answer) {
    totalMistakes++;
    console.log('Неправильно!');
    card.classList.add('wrong');
    finishGame('Неверный квадрат. Партия окончена.');
    return;
  }
  isRoundActive = false;
  stopHints();
  board.classList.remove('is-playing');
  correctAnswers++;
  const timeBonus = roundSettings.timed
    ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    : 0;
  const hintPenalty = hintUsed ? HINT_PENALTY : 0;
  const reviewPenalty = reviewUsed ? REVIEW_PENALTY : 0;
  const earnedPoints = Math.max(
    0,
    roundSettings.points + timeBonus - hintPenalty - reviewPenalty
  );
  revealTarget();
  score += earnedPoints;
  
  getElement('score').textContent = score;
  card.classList.add('correct');
  board.querySelectorAll('button').forEach((button) => {
    button.disabled = true;
  });
  console.log('Правильно!');
  getElement('message').textContent = `Верно! +${earnedPoints} очков.`;
  if (correctAnswers >= ROUNDS_PER_GAME) {
    finishGame('Победа! Пять правильных ответов подряд!', true);
    return;
  }
  nextRoundTimeout = setTimeout(startRound, 1100);
}


function finishGame(reason, won = false) {
  if (!isGameRunning) {
    return;
  }
  isGameRunning = false;
  if (won) {
    showVictory();
  } else {
    showDefeat();
  }
  isRoundActive = false;
  clearTimeout(memoryTimeout);
  board.classList.remove('is-memorizing');
  revealTarget();
  stopHints();
  board.classList.remove('is-playing');
  clearInterval(clockInterval);
  clearTimeout(nextRoundTimeout);
  board.querySelectorAll('button').forEach((button, index) => {
    button.disabled = true;
    button.classList.remove('dragging');
    if (index === currentRound.answer) {
      button.classList.add('correct');
    }
  });
  getElement('message').textContent =
    `${reason} Результат: ${score} очков. Правильный квадрат выделен зелёным.`;
  getElement('start').textContent = 'Играть снова';
  getElement('result').hidden = false;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  getElement('finish').showModal();
  getElement('result-title').textContent = reason;
  getElement('result-score').textContent = score;
  getElement('result-errors').textContent = totalMistakes;
  getElement('result-hints').textContent = hintsUsed;
  const name = getElement('player').value.trim() || 'Игрок';
  gameHistory.unshift({
    name,
    score,
    date: new Date().toLocaleDateString('ru-RU')
  });
  gameHistory = gameHistory.slice(0, HISTORY_LIMIT);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(gameHistory));
  } catch {
    getElement('save-note').textContent =
      'Результат показан, но браузер не разрешил его сохранить.';
  }
  showHistory();
}
// Начало новой партии
function startGame(event) {
  board.classList.remove('preview');
  event.preventDefault();
  getElement('defeat-effect').classList.remove('is-visible');
  getElement('victory-effect').classList.remove('is-visible');
  isTabHeld = false;
  isGameRunning = true;
  timedGame = getElement('timed').checked;
  correctAnswers = 0;
  deadline = Date.now() + GAME_SECONDS * 1000;
  clearInterval(clockInterval);
  clearTimeout(nextRoundTimeout);
  score = 0;
  totalMistakes = 0;
  hintsUsed = 0;
  getElement('result').hidden = true;
  roundNumber = 0;

  getElement('score').textContent = 0;
  getElement('start').textContent = 'Начать заново';
  getElement('time').classList.remove('running-out');
  startRound();
  if (timedGame) {
    updateClock();
    clockInterval = setInterval(updateClock, 250);
  } else {
    getElement('time').textContent = '∞';
  }
}
// События формы и управление с клавиатуры
settingsForm.addEventListener('submit', startGame);
getElement('review').addEventListener('click', reviewTarget);
getElement('hint').addEventListener('click', showHint);

getElement('again').addEventListener('click', () => {
  getElement('finish').close();
  return settingsForm.requestSubmit();
});
settingsForm.addEventListener('change', () => {
  if (isRoundActive) {
    getElement('message').textContent =
      'Размер и сложность применятся со следующего раунда, таймер — с новой партии.';
  }
});
// При сужении окна сохраняем положения, ограничивая их границами поля.
window.addEventListener('resize', arrangeCards);
new ResizeObserver(arrangeCards).observe(board);

loadHistory();
showHistory();

// Во время игры Tab служит модификатором мыши. В полях формы остаётся навигация.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' || !isRoundActive) {
    return;
  }
  if (event.target.closest('input, select, textarea')) {
    return;
  }
  event.preventDefault();
  isTabHeld = true;
});
document.addEventListener('keyup', (event) => {
  if (event.key === 'Tab') {
    isTabHeld = false;
  }
});
window.addEventListener('blur', () => {
  isTabHeld = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    isTabHeld = false;
  }
});
// Эффект поражения
function showDefeat() {
  const effect = getElement('defeat-effect');
  effect.classList.remove('is-visible');
  void effect.offsetWidth;
  effect.classList.add('is-visible');
}

getElement('defeat-effect').addEventListener('animationend', (event) => {
  if (event.target === getElement('defeat-effect')) {
    getElement('defeat-effect').classList.remove('is-visible');
  }
});

// Эффект победы
function showVictory() {
  const effect = getElement('victory-effect');
  effect.classList.remove('is-visible');
  void effect.offsetWidth;
  effect.classList.add('is-visible');
}

getElement('victory-effect').addEventListener('animationend', (event) => {
  if (event.target === getElement('victory-effect')) {
    getElement('victory-effect').classList.remove('is-visible');
  }
});


document.querySelectorAll('[data-open]').forEach(button => {
  button.onclick = () => getElement(button.dataset.open).showModal();
});
document.querySelectorAll('.close').forEach(button => {
  button.onclick = () => button.closest('dialog').close();
});
const expand = getElement('expand');
expand.hidden = !document.fullscreenEnabled;
expand.onclick = () => document.fullscreenElement
  ? document.exitFullscreen() : document.documentElement.requestFullscreen();
document.onfullscreenchange = () => {
  expand.title = document.fullscreenElement ? 'Выйти из полного экрана' : 'На весь экран';
  expand.setAttribute('aria-label', expand.title);
};
function preview() {
  if (isGameRunning || !getElement('result').hidden) return;
  const cfg = readSettings();
  currentRound = createRound(cfg.size, cfg.colors, cfg.count, !cfg.exact);
  getElement('target').replaceChildren(createSquareElement(currentRound.target));
  board.classList.add('preview');
  renderCards();
  for (const card of board.children) card.disabled = true;
  arrangeCards();
  getElement('target-note').textContent = 'Пример поля. Нажми «Начать игру».';
}
settingsForm.addEventListener('change', e => {
  if (['size','difficulty'].includes(e.target.id)) preview();
});
preview();
