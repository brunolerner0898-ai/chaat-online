// =============================================================
//  SERVIDOR DO CHAT  (versão 4: administrador da sala)
//  - Express: entrega os arquivos do site e recebe uploads
//  - Socket.IO: conexão em tempo real (mensagens, online, digitando, reações)
//  - Multer: salva os arquivos enviados na pasta /uploads
//  - Dados (salas e mensagens) ficam em arquivos JSON na pasta /data
//  - Quem cria a sala recebe uma "chave de admin" secreta e pode
//    expulsar, banir e apagar mensagens.
// =============================================================

const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3000;
// ID do "Login com Google". Se não for configurado, o botão do Google não aparece.
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const MAX_FILE_MB = 25;            // tamanho máximo de cada arquivo
const MAX_HISTORY = 300;           // quantas mensagens guardar por sala

const DATA_DIR = path.join(__dirname, "data");
const UPLOAD_DIR = path.join(__dirname, "uploads");
const ROOMS_FILE = path.join(DATA_DIR, "rooms.json");
const MESSAGES_FILE = path.join(DATA_DIR, "messages.json");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- "Banco de dados" simples em JSON ----------
function loadJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
function saveJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// rooms: { salaId: { id, name, passwordHash, adminKeyHash, avatars, banned, createdAt } }
const rooms = loadJSON(ROOMS_FILE, {});
const messages = loadJSON(MESSAGES_FILE, {}); // { salaId: [mensagens...] }

// Salva no disco com um pequeno atraso para não gravar a cada mensagem
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveJSON(ROOMS_FILE, rooms);
    saveJSON(MESSAGES_FILE, messages);
  }, 500);
}

// ---------- Funções auxiliares ----------
const newId = (bytes = 6) => crypto.randomBytes(bytes).toString("hex");
const hash = (txt) => crypto.createHash("sha256").update("chat-salt:" + txt).digest("hex");
const clean = (txt, max) => String(txt || "").trim().slice(0, max);
const mesmoNome = (a, b) => a.toLowerCase() === b.toLowerCase();

// Aceita só dois tipos de foto de perfil:
//  1) foto do Google (endereço https://...googleusercontent.com)
//  2) foto enviada pela pessoa, já reduzida pelo navegador (data:image/...)
function validAvatar(url) {
  url = String(url || "");
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length < 80000) return url;
  try {
    const u = new URL(url);
    if (u.protocol === "https:" && u.hostname.endsWith(".googleusercontent.com")) return url;
  } catch {}
  return null;
}

function addMessage(roomId, msg) {
  if (!messages[roomId]) messages[roomId] = [];
  messages[roomId].push(msg);
  if (messages[roomId].length > MAX_HISTORY) messages[roomId].shift();
  scheduleSave();
  io.to(roomId).emit("message", msg);
}

// Sessões ativas: token -> { roomId, name, socketId, clientId, isAdmin }
// O token prova que a pessoa entrou na sala (usado no upload).
const sessions = new Map();

function sessoesDaSala(roomId) {
  return [...sessions.values()].filter((s) => s.roomId === roomId);
}

// Lista de quem está online: [{ name, admin }]
function onlineUsers(roomId) {
  const porNome = new Map();
  for (const s of sessoesDaSala(roomId)) {
    porNome.set(s.name, (porNome.get(s.name) || false) || s.isAdmin);
  }
  return [...porNome]
    .map(([name, admin]) => ({ name, admin }))
    .sort((a, b) => b.admin - a.admin || a.name.localeCompare(b.name));
}

function avisarOnline(roomId) {
  io.to(roomId).emit("online", onlineUsers(roomId));
}

// Manda a lista de banidos só para os admins da sala
function avisarBanidos(roomId) {
  const room = rooms[roomId];
  for (const s of sessoesDaSala(roomId)) {
    if (s.isAdmin) io.to(s.socketId).emit("banned-list", room.banned.names);
  }
}

// Tira alguém da sala agora (todas as abas abertas com aquele apelido)
function expulsar(roomId, name, motivo, acao) {
  let alguem = false;
  for (const s of sessoesDaSala(roomId)) {
    if (!mesmoNome(s.name, name) || s.isAdmin) continue;
    s.expulso = acao; // "foi expulso(a)" ou "foi banido(a)"
    const sock = io.sockets.sockets.get(s.socketId);
    if (sock) {
      sock.emit("kicked", { motivo });
      sock.disconnect(true);
    }
    alguem = true;
  }
  return alguem;
}

// ---------- Express ----------
const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Emojis coloridos (Twemoji) servidos pelo nosso próprio servidor.
// Assim eles aparecem coloridos até no Windows 7, sem depender de outro site.
app.get("/twemoji.js", (req, res) =>
  res.sendFile(require.resolve("@twemoji/api/dist/twemoji.min.js"))
);
app.use(
  "/twemoji/svg",
  express.static(path.dirname(require.resolve("@twemoji/svg/2764.svg")), { maxAge: "30d" })
);

