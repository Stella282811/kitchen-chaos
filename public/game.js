const socket = io();

const menu = document.getElementById("menu");
const lobby = document.getElementById("lobby");
const game = document.getElementById("game");

const playerName = document.getElementById("playerName");
const roomInput = document.getElementById("roomCode");
const menuMessage = document.getElementById("menuMessage");

const createBtn = document.getElementById("createBtn");
const joinBtn = document.getElementById("joinBtn");
const startBtn = document.getElementById("startBtn");
const copyBtn = document.getElementById("copyBtn");

const roomCodeDisplay = document.getElementById("roomCodeDisplay");
const playersCount = document.getElementById("playersCount");
const playersList = document.getElementById("playersList");
const lobbyMessage = document.getElementById("lobbyMessage");

const scoreDisplay = document.getElementById("score");
const orderDisplay = document.getElementById("order");
const noticeDisplay = document.getElementById("notice");

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

let currentRoom = null;
let currentState = null;
let myPlayer = null;

let keys = {};
let touchDirection = null;
let lastMoveTime = 0;
let moveSpeed = 4;

function showScreen(screen) {
    menu.classList.add("hidden");
    lobby.classList.add("hidden");
    game.classList.add("hidden");

    screen.classList.remove("hidden");
}

function getName() {
    return playerName.value.trim() || "Повар";
}

function showError(message) {
    menuMessage.textContent = message;
    lobbyMessage.textContent = message;
}

function createRoom() {
    createBtn.disabled = true;

    socket.emit("createRoom", {
        name: getName()
    }, result => {
        createBtn.disabled = false;

        if (!result || !result.ok) {
            showError(result?.error || "Не удалось создать комнату");
            return;
        }

        currentRoom = result.code;
        roomCodeDisplay.textContent = currentRoom;

        showScreen(lobby);
    });
}

function joinRoom() {
    const code = roomInput.value.trim().toUpperCase();

    if (!code) {
        showError("Введите код комнаты");
        return;
    }

    joinBtn.disabled = true;

    socket.emit("joinRoom", {
        code,
        name: getName()
    }, result => {
        joinBtn.disabled = false;

        if (!result || !result.ok) {
            showError(result?.error || "Не удалось войти");
            return;
        }

        currentRoom = result.code;
        roomCodeDisplay.textContent = currentRoom;

        showScreen(lobby);
    });
}

createBtn.addEventListener("click", createRoom);
joinBtn.addEventListener("click", joinRoom);

startBtn.addEventListener("click", () => {
    startBtn.disabled = true;

    socket.emit("startGame", {}, result => {
        startBtn.disabled = false;

        if (!result || !result.ok) {
            lobbyMessage.textContent =
                result?.error || "Не удалось начать игру";
        }
    });
});

copyBtn.addEventListener("click", async () => {
    const link = `${location.origin}${location.pathname}?room=${currentRoom}`;

    try {
        await navigator.clipboard.writeText(link);
        copyBtn.textContent = "ССЫЛКА СКОПИРОВАНА!";
    } catch {
        prompt("Скопируйте ссылку:", link);
    }
});

// Получение состояния комнаты
socket.on("state", state => {
    currentState = state;

    const players = Object.values(state.players || {});
    const count = players.length;

    playersCount.textContent = `Игроки: ${count}/2`;

    playersList.innerHTML = "";

    players.forEach((player, index) => {
        const element = document.createElement("p");
        element.textContent =
            `${index + 1}. ${player.name || "Повар"}`;

        playersList.appendChild(element);
    });

    const isHost = state.hostId === socket.id;

    startBtn.classList.toggle(
        "hidden",
        !isHost || state.started
    );

    startBtn.disabled = count !== 2;

    if (isHost && count < 2) {
        lobbyMessage.textContent = "Ожидаем второго повара...";
    } else if (isHost && count === 2 && !state.started) {
        lobbyMessage.textContent = "Оба повара готовы! Можно начинать.";
    } else if (!isHost && !state.started) {
        lobbyMessage.textContent = "Ожидаем начала игры от создателя...";
    }

    if (state.started) {
        showScreen(game);
        orderDisplay.textContent = state.order;
        noticeDisplay.textContent = state.notice;
        scoreDisplay.textContent = state.score;

        myPlayer = state.players[socket.id] || null;
    } else {
        showScreen(lobby);
    }
});

socket.on("disconnect", () => {
    lobbyMessage.textContent = "Соединение потеряно. Переподключаемся...";
});

socket.on("connect", () => {
    if (currentRoom) {
        lobbyMessage.textContent = "Соединение восстановлено.";
    }
});

// Управление клавиатурой
document.addEventListener("keydown", event => {
    keys[event.key.toLowerCase()] = true;
});

document.addEventListener("keyup", event => {
    keys[event.key.toLowerCase()] = false;
});

// Управление на телефоне
document.querySelectorAll("[data-dir]").forEach(button => {
    button.addEventListener("pointerdown", event => {
        event.preventDefault();
        touchDirection = button.dataset.dir;
    });

    button.addEventListener("pointerup", event => {
        event.preventDefault();
        touchDirection = null;
    });

    button.addEventListener("pointerleave", () => {
        touchDirection = null;
    });

    button.addEventListener("pointercancel", () => {
        touchDirection = null;
    });
});

