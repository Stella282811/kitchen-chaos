import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const socket = io();
const $ = id => document.getElementById(id);
let myId = null, roomCode = null, state = null;
const lobby = $("lobby"), game = $("game"), error = $("error");
function enter(result) {
  if (!result?.ok) { error.textContent = result?.error || "Не удалось подключиться"; return; }
  roomCode = result.code; myId = result.playerId;
  lobby.classList.add("hidden"); game.classList.remove("hidden");
  $("roomLabel").textContent = "Комната: " + roomCode;
  $("share").value = location.origin + "/?room=" + roomCode;
  history.replaceState({}, "", "/?room=" + roomCode);
}
$("create").onclick = () => socket.emit("createRoom", {name:$("name").value.trim() || "Повар"}, enter);
$("join").onclick = () => socket.emit("joinRoom", {
  name:$("name").value.trim() || "Повар",
  code:$("roomCode").value || new URLSearchParams(location.search).get("room")
}, enter);
const inviteCode = new URLSearchParams(location.search).get("room");
if (inviteCode) $("roomCode").value = inviteCode;

socket.on("state", s => {
  state = s;
  $("score").textContent = s.score;
  $("order").textContent = s.order;
  $("notice").textContent = s.notice;
  renderState();
});

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bcbd2);
const camera = new THREE.OrthographicCamera(-8,8,6,-6,.1,100);
camera.position.set(0,11,10); camera.lookAt(0,0,0);
const renderer = new THREE.WebGLRenderer({canvas:$("world"),antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
scene.add(new THREE.HemisphereLight(0xffffff,0x657080,2));
const sun = new THREE.DirectionalLight(0xffffff,2);
sun.position.set(-4,9,5); scene.add(sun);
const material = c => new THREE.MeshStandardMaterial({color:c,roughness:.85});
function box(w,h,d,color,x,y,z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(color));
  m.position.set(x,y,z); scene.add(m); return m;
}
box(12,.3,10,0x6e8490,0,-.25,0);
for(let x=-5.5;x<=5.5;x+=1) for(let z=-4.5;z<=4.5;z+=1)
  box(.96,.025,.96,(Math.round(x+z)%2?0xe9d8b8:0xd9c5a2),x,-.07,z);
box(12,.5,.35,0x52616c,0,.2,-5); box(12,.5,.35,0x52616c,0,.2,5);
box(.35,.5,10,0x52616c,-6,.2,0); box(.35,.5,10,0x52616c,6,.2,0);
// Ingredient counters and serving counter
box(2.1,.8,1.1,0x76513b,-3,.35,-1); box(2.1,.8,1.1,0x76513b,3,.35,-1);
box(2.3,.8,1.1,0x547b91,0,.35,-3.6);
box(.85,.9,.85,0xc65b4b,-3,.85,-1); box(.85,.9,.85,0x6cae65,3,.85,-1);
box(.8,.15,.8,0xf4e9d5,0,.85,-3.6);
function sphere(color,r=.28) {
 const m = new THREE.Mesh(new THREE.SphereGeometry(r,20,16),material(color)); scene.add(m); return m;
}
const tomato=sphere(0xe84d3d), lettuce=sphere(0x71c65d,.32);
tomato.position.set(-3,1.05,-1); lettuce.position.set(3,1.05,-1);
const plateRing = new THREE.Mesh(new THREE.TorusGeometry(.38,.05,8,24),material(0xffffff));
plateRing.rotation.x=Math.PI/2; plateRing.position.set(0,.98,-3.6); scene.add(plateRing);
const playerMeshes = new Map();
function makeChef(color) {
 const group = new THREE.Group();
 const body = new THREE.Mesh(new THREE.CapsuleGeometry(.32,.55,4,8),material(color)); body.position.y=.55; group.add(body);
 const hat = new THREE.Mesh(new THREE.CylinderGeometry(.28,.34,.28,12),material(0xffffff)); hat.position.y=1.08; group.add(hat);
 const face = new THREE.Mesh(new THREE.SphereGeometry(.2,12,12),material(0xffd5b0)); face.position.set(0,.83,.27); group.add(face);
 scene.add(group); return group;
}
function renderState() {
 if (!state) return;
 for (const [id,p] of Object.entries(state.players)) {
   if (!playerMeshes.has(id)) playerMeshes.set(id,makeChef(id===myId?0xffb84d:0x73a8ff));
   const g=playerMeshes.get(id); g.position.set(p.x,0,p.z);
 }
 for (const [id,g] of playerMeshes) if (!state.players[id]) {scene.remove(g);playerMeshes.delete(id);}
 const t=state.ingredients.tomato, l=state.ingredients.lettuce;
 tomato.visible=t.state==="raw"; tomato.position.set(t.x,1.05,t.z);
 lettuce.visible=l.state==="raw"; lettuce.position.set(l.x,1.05,l.z);
}
$("action").onclick=()=>socket.emit("interact",{});
$("copy").onclick=async()=>{
 try { await navigator.clipboard.writeText($("share").value); $("copy").textContent="Скопировано!"; }
 catch { $("share").select(); document.execCommand("copy"); $("copy").textContent="Скопировано!"; }
};
const held={up:false,down:false,left:false,right:false};
document.querySelectorAll("[data-move]").forEach(btn=>{
 const key=btn.dataset.move;
 const down=e=>{e.preventDefault();held[key]=true;};
 const up=e=>{e.preventDefault();held[key]=false;};
 btn.addEventListener("pointerdown",down); btn.addEventListener("pointerup",up);
 btn.addEventListener("pointerleave",up); btn.addEventListener("pointercancel",up);
});
function moveLoop(){
 if(myId && state?.players?.[myId]){
   const p=state.players[myId];
   let dx=(held.right?1:0)-(held.left?1:0), dz=(held.down?1:0)-(held.up?1:0);
   if(dx||dz){const n=Math.hypot(dx,dz);socket.emit("move",{x:p.x+dx/n*.17,z:p.z+dz/n*.17});}
 }
 setTimeout(moveLoop,55);
}
function resize(){
 const w=$("stage").clientWidth,h=$("stage").clientHeight;
 renderer.setSize(w,h,false); const aspect=w/h;
 camera.left=-6*aspect/1.2; camera.right=6*aspect/1.2;
 camera.top=6; camera.bottom=-6; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($("stage")); resize();
function animate(){requestAnimationFrame(animate);renderer.render(scene,camera);}
animate(); moveLoop();