// Arquivos enviados: imagens abrem no navegador, o resto vira download
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    setHeaders(res, filePath) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (!/\.(png|jpe?g|gif|webp)$/i.test(filePath)) {
        res.setHeader("Content-Disposition", "attachment");
      }
    },
  })
);

// Configurações que o navegador precisa saber (ex: se o login Google está ligado)
app.get("/api/config", (req, res) => {
  res.json({ googleClientId: GOOGLE_CLIENT_ID || null });
});

// Criar sala nova. Quem cria recebe a chave secreta de administrador.
app.post("/api/rooms", (req, res) => {
  const name = clean(req.body.name, 40) || "Minha sala";
  const password = clean(req.body.password, 64);
  const id = newId(4);
  const adminKey = newId(16);
  rooms[id] = {
    id,
    name,
    passwordHash: password ? hash(password) : null,
    adminKeyHash: hash(adminKey), // guardamos só o "hash", nunca a chave em si
    avatars: {},
    banned: { names: [], clients: [] },
    createdAt: Date.now(),
  };
  messages[id] = [];
  scheduleSave();
  res.json({ id, name, hasPassword: !!password, adminKey });
});

// Ver informações públicas de uma sala (usado pelo link de convite)
app.get("/api/rooms/:id", (req, res) => {
  const room = rooms[req.params.id];
  if (!room) return res.status(404).json({ error: "Sala não encontrada" });
  res.json({ id: room.id, name: room.name, hasPassword: !!room.passwordHash });
});

// Upload de arquivo
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
      cb(null, Date.now() + "-" + newId(8) + ext);
    },
  }),
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024 },
});

app.post("/api/upload", (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      const msg = err.code === "LIMIT_FILE_SIZE"
        ? `Arquivo maior que ${MAX_FILE_MB} MB`
        : "Falha no upload";
      return res.status(400).json({ error: msg });
    }
    const session = sessions.get(req.body.token);
    if (!session || !req.file) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: "Sessão inválida" });
    }
    // multer lê o nome em latin1; convertemos para acentos funcionarem
    const originalName = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    addMessage(session.roomId, {
      id: newId(),
      type: "file",
      author: session.name,
      time: Date.now(),
      reactions: {},
      file: {
        url: "/uploads/" + req.file.filename,
        name: clean(originalName, 120),
        size: req.file.size,
        isImage: /^image\/(png|jpe?g|gif|webp)$/.test(req.file.mimetype),
      },
    });
    res.json({ ok: true });
  });
});

