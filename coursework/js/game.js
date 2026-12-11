import { LEVELS, makeRound, scatterPositions } from './core.js';

const ROUNDS_PER_GAME = 5;
const HISTORY_LIMIT = 5;
const HINT_PENALTY = 30;
const REVIEW_PENALTY = 20;
const STREAK_LENGTH = 3;
const STREAK_BONUS = 50;
const MEMORY_SECONDS_BY_SIZE = { 3: 8, 4: 12, 5: 18, 6: 25 };
const PALETTE = ['#db624c', '#478abb', '#e8bd45', '#568d66'];

const $ = (id) => document.getElementById(id);
const board = $('board');
const form = $('game-settings');
const storageKey = 'webstart-squares-v1';
let round;
let settings;
let deadline;
let clockInterval;
let nextRoundTimeout;
let hintTimeout;
let memoryTimeout;
let reviewTimeout;
let hintUsed = false;
let reviewUsed = false;
let active = false;
let score = 0;
let roundNumber = 0;
let streak = 0;
let totalMistakes = 0;
let hintsUsed = 0;
let history = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(saved)) {
    history = saved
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
  $('save-note').textContent = 'Сохранение недоступно. Можно играть без него.';
}

function showHistory() {
  $('history').replaceChildren();
  history.forEach((item) => {
    const li = document.createElement('li');
    li.textContent = `${item.name}: ${item.score} очков · ${item.date}`;
    $('history').append(li);
  });
  $('empty-history').hidden = history.length > 0;
  $('best').textContent = history.length
    ? Math.max(...history.map((item) => item.score))
    : 0;
}
function drawSquare(square) {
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
  const level = LEVELS[$('difficulty').value];
  return {
    ...level,
    size: Number($('size').value) || level.size,
    timed: $('timed').checked
  };
}
function updateClock() {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('time').textContent = seconds;
  $('time').classList.toggle('running-out', seconds <= 10);
  if (seconds === 0) {
    finish('Время вышло.');
  }
}
function startRound() {
  settings = readSettings();
  round = makeRound(settings.size, settings.colors, settings.count, !settings.exact);
  roundNumber++;
  clearTimeout(memoryTimeout);
  board.classList.remove('is-memorizing');
  active = !settings.memory;
  hintUsed = false;
  reviewUsed = false;
  clearTimeout(reviewTimeout);
  $('review').hidden = !settings.memory;
  $('review').disabled = true;
  $('review').textContent = `Посмотреть ещё раз · −${REVIEW_PENALTY} от награды`;
  clearTimeout(hintTimeout);
  $('hint').disabled = !active;
  $('hint').textContent = `Подсказка · −${HINT_PENALTY} от награды`;
  board.classList.add('is-playing');
  board.classList.toggle('is-spinning', Boolean(settings.spinning));
  $('round').textContent = `${roundNumber} / ${ROUNDS_PER_GAME}`;
  $('message').textContent = settings.exact
    ? 'Найди копию образца по памяти. Поворот вручную не считается ошибкой.'
    : 'Найди квадрат, который совпадает с образцом при повороте.';
  $('target').replaceChildren(drawSquare(round.target));
  $('target-note').textContent = settings.exact
    ? 'Изначально все варианты стоят прямо. Их можно поворачивать вручную.'
    : 'Повороты на 90°, 180° и 270° считаются совпадением.';
  renderCards();
  arrangeCards();
  clearInterval(clockInterval);
  $('time').classList.remove('running-out');
  if (settings.memory) {
    beginMemorization();
  } else {
    beginSearch();
  }
}
function beginMemorization() {
  // Время запоминания зависит от размера; время поиска ещё не идёт.
  const memorySeconds = MEMORY_SECONDS_BY_SIZE[settings.size];
  board.classList.add('is-memorizing');
  $('time').textContent = '—';
  $('target-note').textContent =
    `Запомни точное расположение цветов. Через ${memorySeconds} сек. образец скроется. Поворачивать его не нужно.`;
  $('message').textContent = 'Запомни образец. Затем появятся варианты для выбора.';
  memoryTimeout = setTimeout(() => {
    hideTarget();
    board.classList.remove('is-memorizing');
    $('message').textContent =
      'Найди копию по памяти. Shift + ЛКМ — влево, ПКМ — вправо.';
    beginSearch();
  }, memorySeconds * 1000);
}

