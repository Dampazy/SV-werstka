const form = document.getElementById('words-form');
const input = document.getElementById('inputLine');
const block2 = document.getElementById('block2');
const block3 = document.getElementById('block3');
const output = document.getElementById('output');
const clearButton = document.getElementById('clear-output');

let words = {};

let cards = [];
let draggedCard = null;

form.addEventListener('submit', function (event) {
  event.preventDefault(); //
  block2.textContent = '';
  block3.textContent = '';
  output.textContent = '';
  words = {};
  cards = [];

  const parts = input.value.split('-');
  const smallWords = [];
  const bigWords = [];
  const numbers = [];

  for (let i = 0; i < parts.length; i++) {
    const word = parts[i].trim();
    if (word === '') {
      continue;
    }

    let isNumber = true;
    for (let j = 0; j < word.length; j++) {
      if (word[j] < '0' || word[j] > '9') {
        isNumber = false;
      }
    }
    if (isNumber) {
      numbers.push(word);
    } else if (word[0] !== word[0].toLowerCase()) {
      bigWords.push(word);
    } else {
      smallWords.push(word);
    }
  }

  smallWords.sort(compareWords);
  bigWords.sort(compareWords);
  numbers.sort(function (a, b) {
    return Number(a) - Number(b);
  });

  addCards(smallWords, 'a');
  addCards(bigWords, 'b');
  addCards(numbers, 'n');
  document.getElementById('status').textContent = 'Карточек: ' + cards.length;
});

function compareWords(a, b) {
  return a.localeCompare(b, 'ru');
}

function addCards(list, letter) {
  for (let i = 0; i < list.length; i++) {
    const key = letter + (i + 1);
    words[key] = list[i];

    const card = document.createElement('div');
    card.className = 'pill';
    card.textContent = key + ' ' + words[key];
    card.draggable = true;

    card.dataset.color = randomColor();
    card.style.backgroundColor = card.dataset.color;

    card.addEventListener('dragstart', function (event) {
      draggedCard = card;
      event.dataTransfer.setData('text/plain', key);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', function () {
      card.classList.remove('dragging');
      draggedCard = null;
    });
    card.addEventListener('click', function () {
      if (card.parentElement === block3) {
        if (output.textContent !== '') {
          output.textContent += ' ';
        }
        output.textContent += words[key];
      }
    });

    cards.push(card);
    block2.appendChild(card);
  }
}

function randomColor() {
  const hue = Math.floor(Math.random() * 360);

  return 'hsl(' + hue + ', 55%, 80%)';
}

block3.addEventListener('dragenter', function () {
  console.log('Ты в блоке 3');
});

block2.addEventListener('dragenter', function () {
  console.log('А это уже второй блок');
});

output.addEventListener('dragenter', function () {
  console.log('Ты в красной зоне');
});

block2.addEventListener('dragover', allowDrop);
block3.addEventListener('dragover', allowDrop);
function allowDrop(event) {
  event.preventDefault();
}

block2.addEventListener('drop', function (event) {
  event.preventDefault();
  if (draggedCard === null) {
    return;
  }
  draggedCard.classList.remove('pill-floating');
  draggedCard.style.left = '';
  draggedCard.style.top = '';
  draggedCard.style.backgroundColor = draggedCard.dataset.color;
  block2.appendChild(draggedCard);

  for (let i = 0; i < cards.length; i++) {
    if (cards[i].parentElement === block2) {
      block2.appendChild(cards[i]);
    }
  }
});

block3.addEventListener('drop', function (event) {
  event.preventDefault();
  if (draggedCard === null) {
    return;
  }
  block3.appendChild(draggedCard);
  draggedCard.classList.add('pill-floating');
  draggedCard.style.backgroundColor = '#92c5ed';

  const bounds = block3.getBoundingClientRect();
  const x = event.clientX - bounds.left - draggedCard.offsetWidth / 2;
  const y = event.clientY - bounds.top - draggedCard.offsetHeight / 2;
  placeCard(draggedCard, x, y);
});

function placeCard(card, x, y) {
  const maxX = block3.clientWidth - card.offsetWidth + 100;
  const maxY = block3.clientHeight - card.offsetHeight + 100;
  if (x > maxX) {
    x = maxX;
  }
  if (y > maxY) {
    y = maxY;
  }
  if (x < 0) {
    x = -100;
  }
  if (y < 0) {
    y = -100;
  }
  card.style.left = x + 'px';
  card.style.top = y + 'px';
}

window.addEventListener('resize', function () {
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (card.parentElement === block3) {
      placeCard(card, parseFloat(card.style.left), parseFloat(card.style.top));
    }
  }
});

clearButton.addEventListener('click', function () {
  output.textContent = '';
});