// Перемещение персонажа
function updateMovement() {
    if (!currentState || !currentState.started) return;

    myPlayer = currentState.players[socket.id];

    if (!myPlayer) return;

    let dx = 0;
    let dy = 0;

    if (
        keys["arrowup"] ||
        keys["w"] ||
        touchDirection === "up"
    ) dy -= 1;

    if (
        keys["arrowdown"] ||
        keys["s"] ||
        touchDirection === "down"
    ) dy += 1;

    if (
        keys["arrowleft"] ||
        keys["a"] ||
        touchDirection === "left"
    ) dx -= 1;

    if (
        keys["arrowright"] ||
        keys["d"] ||
        touchDirection === "right"
    ) dx += 1;

    if (dx === 0 && dy === 0) return;

    const length = Math.hypot(dx, dy);

    dx /= length;
    dy /= length;

    const now = Date.now();

    if (now - lastMoveTime < 60) return;

    lastMoveTime = now;

    const x = Math.max(
        55,
        Math.min(745, myPlayer.x + dx * moveSpeed)
    );

    const y = Math.max(
        90,
        Math.min(515, myPlayer.y + dy * moveSpeed)
    );

    socket.emit("move", { x, y });
}

// Взаимодействие с предметами
function interact() {
    if (!currentState || !currentState.started) return;

    socket.emit("interact", {}, result => {
        if (result && !result.ok) {
            noticeDisplay.textContent = "Нельзя выполнить действие.";
        }
    });
}

document.getElementById("actionBtn").addEventListener(
    "click",
    interact
);

document.addEventListener("keydown", event => {
    if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        interact();
    }
});

// Рисование кухни
function drawKitchen() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Пол
    ctx.fillStyle = "#b98b59";
    ctx.fillRect(0, 0, 800, 600);

    // Плитка
    ctx.strokeStyle = "rgba(70,40,20,0.2)";
    ctx.lineWidth = 2;

    for (let x = 0; x <= 800; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 600);
        ctx.stroke();
    }

    for (let y = 0; y <= 600; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(800, y);
        ctx.stroke();
    }

    // Стол для заказа
    ctx.fillStyle = "#69452d";
    ctx.fillRect(300, 55, 200, 85);

    ctx.fillStyle = "#f4d3a1";
    ctx.fillRect(310, 65, 180, 65);

    ctx.fillStyle = "#3b2415";
    ctx.font = "bold 18px Arial";
    ctx.textAlign = "center";
    ctx.fillText("СТОЛ ЗАКАЗОВ", 400, 105);

    // Ингредиенты
    const ingredients = currentState?.ingredients || {};

    Object.entries(ingredients).forEach(([name, item]) => {
        if (item.state === "delivered" || item.state === "held") {
            return;
        }

        ctx.beginPath();
        ctx.arc(item.x, item.y, 23, 0, Math.PI * 2);

        ctx.fillStyle =
            name === "tomato" ? "#e53935" : "#62b84d";

        ctx.fill();

        ctx.lineWidth = 3;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 12px Arial";
        ctx.fillText(
            name === "tomato" ? "ТОМАТ" : "САЛАТ",
            item.x,
            item.y + 42
        );
    });

    // Игроки
    const players = currentState?.players || {};

    Object.entries(players).forEach(([id, player], index) => {
        const color = index === 0 ? "#2196f3" : "#ffca28";

        // Тень
        ctx.beginPath();
        ctx.ellipse(
            player.x,
            player.y + 18,
            20,
            8,
            0,
            0,
            Math.PI * 2
        );

        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.fill();

        // Повар
        ctx.beginPath();
        ctx.arc(player.x, player.y, 20, 0, Math.PI * 2);

        ctx.fillStyle = color;
        ctx.fill();

        ctx.lineWidth = 3;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();

        // Лицо
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(player.x - 6, player.y - 3, 3, 0, Math.PI * 2);
        ctx.arc(player.x + 6, player.y - 3, 3, 0, Math.PI * 2);
        ctx.fill();

        // Имя
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 13px Arial";
        ctx.fillText(player.name || "Повар", player.x, player.y - 30);

        // Предмет в руках
        if (player.held) {
            ctx.beginPath();
            ctx.arc(player.x + 23, player.y - 20, 10, 0, Math.PI * 2);

            ctx.fillStyle =
                player.held === "tomato" ? "#e53935" : "#62b84d";

            ctx.fill();
        }
    });

    // Подсказка
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px Arial";
    ctx.fillText("Собирайте продукты и относите их на стол!", 400, 575);
}

// Игровой цикл
function gameLoop() {
    updateMovement();

    if (currentState?.started) {
        drawKitchen();
    }

    requestAnimationFrame(gameLoop);
}

gameLoop();

// Автоматическое подключение по ссылке
const urlParams = new URLSearchParams(location.search);
const inviteCode = urlParams.get("room");

if (inviteCode) {
    roomInput.value = inviteCode.toUpperCase();
}
