const socket = io();

const roomInput = document.getElementById("roomInput");
const createButton = document.getElementById("createRoom");
const joinButton = document.getElementById("joinRoom");

createButton.onclick = () => {
    socket.emit("createRoom", (room) => {
        if (room) {
            window.location.href = "?room=" + room;
        }
    });
};

joinButton.onclick = () => {
    const room = roomInput.value.trim().toUpperCase();

    if (!room) {
        alert("Введи код комнаты!");
        return;
    }

    socket.emit("joinRoom", room, (result) => {
        if (result && result.success) {
            alert("Ты подключился к комнате!");
        } else {
            alert("Не удалось подключиться. Проверь код комнаты.");
        }
    });
};

const params = new URLSearchParams(window.location.search);
const room = params.get("room");

if (room) {
    roomInput.value = room;
}
