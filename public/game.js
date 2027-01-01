const socket = io();

const roomInput = document.getElementById("roomInput");
const createButton = document.getElementById("createRoom");
const joinButton = document.getElementById("joinRoom");
const game = document.getElementById("game");

let currentRoom = null;

function message(text) {
    game.innerHTML = `<p>${text}</p>`;
}

function playerName() {
    return "Повар";
}

// Проверяем соединение с сервером
socket.on("connect", () => {
    message("🟢 Соединение с сервером установлено!");
});

socket.on("connect_error", () => {
    message("🔴 Ошибка соединения с сервером.");
});

// Создание комнаты
createButton.onclick = () => {
    message("Создаём комнату...");

    socket.emit("createRoom", {
        name: playerName()
    }, (result) => {
        if (!result || !result.ok) {
            message("Не удалось создать комнату.");
            return;
        }

        currentRoom = result.code;

        roomInput.value = currentRoom;

        const inviteLink =
            window.location.origin +
            window.location.pathname +
            "?room=" + currentRoom;

        history.replaceState(null, "", "?room=" + currentRoom);

        game.innerHTML = `
            <h2>🍳 Комната создана!</h2>
            <h1>${currentRoom}</h1>
            <p>Отправь другу эту ссылку:</p>
            <input id="inviteLink" value="${inviteLink}" readonly>
            <button id="copyLink">📋 Скопировать ссылку</button>
            <p>Ждём второго повара...</p>
        `;

        document.getElementById("copyLink").onclick = async () => {
            try {
                await navigator.clipboard.writeText(inviteLink);
                message("Ссылка скопирована! Отправь её другу.");
            } catch {
                document.getElementById("inviteLink").select();
                message("Выдели ссылку и скопируй её вручную.");
            }
        };
    });
};

// Присоединение к комнате
joinButton.onclick = () => {
    const code = roomInput.value.trim().toUpperCase();

    if (!code) {
        message("Введи код комнаты!");
        return;
    }

    message("Подключаемся...");

    socket.emit("joinRoom", {
        code: code,
        name: playerName()
    }, (result) => {
        if (!result || !result.ok) {
            message(result?.error || "Не удалось подключиться.");
            return;
        }

        currentRoom = result.code;

        history.replaceState(null, "", "?room=" + currentRoom);

        message("🟢 Ты присоединился! Комната: " + currentRoom);
    });
};

// Получение состояния комнаты
socket.on("state", (state) => {
    const players = Object.keys(state.players).length;

    game.innerHTML = `
        <h2>🍳 Кухня</h2>
        <h3>Комната: ${currentRoom || "—"}</h3>
        <h2>👨‍🍳 Игроков: ${players}/2</h2>
        <h2>⭐ Очки: ${state.score}</h2>
        <p>${state.order}</p>
        <p>${state.notice}</p>
        <p>Помидор: ${state.ingredients.tomato.state}</p>
        <p>Зелень: ${state.ingredients.lettuce.state}</p>
        <p>Ждём полноценную кухню! 👨‍🍳</p>
    `;
});

// Если открыли пригласительную ссылку
const params = new URLSearchParams(window.location.search);
const inviteRoom = params.get("room");

if (inviteRoom) {
    roomInput.value = inviteRoom;
    message("Тебя пригласили в комнату " + inviteRoom + ". Нажми «Присоединиться».");
}