function renderCards() {
  board.replaceChildren();
  round.squares.forEach((square, index) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'square-card';
    card.setAttribute('aria-label', `Квадрат ${index + 1}`);
    card.style.setProperty('--tilt', '0deg');
    card.style.setProperty('--spin-duration', `${[8, 16, 24][index % 3]}s`);
    card.style.setProperty('--spin-delay', `${-Math.random() * 30}s`);
    const turnGrid = document.createElement('span');
    turnGrid.className = 'turn-grid';
    turnGrid.append(drawSquare(square));
    card.append(turnGrid);
    const number = document.createElement('span');
    number.textContent = index + 1;
    card.append(number);
    setupControls(card, turnGrid, index);
    board.append(card);
  });
}

function arrangeCards() {
  const firstCard = board.children[0];
  const layout = scatterPositions(
    settings.count,
    board.clientWidth,
    500,
    firstCard.offsetWidth,
    firstCard.offsetHeight
  );
  board.style.height = `${layout.height}px`;
  layout.positions.forEach((position, index) => {
    board.children[index].style.left = `${position.x}px`;
    board.children[index].style.top = `${position.y}px`;
  });
}

function beginSearch() {
  active = true;
  $('hint').disabled = false;
  $('review').disabled = !settings.memory;
  if (settings.timed) {
    deadline = Date.now() + settings.seconds * 1000;
    updateClock();
    clockInterval = setInterval(updateClock, 250);
  } else {
    $('time').textContent = '∞';
  }
}
function revealTarget() {
  if (settings.memory) {
    $('target').textContent = '';
    $('target').replaceChildren(drawSquare(round.target));
    $('target-note').textContent = 'Образец снова открыт для сравнения.';
  }
}
function hideTarget() {
  $('target').replaceChildren();
  $('target').textContent = '?';
  $('target-note').textContent = 'Образец скрыт. Ищи точную копию без поворотов.';
}

