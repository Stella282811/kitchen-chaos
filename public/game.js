import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const socket = io();

const $ = id => document.getElementById(id);

const menu = $("menu");
const lobby = $("lobby");
const game = $("game");

let currentRoom = null;
let currentState = null;
let myPlayer = null;

let scene, camera, renderer;
let playerObjects = {};
let ingredientObjects = {};

let direction = null;
let lastMove = 0;
let moving = false;

const playerName = $("playerName");
const roomInput = $("roomCode");

function showScreen(screen) {
    [menu, lobby, game].forEach(el => el.classList.add("hidden"));
    screen.classList.remove("hidden");
}

function createRoom() {
    socket.emit("createRoom", {
        name: playerName.value || "Повар"
    }, result => {
        if (!result?.ok) {
            $("menuMessage").textContent = result?.error || "Ошибка";
            return;
        }

        currentRoom = result.code;
        $("roomCodeDisplay").textContent = currentRoom;
        showScreen(lobby);
    });
}

function joinRoom() {
    socket.emit("joinRoom", {
        code: roomInput.value.toUpperCase(),
        name: playerName.value || "Повар"
    }, result => {
        if (!result?.ok) {
            $("menuMessage").textContent = result?.error || "Ошибка";
            return;
        }

        currentRoom = result.code;
        $("roomCodeDisplay").textContent = currentRoom;
        showScreen(lobby);
    });
}

$("createBtn").onclick = createRoom;
$("joinBtn").onclick = joinRoom;

$("copyBtn").onclick = async () => {
    const link = location.origin + location.pathname + "?room=" + currentRoom;

    try {
        await navigator.clipboard.writeText(link);
        $("copyBtn").textContent = "СКОПИРОВАНО!";
    } catch {
        prompt("Скопируйте ссылку:", link);
    }
};

$("startBtn").onclick = () => {
    socket.emit("startGame", {}, result => {
        if (!result?.ok) {
            $("lobbyMessage").textContent = result?.error || "Ошибка";
        }
    });
};

socket.on("state", state => {
    currentState = state;

    const players = Object.values(state.players || {});
    const isHost = state.hostId === socket.id;

    $("playersCount").textContent = `Игроки: ${players.length}/2`;

    $("playersList").innerHTML = players
        .map((p, i) => `<p>${i + 1}. ${escapeHTML(p.name)}</p>`)
        .join("");

    $("startBtn").classList.toggle(
        "hidden",
        !isHost || state.started
    );

    $("startBtn").disabled = players.length !== 2;

    if (state.started) {
        $("order").textContent = state.order;
        $("notice").textContent = state.notice;
        $("score").textContent = state.score;

        showScreen(game);

        if (!renderer) {
            init3D();
        }

        updateWorld();
    } else {
        $("lobbyMessage").textContent =
            players.length === 2
                ? "Оба повара готовы! Можно начинать."
                : "Ожидаем второго повара...";

        showScreen(lobby);
    }
});

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// Создание 3D-кухни
function init3D() {
    const container = $("game3d");

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bd5ed);

    camera = new THREE.PerspectiveCamera(
        45,
        container.clientWidth / container.clientHeight,
        0.1,
        100
    );

    camera.position.set(0, 13, 13);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({
        antialias: true
    });

    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);

    renderer.shadowMap.enabled = true;

    container.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(
        0xffffff,
        0x776655,
        2
    );

    scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(5, 10, 5);
    sun.castShadow = true;

    scene.add(sun);

    // Пол кухни
    const floor = new THREE.Mesh(
        new THREE.BoxGeometry(12, 0.3, 9),
        new THREE.MeshStandardMaterial({ color: 0xd6ad78 })
    );

    floor.position.y = -0.2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Плитка
    for (let x = -5; x <= 5; x++) {
        for (let z = -4; z <= 4; z++) {
            const tile = new THREE.Mesh(
                new THREE.BoxGeometry(0.95, 0.02, 0.95),
                new THREE.MeshStandardMaterial({
                    color: (x + z) % 2 === 0 ? 0xf2dfbd : 0xe8cea7
                })
            );

            tile.position.set(x, -0.025, z);
            scene.add(tile);
        }
    }

    // Стены
    addBox(12, 2, 0.3, 0, 1, -4.5, 0xf4e4ca);
    addBox(0.3, 2, 9, -6, 1, 0, 0xf4e4ca);
    addBox(0.3, 2, 9, 6, 1, 0, 0xf4e4ca);

    // Центральный рабочий стол
    addBox(3, 0.7, 1.2, 0, 0.35, -2.7, 0x81502c);
    addBox(3.1, 0.12, 1.3, 0, 0.76, -2.7, 0xd9a66c);

    // Разделочные столы
    addBox(1.7, 0.7, 1.3, -4.5, 0.35, -2, 0x8b572f);
    addBox(1.7, 0.7, 1.3, 4.5, 0.35, -2, 0x8b572f);

    // Плиты
    addBox(1.7, 0.7, 1.3, -4.5, 0.35, 2, 0x444444);
    addBox(1.7, 0.7, 1.3, 4.5, 0.35, 2, 0x444444);

    // Конфорки
    for (const x of [-4.5, 4.5]) {
        const burner = new THREE.Mesh(
            new THREE.CylinderGeometry(0.38, 0.38, 0.08, 32),
            new THREE.MeshStandardMaterial({ color: 0x222222 })
        );

        burner.position.set(x, 0.76, 2);
        scene.add(burner);
    }

    createIngredient("tomato", 180, 180);
    createIngredient("lettuce", 620, 180);

    animate();
}

