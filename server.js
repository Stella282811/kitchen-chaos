const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));

const rooms = new Map();
const makeCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
const spots = {
  tomato: { x: -3, z: -1, label: "Помидор" },
  lettuce: { x: 3, z: -1, label: "Салат" }
};
function newRoom() {
  return {
    players: {},
    ingredients: {
      tomato: { ...spots.tomato, state: "raw" },
      lettuce: { ...spots.lettuce, state: "raw" }
    },
    score: 0,
    order: "Заказ: салат из помидора и зелени",
    notice: "Возьмите ингредиенты и отнесите их на стол выдачи."
  };
}
function snapshot(room) {
  return {
    players: Object.fromEntries(Object.entries(room.players).map(([id,p]) => [id, {
      x:p.x, z:p.z, name:p.name, held:p.held
    }])),
    ingredients: room.ingredients,
    score: room.score,
    order: room.order,
    notice: room.notice
  };
}
function broadcast(code) {
  const room = rooms.get(code);
  if (room) io.to(code).emit("state", snapshot(room));
}
function join(socket, code, name, cb) {
  const room = rooms.get(code);
  if (!room) return cb?.({ok:false,error:"Комната не найдена."});
  if (Object.keys(room.players).length >= 2 && !room.players[socket.id])
    return cb?.({ok:false,error:"В комнате уже два игрока."});
  if (socket.data.room && rooms.has(socket.data.room)) {
    const oldCode = socket.data.room;
    const oldRoom = rooms.get(oldCode);
    delete oldRoom.players[socket.id];
    broadcast(oldCode);
    socket.leave(oldCode);
  }
  const index = Object.keys(room.players).length;
  room.players[socket.id] = {
    x: index === 0 ? -1.5 : 1.5,
    z: 3.3,
    name: String(name || `Повар ${index+1}`).slice(0,18),
    held: null
  };
  socket.data.room = code;
  socket.join(code);
  cb?.({ok:true,code,playerId:socket.id});
  broadcast(code);
}
io.on("connection", socket => {
  socket.on("createRoom", ({name} = {}, cb) => {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    rooms.set(code, newRoom());
    join(socket, code, name, cb);
  });
  socket.on("joinRoom", ({code,name} = {}, cb) => {
    join(socket, String(code || "").trim().toUpperCase(), name, cb);
  });
  socket.on("move", ({x,z} = {}) => {
    const room = rooms.get(socket.data.room);
    const p = room?.players[socket.id];
    if (!p || !Number.isFinite(x) || !Number.isFinite(z)) return;
    p.x = Math.max(-5.1, Math.min(5.1,x));
    p.z = Math.max(-4.1, Math.min(4.1,z));
    broadcast(socket.data.room);
  });
  socket.on("interact", (_, cb) => {
    const code = socket.data.room, room = rooms.get(code), p = room?.players[socket.id];
    if (!p) return;
    const plate = {x:0,z:-3.5};
    if (p.held) {
      if (Math.hypot(p.x-plate.x,p.z-plate.z) < 1.9) {
        room.ingredients[p.held].state = "delivered";
        p.held = null;
        room.notice = "Ингредиент отправлен на стол!";
        const allDone = Object.values(room.ingredients).every(i => i.state === "delivered");
        if (allDone) {
          room.score += 100;
          room.order = "Заказ выполнен! +100 очков";
          room.notice = "Отличная работа! Следующий салат уже готов.";
          room.ingredients = {
            tomato: {...spots.tomato,state:"raw"},
            lettuce: {...spots.lettuce,state:"raw"}
          };
        }
      } else {
        const item = room.ingredients[p.held];
        item.state = "raw";
        item.x = p.x;
        item.z = p.z;
        p.held = null;
        room.notice = "Ингредиент положен на пол.";
      }
    } else {
      const candidates = Object.entries(room.ingredients)
        .filter(([,i]) => i.state === "raw")
        .map(([key,i]) => ({key,dist:Math.hypot(p.x-i.x,p.z-i.z)}))
        .filter(i => i.dist < 1.8)
        .sort((a,b) => a.dist-b.dist);
      if (candidates.length) {
        const key = candidates[0].key;
        p.held = key;
        room.ingredients[key].state = "held";
        room.notice = `${spots[key].label} у вас в руках. Отнесите его на стол выдачи.`;
      } else if (Math.hypot(p.x-plate.x,p.z-plate.z) < 1.9) {
        room.notice = "Подойдите к помидору или зелени, чтобы взять ингредиент.";
      } else {
        room.notice = "Подойдите к продукту и нажмите «ВЗЯТЬ / ПОЛОЖИТЬ».";
      }
    }
    broadcast(code);
    cb?.({ok:true});
  });
  socket.on("disconnect", () => {
    const code = socket.data.room, room = rooms.get(code);
    if (!room) return;
    delete room.players[socket.id];
    broadcast(code);
    if (!Object.keys(room.players).length) rooms.delete(code);
  });
});
server.listen(PORT, () => console.log(`Kitchen Chaos listening on ${PORT}`));
