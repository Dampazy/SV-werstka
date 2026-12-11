// Квадрат хранится как массив строк. Число в клетке — номер цвета.
export const LEVELS = {
  easy: {
    size: 3,
    colors: 2,
    count: 10,
    seconds: 60,
    points: 100
  },
  normal: {
    size: 4,
    colors: 4,
    count: 12,
    seconds: 50,
    points: 150,
    spinning: true
  },
  hard: {
    size: 3,
    colors: 4,
    count: 14,
    seconds: 40,
    points: 200,
    memory: true,
    exact: true
  }
};
// Поворачиваем массив клеток на 90 градусов по часовой стрелке.
export function rotate(square) {
  return square.map((row, y) => {
    return row.map((cell, x) => square[square.length - 1 - x][y]);
  });
}
// Находим общий ключ для всех поворотов одного рисунка.
export function squareKey(square) {
  // Один ключ для всех четырёх поворотов: так исключаем дубликаты.
  const keys = [];
  for (let i = 0; i < 4; i++) {
    keys.push(square.flat().join(''));
    square = rotate(square);
  }
  return keys.sort()[0];
}
// Создаём разные квадраты и выбираем один из них образцом.
export function makeRound(size, colors, count, allowRotations = true) {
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
    const key = squareKey(square);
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
  // В режиме памяти ищем точную копию, поэтому образец не поворачиваем.
  if (allowRotations) {
    for (let i = Math.floor(Math.random() * 4); i > 0; i--) {
      target = rotate(target);
    }
  }
  return {
    squares,
    target,
    answer
  };
}

// Случайные координаты с проверкой пересечений, без привязки к сетке.
export function scatterPositions(count, width, height, cardWidth = 88, cardHeight = 105) {
  const margin = Math.min(20, Math.max(0, (width - cardWidth) / 2));
  for (let retry = 0; retry < 12; retry++) {
    const positions = [];
    for (let i = 0; i < count; i++) {
      let found = false;
      for (let attempt = 0; attempt < 500; attempt++) {
        const x = margin + Math.random() * Math.max(0, width - cardWidth - margin * 2);
        const y = 20 + Math.random() * Math.max(0, height - cardHeight - 40);
        const overlaps = positions.some((p) => {
          return (
            Math.abs(p.x - x) < cardWidth + 18 && Math.abs(p.y - y) < cardHeight + 18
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
