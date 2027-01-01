const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

app.get("/health", (req, res) => {
    res.json({ ok: true });
});

const rooms = new Map();

function makeCode() {
    return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function createRoom(hostId) {
    return {
        hostId,
        started: false,
        players: {},
        ingredients: {
            tomato: { x: 180, y: 180, state: "raw" },
            lettuce: { x: 620, y: 180, state: "raw" }
        },
        score: 0,
        order: "Приготовьте салат!",
        notice: "Ожидаем второго повара."
    };
}

function getState(room) {
    return {
        hostId: room.hostId,
        started: room.started,
        players: room.players,
        ingredients: room.ingredients,
        score: room.score,
        order: room.order,
        notice: room.notice
    };
}

function updateRoom(code) {
    const room = rooms.get(code);
    if (room) io.to(code).emit("state", getState(room));
}

function joinRoom(socket, code, name, callback) {
    const room = rooms.get(code);

    if (!room) {
        return callback?.({ ok: false, error: "Комната не найдена." });
    }

    if (room.started) {
        return callback?.({ ok: false, error: "Игра уже началась." });
    }

    if (Object.keys(room.players).length >= 2) {
        return callback?.({ ok: false, error: "Комната заполнена." });
    }

    const index = Object.keys(room.players).length;

    room.players[socket.id] = {
        x: index === 0 ? 330 : 470,
        y: 450,
        name: String(name || "Повар").slice(0, 18),
        held: null
    };

    socket.data.room = code;
    socket.join(code);

    callback?.({ ok: true, code });
    updateRoom(code);
}

io.on("connection", socket => {

    socket.on("createRoom", ({ name } = {}, callback) => {
        let code = makeCode();

        while (rooms.has(code)) {
            code = makeCode();
        }

        rooms.set(code, createRoom(socket.id));
        joinRoom(socket, code, name, callback);
    });

    socket.on("joinRoom", ({ code, name } = {}, callback) => {
        joinRoom(
            socket,
            String(code || "").trim().toUpperCase(),
            name,
            callback
        );
    });

    socket.on("startGame", (_, callback) => {
        const code = socket.data.room;
        const room = rooms.get(code);

        if (!room) {
            return callback?.({ ok: false, error: "Комната не найдена." });
        }

        if (room.hostId !== socket.id) {
            return callback?.({
                ok: false,
                error: "Начать игру может только создатель."
            });
        }

        if (Object.keys(room.players).length !== 2) {
            return callback?.({
                ok: false,
                error: "Ждём второго игрока."
            });
        }

        room.started = true;
        room.notice = "Игра началась! Собирайте ингредиенты.";
        room.order = "Заказ: помидор + зелень";

        updateRoom(code);
        callback?.({ ok: true });
    });

    socket.on("move", ({ x, y } = {}) => {
        const room = rooms.get(socket.data.room);
        const player = room?.players[socket.id];

        if (!player || !room.started) return;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        player.x = Math.max(55, Math.min(745, x));
        player.y = Math.max(90, Math.min(515, y));

        updateRoom(socket.data.room);
    });

    socket.on("interact", (_, callback) => {
        const code = socket.data.room;
        const room = rooms.get(code);
        const player = room?.players[socket.id];

        if (!player || !room.started) {
            return callback?.({ ok: false });
        }

        const counter = { x: 400, y: 105 };

        if (player.held) {
            if (
                Math.hypot(
                    player.x - counter.x,
                    player.y - counter.y
                ) < 100
            ) {
                room.ingredients[player.held].state = "delivered";
                player.held = null;

                const completed = Object.values(room.ingredients)
                    .every(item => item.state === "delivered");

                if (completed) {
                    room.score += 100;

                    room.ingredients = {
                        tomato: { x: 180, y: 180, state: "raw" },
                        lettuce: { x: 620, y: 180, state: "raw" }
                    };

                    room.notice = "Заказ выполнен! +100 очков!";
                    room.order = "Следующий заказ: салат!";
                } else {
                    room.notice = "Ингредиент доставлен! Нужен ещё один.";
                }
            } else {
                const item = room.ingredients[player.held];

                item.x = player.x;
                item.y = player.y;
                item.state = "raw";

                player.held = null;
                room.notice = "Ингредиент положен на пол.";
            }
        } else {
            const nearby = Object.entries(room.ingredients)
                .filter(([, item]) => item.state === "raw")
                .map(([key, item]) => ({
                    key,
                    distance: Math.hypot(
                        player.x - item.x,
                        player.y - item.y
                    )
                }))
                .filter(item => item.distance < 75)
                .sort((a, b) => a.distance - b.distance)[0];

            if (nearby) {
                player.held = nearby.key;
                room.ingredients[nearby.key].state = "held";
                room.notice = "Ингредиент взят! Отнесите его на стол.";
            } else {
                room.notice = "Подойдите ближе к ингредиенту!";
            }
        }

        updateRoom(code);
        callback?.({ ok: true });
    });

    socket.on("disconnect", () => {
        const code = socket.data.room;
        const room = rooms.get(code);

        if (!room) return;

        delete room.players[socket.id];

        if (room.hostId === socket.id) {
            room.notice = "Создатель комнаты отключился.";
        }

        updateRoom(code);

        if (Object.keys(room.players).length === 0) {
            rooms.delete(code);
        }
    });
});

server.listen(PORT, () => {
    console.log("Kitchen Chaos запущен на порту " + PORT);
});