function addBox(width, height, depth, x, y, z, color) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color })
    );

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    scene.add(mesh);

    return mesh;
}

// Создание объёмного продукта
function createIngredient(name, x, y) {
    let object;

    if (name === "tomato") {
        object = new THREE.Group();

        const tomato = new THREE.Mesh(
            new THREE.SphereGeometry(0.3, 24, 24),
            new THREE.MeshStandardMaterial({ color: 0xe53935 })
        );

        tomato.scale.set(1, 0.8, 1);
        object.add(tomato);

        const leaf = new THREE.Mesh(
            new THREE.ConeGeometry(0.12, 0.2, 5),
            new THREE.MeshStandardMaterial({ color: 0x2e8b36 })
        );

        leaf.position.y = 0.27;
        object.add(leaf);
    } else {
        object = new THREE.Group();

        for (let i = 0; i < 5; i++) {
            const leaf = new THREE.Mesh(
                new THREE.SphereGeometry(0.25, 16, 16),
                new THREE.MeshStandardMaterial({ color: 0x62b84d })
            );

            leaf.scale.set(1, 0.4, 1);
            leaf.position.set(
                Math.cos(i * 1.25) * 0.15,
                0,
                Math.sin(i * 1.25) * 0.15
            );

            object.add(leaf);
        }
    }

    object.userData.name = name;

    scene.add(object);

    ingredientObjects[name] = object;

    return object;
}

// Создание повара
function createChef(color) {
    const chef = new THREE.Group();

    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.32, 0.65, 20),
        new THREE.MeshStandardMaterial({ color })
    );

    body.position.y = 0.65;
    chef.add(body);

    const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0xffd2a0 })
    );

    head.position.y = 1.18;
    chef.add(head);

    const hat = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0xffffff })
    );

    hat.scale.y = 0.65;
    hat.position.y = 1.48;
    chef.add(hat);

    const face = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.05, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x222222 })
    );

    face.position.set(0, 1.17, 0.26);
    chef.add(face);

    return chef;
}

// Обновление объектов по данным сервера
function updateWorld() {
    if (!scene || !currentState) return;

    const players = currentState.players || {};

    Object.entries(players).forEach(([id, player], index) => {
        if (!playerObjects[id]) {
            playerObjects[id] = createChef(
                index === 0 ? 0x2196f3 : 0xffc107
            );

            scene.add(playerObjects[id]);
        }

        const object = playerObjects[id];

        object.position.set(
            (player.x - 400) / 100,
            0,
            (player.y - 300) / 100
        );

        if (player.held) {
            object.userData.held = player.held;
        } else {
            object.userData.held = null;
        }
    });

    Object.entries(ingredientObjects).forEach(([name, object]) => {
        const item = currentState.ingredients?.[name];

        if (!item) return;

        object.visible = item.state !== "delivered" &&
                         item.state !== "held";

        if (object.visible) {
            object.position.set(
                (item.x - 400) / 100,
                0.45,
                (item.y - 300) / 100
            );
        }
    });

    $("score").textContent = currentState.score;
    $("order").textContent = currentState.order;
    $("notice").textContent = currentState.notice;
}

function animate() {
    requestAnimationFrame(animate);

    if (currentState?.started) {
        updateMovement();
    }

    if (renderer) {
        renderer.render(scene, camera);
    }
}

// Управление
function updateMovement() {
    const player = currentState?.players?.[socket.id];

    if (!player) return;

    let dx = 0;
    let dy = 0;

    if (direction === "up") dy = -1;
    if (direction === "down") dy = 1;
    if (direction === "left") dx = -1;
    if (direction === "right") dx = 1;

    if (dx === 0 && dy === 0) return;

    const now = Date.now();

    if (now - lastMove < 65) return;

    lastMove = now;

    const length = Math.hypot(dx, dy);

    socket.emit("move", {
        x: player.x + dx / length * 7,
        y: player.y + dy / length * 7
    });
}

document.querySelectorAll("[data-dir]").forEach(button => {
    button.addEventListener("pointerdown", event => {
        event.preventDefault();
        direction = button.dataset.dir;
    });

    ["pointerup", "pointercancel", "pointerleave"].forEach(eventName => {
        button.addEventListener(eventName, () => {
            if (direction === button.dataset.dir) {
                direction = null;
            }
        });
    });
});

$("actionBtn").addEventListener("click", () => {
    socket.emit("interact", {}, result => {
        if (!result?.ok) {
            $("notice").textContent = "Нельзя выполнить действие.";
        }
    });
});

document.addEventListener("keydown", event => {
    const keys = {
        ArrowUp: "up",
        w: "up",
        ArrowDown: "down",
        s: "down",
        ArrowLeft: "left",
        a: "left",
        ArrowRight: "right",
        d: "right"
    };

    if (keys[event.key]) direction = keys[event.key];

    if (event.code === "Space" && !event.repeat) {
        $("actionBtn").click();
    }
});

document.addEventListener("keyup", () => {
    direction = null;
});

window.addEventListener("resize", () => {
    if (!renderer) return;

    const container = $("game3d");

    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(
        container.clientWidth,
        container.clientHeight
    );
});

// Подключение по приглашению
const params = new URLSearchParams(location.search);
const inviteCode = params.get("room");

if (inviteCode) {
    roomInput.value = inviteCode.toUpperCase();
}