// ---------- Socket.IO (tempo real) ----------
io.on("connection", (socket) => {
  let token = null; // sessão deste navegador

  // Atalho: devolve a sessão só se a pessoa for admin
  const sessaoAdmin = () => {
    const s = sessions.get(token);
    return s && s.isAdmin ? s : null;
  };

  // Entrar numa sala
  socket.on("join", ({ roomId, name, password, avatar, adminKey, clientId } = {}, reply) => {
    if (typeof reply !== "function") return;
    const room = rooms[roomId];
    name = clean(name, 24);
    clientId = clean(clientId, 40);
    if (!room) return reply({ error: "Sala não encontrada" });
    if (!name) return reply({ error: "Digite um apelido" });
    if (room.passwordHash && hash(clean(password, 64)) !== room.passwordHash) {
      return reply({ error: "Senha incorreta" });
    }

    const isAdmin = !!adminKey && hash(clean(adminKey, 64)) === room.adminKeyHash;
    if (!room.banned) room.banned = { names: [], clients: [] };

    if (!isAdmin) {
      const banido =
        room.banned.names.some((n) => mesmoNome(n, name)) ||
        (clientId && room.banned.clients.includes(clientId));
      if (banido) return reply({ error: "Você foi banido desta sala 🚫" });
    }

    // Impede duas pessoas diferentes de usarem o mesmo apelido ao mesmo tempo
    const emUso = sessoesDaSala(roomId).some(
      (s) => mesmoNome(s.name, name) && s.clientId !== clientId
    );
    if (emUso) return reply({ error: "Esse apelido já está em uso nesta sala" });

    // Guarda a foto da pessoa nesta sala (ou apaga, se ela tirou a foto)
    if (!room.avatars) room.avatars = {};
    const foto = validAvatar(avatar);
    if (foto) room.avatars[name] = foto;
    else delete room.avatars[name];
    scheduleSave();

    token = newId(16);
    sessions.set(token, { roomId, name, socketId: socket.id, clientId, isAdmin });
    socket.join(roomId);

    reply({
      token,
      isAdmin,
      room: { id: room.id, name: room.name },
      history: messages[roomId] || [],
      avatars: room.avatars,
    });

    io.to(roomId).emit("avatars", room.avatars);
    addMessage(roomId, { id: newId(), type: "system", text: `${name} entrou na sala`, time: Date.now() });
    avisarOnline(roomId);
    if (isAdmin) socket.emit("banned-list", room.banned.names);
  });

  // Mensagem de texto
  socket.on("message", (text) => {
    const s = sessions.get(token);
    text = clean(text, 4000);
    if (!s || !text) return;
    addMessage(s.roomId, { id: newId(), type: "text", author: s.name, text, time: Date.now(), reactions: {} });
  });

  // Reagir a uma mensagem com um emoji (clicar de novo remove a reação)
  socket.on("react", ({ msgId, emoji } = {}) => {
    const s = sessions.get(token);
    emoji = clean(emoji, 16);
    if (!s || !emoji) return;
    const msg = (messages[s.roomId] || []).find((m) => m.id === msgId);
    if (!msg || msg.type === "system") return;

    if (!msg.reactions) msg.reactions = {};
    const quem = msg.reactions[emoji] || [];
    if (quem.includes(s.name)) {
      msg.reactions[emoji] = quem.filter((n) => n !== s.name);
      if (!msg.reactions[emoji].length) delete msg.reactions[emoji];
    } else {
      if (Object.keys(msg.reactions).length >= 20 && !msg.reactions[emoji]) return;
      msg.reactions[emoji] = [...quem, s.name];
    }
    scheduleSave();
    io.to(s.roomId).emit("reaction", { msgId, reactions: msg.reactions });
  });

  // ===== Comandos do administrador =====

  // Expulsar: tira a pessoa agora, mas ela pode voltar pelo convite
  socket.on("kick", ({ name } = {}) => {
    const s = sessaoAdmin();
    if (!s || !name || mesmoNome(name, s.name)) return;
    expulsar(s.roomId, name, "Você foi expulso da sala pelo administrador.", "foi expulso(a)");
  });

  // Banir: tira a pessoa e impede que ela volte (pelo apelido e pelo navegador)
  socket.on("ban", ({ name } = {}) => {
    const s = sessaoAdmin();
    name = clean(name, 24);
    if (!s || !name || mesmoNome(name, s.name)) return;
    const room = rooms[s.roomId];

    if (!room.banned.names.some((n) => mesmoNome(n, name))) room.banned.names.push(name);
    for (const outra of sessoesDaSala(s.roomId)) {
      if (mesmoNome(outra.name, name) && outra.clientId && !room.banned.clients.includes(outra.clientId)) {
        room.banned.clients.push(outra.clientId);
      }
    }
    // Guardamos qual navegador pertence a qual nome, para poder desbanir depois
    room.banned.clientNames = room.banned.clientNames || {};
    for (const outra of sessoesDaSala(s.roomId)) {
      if (mesmoNome(outra.name, name) && outra.clientId) room.banned.clientNames[outra.clientId] = name;
    }
    scheduleSave();

    expulsar(s.roomId, name, "Você foi banido desta sala 🚫", "foi banido(a)");
    avisarBanidos(s.roomId);
  });

  // Desbanir
  socket.on("unban", ({ name } = {}) => {
    const s = sessaoAdmin();
    if (!s || !name) return;
    const b = rooms[s.roomId].banned;
    b.names = b.names.filter((n) => !mesmoNome(n, name));
    const nomesDosClientes = b.clientNames || {};
    b.clients = b.clients.filter((c) => !nomesDosClientes[c] || !mesmoNome(nomesDosClientes[c], name));
    scheduleSave();
    avisarBanidos(s.roomId);
  });

  // Apagar uma mensagem (de qualquer pessoa)
  socket.on("delete-message", ({ msgId } = {}) => {
    const s = sessaoAdmin();
    if (!s) return;
    const lista = messages[s.roomId] || [];
    const i = lista.findIndex((m) => m.id === msgId);
    if (i === -1) return;
    const [apagada] = lista.splice(i, 1);
    // Se era um arquivo, apaga também do disco
    if (apagada.type === "file") {
      fs.unlink(path.join(UPLOAD_DIR, path.basename(apagada.file.url)), () => {});
    }
    scheduleSave();
    io.to(s.roomId).emit("message-deleted", msgId);
  });

  // "Fulano está digitando..."
  socket.on("typing", (isTyping) => {
    const s = sessions.get(token);
    if (s) socket.to(s.roomId).emit("typing", { name: s.name, isTyping: !!isTyping });
  });

  // Saiu (fechou a aba, caiu a internet, foi expulso etc.)
  socket.on("disconnect", () => {
    const s = sessions.get(token);
    if (!s) return;
    sessions.delete(token);
    socket.to(s.roomId).emit("typing", { name: s.name, isTyping: false });
    // Se ainda tem outra aba aberta com o mesmo nome, não avisa que saiu
    const aindaOnline = sessoesDaSala(s.roomId).some((o) => o.name === s.name);
    if (!aindaOnline) {
      const texto = s.expulso ? `${s.name} ${s.expulso}` : `${s.name} saiu da sala`;
      addMessage(s.roomId, { id: newId(), type: "system", text: texto, time: Date.now() });
    }
    avisarOnline(s.roomId);
  });
});

server.listen(PORT, () => {
  console.log(`Chat rodando em http://localhost:${PORT}`);
  if (!GOOGLE_CLIENT_ID) console.log("(Login com Google desligado: variável GOOGLE_CLIENT_ID não definida)");
});