function stopHint() {
  clearTimeout(hintTimeout);
  clearTimeout(reviewTimeout);
  $('review').disabled = true;
  $('hint').disabled = true;
  board.querySelectorAll('button').forEach((card) => card.classList.remove('hinted'));
}
$('review').addEventListener('click', () => {
  if (!active || !settings.memory || reviewUsed) {
    return;
  }
  if (settings.timed && Date.now() >= deadline) {
    return finish('Время вышло.');
  }
  reviewUsed = true;
  hintsUsed++;
  $('review').disabled = true;
  $('review').textContent = 'Повторный просмотр использован';
  revealTarget();
  $('target-note').textContent =
    'Образец открыт на 3 секунды. Время поиска продолжает идти.';
  $('message').textContent = `Повторный просмотр: −${REVIEW_PENALTY} очков от награды за этот раунд.`;
  reviewTimeout = setTimeout(hideTarget, 3000);
});
$('hint').addEventListener('click', () => {
  if (!active || hintUsed) {
    return;
  }
  if (settings.timed && Date.now() >= deadline) {
    return finish('Время вышло.');
  }
  hintUsed = true;
  hintsUsed++;
  $('hint').disabled = true;
  $('hint').textContent = 'Подсказка использована';
  const card = board.children[round.answer];
  card.classList.add('hinted');
  placeCard(card, card.offsetLeft, card.offsetTop);
  $('message').textContent =
    `Правильный квадрат увеличен на 2 секунды. Награда за раунд уменьшится на ${HINT_PENALTY} очков.`;
  hintTimeout = setTimeout(() => {
    return card.classList.remove('hinted');
  }, 2000);
});
function placeCard(card, x, y) {
  // Запас учитывает вращение сетки; перетаскивание не выходит за поле.
  const scale = card.classList.contains('hinted') ? 1.5 : 1;
  const margin = 20 * scale + ((scale - 1) * card.offsetWidth) / 2;
  const maxX = Math.max(margin, board.clientWidth - card.offsetWidth - margin);
  const maxY = Math.max(margin, board.clientHeight - card.offsetHeight - margin);
  card.style.left = `${Math.max(margin, Math.min(x, maxX))}px`;
  card.style.top = `${Math.max(margin, Math.min(y, maxY))}px`;
}
function setupControls(card, turnGrid, index) {
  let angle = 0;
  let drag = null;
  let suppressClick = false;
  card.setAttribute('aria-pressed', 'false');
  function turn(delta) {
    if (!active || card.disabled) {
      return;
    }
    angle += delta;
    turnGrid.style.transform = `rotate(${angle}deg)`;
  }
  function mark() {
    if (!active || card.disabled) {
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
    if (event.shiftKey) {
      turn(-90);
    } else {
      choose(index, card);
    }
  });
  card.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    turn(90);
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
    } // Не включаем автопрокрутку колёсиком.
    if (!active || card.disabled || event.button !== 0 || event.shiftKey) {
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
  card.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId || !active) {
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
function choose(index, card) {
  if (!active || card.disabled) {
    return;
  }
  // Проверяем срок и при клике, если вкладка была в фоне.
  if (settings.timed && Date.now() >= deadline) {
    return finish('Время вышло.');
  }
  if (index !== round.answer) {
    totalMistakes++;
    streak = 0;
    $('streak').textContent = `0 / ${STREAK_LENGTH}`;
    card.classList.add('wrong');
    finish('Неверный квадрат. Партия окончена.');
    return;
  }
  active = false;
  stopHint();
  board.classList.remove('is-playing');
  clearInterval(clockInterval);
  const bonus = settings.timed
    ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    : 0;
  streak++;
  const streakBonus = streak === STREAK_LENGTH ? STREAK_BONUS : 0;
  if (streakBonus) {
    streak = 0;
  }
  $('streak').textContent = `${streak} / ${STREAK_LENGTH}`;
  const hintPenalty = hintUsed ? HINT_PENALTY : 0;
  const reviewPenalty = reviewUsed ? REVIEW_PENALTY : 0;
  const earned =
    Math.max(0, settings.points + bonus - hintPenalty - reviewPenalty) + streakBonus;
  revealTarget();
  score += earned;
  $('score').textContent = score;
  card.classList.add('correct');
  board.querySelectorAll('button').forEach((button) => {
    button.disabled = true;
  });
  $('message').textContent =
    `Верно! +${earned} очков.` +
    (streakBonus ? ` Три ответа подряд — бонус ${STREAK_BONUS} очков!` : '');
  nextRoundTimeout = setTimeout(() => {
    if (roundNumber === ROUNDS_PER_GAME) {
      finish('Все пять раундов пройдены!');
    } else {
      startRound();
    }
  }, 1100);
}
function finish(reason) {
  active = false;
  clearTimeout(memoryTimeout);
  board.classList.remove('is-memorizing');
  revealTarget();
  stopHint();
  board.classList.remove('is-playing');
  clearInterval(clockInterval);
  clearTimeout(nextRoundTimeout);
  board.querySelectorAll('button').forEach((button, index) => {
    button.disabled = true;
    button.classList.remove('dragging');
    if (index === round.answer) {
      button.classList.add('correct');
    }
  });
  $('message').textContent =
    `${reason} Результат: ${score} очков. Правильный квадрат выделен зелёным.`;
  $('start').textContent = 'Играть снова';
  $('result').hidden = false;
  $('result-title').textContent = reason;
  $('result-score').textContent = score;
  $('result-errors').textContent = totalMistakes;
  $('result-hints').textContent = hintsUsed;
  const name = $('player').value.trim() || 'Игрок';
  history.unshift({
    name,
    score,
    date: new Date().toLocaleDateString('ru-RU')
  });
  history = history.slice(0, HISTORY_LIMIT);
  try {
    localStorage.setItem(storageKey, JSON.stringify(history));
  } catch {
    $('save-note').textContent =
      'Результат показан, но браузер не разрешил его сохранить.';
  }
  showHistory();
}
form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearInterval(clockInterval);
  clearTimeout(nextRoundTimeout);
  score = 0;
  totalMistakes = 0;
  hintsUsed = 0;
  $('result').hidden = true;
  roundNumber = 0;
  streak = 0;
  $('streak').textContent = `0 / ${STREAK_LENGTH}`;
  $('score').textContent = 0;
  $('start').textContent = 'Начать заново';
  startRound();
});
$('again').addEventListener('click', () => {
  return form.requestSubmit();
});
form.addEventListener('change', () => {
  if (active) {
    $('message').textContent = 'Новые настройки применятся со следующего раунда.';
  }
});
// При сужении окна сохраняем положения, ограничивая их границами поля.
window.addEventListener('resize', () => {
  board.querySelectorAll('button').forEach((card) => {
    placeCard(card, card.offsetLeft, card.offsetTop);
  });
});
showHistory();
