// =============================================================
//  LADO DO NAVEGADOR  (versão 2: fotos, emojis e reações)
//  Controla as telas, conversa com o servidor e desenha as mensagens
// =============================================================

const $ = (id) => document.getElementById(id);
const socket = io(); // conecta no servidor em tempo real

let meuNome = "";
let meuToken = "";
let salaAtual = null;
let historico = [];   // todas as mensagens da sala (para redesenhar quando preciso)
let fotos = {};       // { apelido: endereço da foto }
let minhaFoto = localStorage.getItem("avatar") || "";
let souAdmin = false;
let foiExpulso = false;

// Identificador deste navegador (usado para o banimento funcionar mesmo trocando de apelido)
let clientId = localStorage.getItem("client-id");
if (!clientId) {
  clientId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("client-id", clientId);
}

// Chaves de administrador ficam guardadas no navegador de quem criou a sala
function chavesAdmin() {
  try { return JSON.parse(localStorage.getItem("chaves-admin")) || {}; } catch { return {}; }
}
function guardarChaveAdmin(salaId, chave) {
  const todas = chavesAdmin();
  todas[salaId] = chave;
  localStorage.setItem("chaves-admin", JSON.stringify(todas));
}

// ---------- Utilidades ----------
function mostrarErro(texto) { $("erro").textContent = texto || ""; }

function aviso(texto) {
  const el = $("aviso");
  el.textContent = texto;
  el.classList.remove("oculto");
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => el.classList.add("oculto"), 2500);
}

function hora(ms) {
  return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function tamanho(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 ** 2).toFixed(1) + " MB";
}

// Cria um elemento HTML de forma segura (textContent nunca executa código)
function criar(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

// ---------- Avatares (fotos de perfil) ----------
// Gera sempre a mesma cor para o mesmo nome
function corDoNome(nome) {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.codePointAt(0)) % 360;
  return `hsl(${h} 55% 48%)`;
}

function iniciais(nome) {
  const partes = nome.trim().split(/\s+/);
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : [...nome].slice(0, 2).join("");
  return letras.toUpperCase();
}

// Cria o círculo com a foto; se não houver foto (ou ela falhar), mostra as iniciais
function criarAvatar(nome, foto, classeExtra = "") {
  const bolinhaIniciais = () => {
    const div = criar("div", "avatar " + classeExtra, iniciais(nome || "?"));
    div.style.background = corDoNome(nome || "?");
    return div;
  };
  if (!foto) return bolinhaIniciais();

  const img = criar("img", "avatar " + classeExtra);
  img.src = foto;
  img.alt = nome;
  img.referrerPolicy = "no-referrer"; // necessário para fotos do Google carregarem
  img.onerror = () => img.replaceWith(bolinhaIniciais());
  return img;
}

function atualizarPreviewAvatar() {
  const nome = $("apelido").value.trim() || "?";
  const alvo = $("preview-avatar");
  alvo.innerHTML = "";
  alvo.appendChild(criarAvatar(nome, minhaFoto));
  $("btn-tirar-foto").classList.toggle("oculto", !minhaFoto);
}

// Reduz a foto escolhida para 128x128 (recorte quadrado no centro)
function reduzirFoto(arquivo) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      canvas.getContext("2d").drawImage(
        img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 128, 128
      );
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(arquivo);
  });
}

const escolherFoto = () => $("input-foto").click();
$("btn-foto").onclick = escolherFoto;
$("btn-escolher-foto").onclick = escolherFoto;
$("input-foto").onchange = async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  try {
    minhaFoto = await reduzirFoto(arquivo);
    localStorage.setItem("avatar", minhaFoto);
    atualizarPreviewAvatar();
  } catch {
    mostrarErro("Não consegui abrir essa imagem");
  }
};
$("btn-tirar-foto").onclick = () => {
  minhaFoto = "";
  localStorage.removeItem("avatar");
  atualizarPreviewAvatar();
};

// ---------- Login com Google (só pega nome e foto) ----------
// Lê o "crachá" (JWT) que o Google devolve e extrai os dados dele
function lerCrachaGoogle(token) {
  const parte = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(parte), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function prepararGoogle() {
  const config = await fetch("/api/config").then((r) => r.json()).catch(() => ({}));
  if (!config.googleClientId) return; // login Google não configurado

  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.onload = () => {
    google.accounts.id.initialize({
      client_id: config.googleClientId,
      callback: ({ credential }) => {
        const dados = lerCrachaGoogle(credential);
        if (dados.picture) {
          minhaFoto = dados.picture;
          localStorage.setItem("avatar", minhaFoto);
        }
        if (!$("apelido").value.trim() && dados.given_name) {
          $("apelido").value = dados.given_name.slice(0, 24);
        }
        atualizarPreviewAvatar();
        aviso("Foto do Google carregada!");
      },
    });
    google.accounts.id.renderButton($("google-btn"), {
      theme: "filled_black", size: "medium", shape: "pill", text: "signin_with", locale: "pt-BR",
    });
  };
  document.head.appendChild(script);
}
prepararGoogle();

// ---------- Tela de entrada ----------
// Se a URL tiver ?sala=xxxx, a pessoa veio por um convite
const parametros = new URLSearchParams(location.search);
const salaDoConvite = parametros.get("sala");
// Link de admin (?sala=xxx&admin=chave): guarda a chave e tira ela da barra de endereço
if (salaDoConvite && parametros.get("admin")) {
  guardarChaveAdmin(salaDoConvite, parametros.get("admin"));
  history.replaceState(null, "", "/?sala=" + salaDoConvite);
}
$("apelido").value = localStorage.getItem("apelido") || "";
$("apelido").addEventListener("input", atualizarPreviewAvatar);
atualizarPreviewAvatar();

async function prepararConvite() {
  if (!salaDoConvite) return;
  const resp = await fetch("/api/rooms/" + encodeURIComponent(salaDoConvite));
  if (!resp.ok) {
    mostrarErro("Esse convite não é válido (a sala pode ter sido apagada). Crie uma sala nova.");
    history.replaceState(null, "", "/");
    return;
  }
  const sala = await resp.json();
  $("convite-info").textContent = `Você foi convidado para a sala "${sala.name}"`;
  $("convite-info").classList.remove("oculto");
  $("bloco-criar").classList.add("oculto");
  $("bloco-entrar").classList.remove("oculto");
  $("label-senha").classList.toggle("oculto", !sala.hasPassword);
}
prepararConvite();

$("btn-voltar").onclick = () => { location.href = "/"; };

$("btn-criar").onclick = async () => {
  const nome = $("apelido").value.trim();
  if (!nome) return mostrarErro("Digite um apelido");
  const senha = $("senha-nova").value;
  const resp = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: $("nome-sala").value, password: senha }),
  });
  const sala = await resp.json();
  guardarChaveAdmin(sala.id, sala.adminKey); // quem cria a sala é o admin
  entrar(sala.id, nome, senha);
};

$("btn-entrar").onclick = () => {
  entrar(salaDoConvite, $("apelido").value.trim(), $("senha-entrar").value);
};

// Enter nos campos = clicar no botão visível
document.querySelectorAll("#tela-entrada input").forEach((input) => {
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    (salaDoConvite ? $("btn-entrar") : $("btn-criar")).click();
  });
});

// Pede ao servidor para entrar na sala
function entrar(roomId, name, password) {
  mostrarErro("");
  const adminKey = chavesAdmin()[roomId] || "";
  socket.emit("join", { roomId, name, password, avatar: minhaFoto, adminKey, clientId }, (resp) => {
    if (resp.error) {
      // Se a reconexão falhar (ex: foi banido), volta para a tela de entrada
      if (salaAtual) voltarParaEntrada();
      return mostrarErro(resp.error);
    }

    meuNome = name;
    meuToken = resp.token;
    salaAtual = resp.room;
    fotos = resp.avatars || {};
    historico = resp.history;
    souAdmin = resp.isAdmin;
    foiExpulso = false;
    $("painel-admin").classList.toggle("oculto", !souAdmin);
    $("bloco-banidos").classList.add("oculto");
    localStorage.setItem("apelido", name);
    // Guardamos a senha só nesta aba, para reconectar se a internet cair
    sessionStorage.setItem("senha-" + roomId, password || "");

    history.replaceState(null, "", "/?sala=" + roomId);
    $("titulo-sala").textContent = salaAtual.name;
    $("titulo-sala-topo").textContent = salaAtual.name;
    document.title = salaAtual.name + " — papo.";

    desenharTudo();
    rolarParaFim();

    $("tela-entrada").classList.add("oculto");
    $("tela-chat").classList.remove("oculto");
    $("texto").focus();
  });
}

// Se a conexão cair e voltar, entra de novo automaticamente
socket.on("connect", () => {
  if (salaAtual && !foiExpulso) {
    const senha = sessionStorage.getItem("senha-" + salaAtual.id) || "";
    entrar(salaAtual.id, meuNome, senha);
  }
});

// ---------- Desenhar mensagens ----------
// Mensagem que só tem emojis (até 6) aparece grande
function soEmoji(texto) {
  const qtd = (texto.match(/\p{Extended_Pictographic}/gu) || []).length;
  const sobra = texto.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}‍️\s]/gu, "");
  return qtd > 0 && qtd <= 6 && sobra === "";
}

// Mesma pessoa, com menos de 5 minutos de diferença = mensagens agrupadas
function agrupaCom(anterior, msg) {
  return anterior && anterior.type !== "system" && anterior.author === msg.author &&
    msg.time - anterior.time < 5 * 60 * 1000;
}

function desenharTudo() {
  const lista = $("mensagens");
  lista.innerHTML = "";
  historico.forEach((msg, i) => lista.appendChild(criarMensagem(msg, historico[i - 1])));
}

function criarMensagem(msg, anterior) {
  if (msg.type === "system") return criar("div", "msg-sistema", msg.text);

  const minha = msg.author === meuNome;
  const linha = criar("div", "linha" + (minha ? " minha" : ""));
  if (agrupaCom(anterior, msg)) linha.classList.add("continua");
  linha.dataset.id = msg.id;

  linha.appendChild(criarAvatar(msg.author, fotos[msg.author]));

  const corpo = criar("div", "corpo");
  corpo.appendChild(criar("div", "autor", msg.author));

  const area = criar("div", "bolha-area");
  const bolha = criar("div", "bolha");

  if (msg.type === "text") {
    if (soEmoji(msg.text)) bolha.classList.add("so-emoji");
    bolha.appendChild(document.createTextNode(msg.text));
  }

  if (msg.type === "file") {
    const f = msg.file;
    if (f.isImage) {
      bolha.classList.add("tem-imagem");
      const img = criar("img");
      img.src = f.url;
      img.alt = f.name;
      img.loading = "lazy";
      img.onclick = () => window.open(f.url, "_blank");
      img.onload = rolarSeEstiverNoFim;
      bolha.appendChild(img);
    } else {
      const link = criar("a", "arquivo");
      link.href = f.url;
      link.download = f.name;
      link.appendChild(criar("span", "icone", "📄"));
      const info = criar("span");
      info.appendChild(criar("span", "", f.name));
      info.appendChild(criar("small", "", tamanho(f.size)));
      link.appendChild(info);
      bolha.appendChild(link);
    }
  }

  bolha.appendChild(criar("span", "hora", hora(msg.time)));
  area.appendChild(bolha);

  const btnReagir = criar("button", "btn-reagir", "😊");
  btnReagir.title = "Reagir";
  btnReagir.onclick = (e) => { e.stopPropagation(); abrirBarraReacoes(msg.id, btnReagir); };
  area.appendChild(btnReagir);

  // Só o admin vê a lixeira para apagar qualquer mensagem
  if (souAdmin) {
    const btnApagar = criar("button", "btn-reagir btn-apagar", "🗑️");
    btnApagar.title = "Apagar mensagem";
    btnApagar.onclick = () => {
      if (confirm("Apagar esta mensagem para todos?")) socket.emit("delete-message", { msgId: msg.id });
    };
    area.appendChild(btnApagar);
  }

  corpo.appendChild(area);
  corpo.appendChild(criarReacoes(msg));
  linha.appendChild(corpo);
  return linha;
}

// Os "chips" de reação embaixo da mensagem (ex: ❤️ 2)
function criarReacoes(msg) {
  const caixa = criar("div", "reacoes");
  for (const [emoji, quem] of Object.entries(msg.reactions || {})) {
    const chip = criar("button", "reacao");
    if (quem.includes(meuNome)) chip.classList.add("minha-reacao");
    chip.appendChild(criar("span", "", emoji));
    chip.appendChild(criar("span", "", String(quem.length)));
    chip.title = quem.join(", ");
    chip.onclick = () => reagir(msg.id, emoji);
    caixa.appendChild(chip);
  }
  if (!caixa.children.length) caixa.classList.add("oculto");
  return caixa;
}

function estaNoFim() {
  const l = $("mensagens");
  return l.scrollHeight - l.scrollTop - l.clientHeight < 120;
}
function rolarParaFim() { $("mensagens").scrollTop = $("mensagens").scrollHeight; }
function rolarSeEstiverNoFim() { if (estaNoFim()) rolarParaFim(); }

// Mensagem nova chegando do servidor
socket.on("message", (msg) => {
  const estavaNoFim = estaNoFim() || msg.author === meuNome;
  const anterior = historico[historico.length - 1];
  historico.push(msg);
  $("mensagens").appendChild(criarMensagem(msg, anterior));
  if (estavaNoFim) rolarParaFim();
  if (document.hidden && msg.author && msg.author !== meuNome) {
    document.title = "(nova) " + salaAtual.name;
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && salaAtual) document.title = salaAtual.name + " — papo.";
});

// Alguém trocou de foto: redesenha tudo com as fotos novas
socket.on("avatars", (novas) => {
  fotos = novas || {};
  if (!salaAtual) return;
  const estavaNoFim = estaNoFim();
  desenharTudo();
  if (estavaNoFim) rolarParaFim();
});

// Uma reação mudou: atualiza só os chips daquela mensagem
socket.on("reaction", ({ msgId, reactions }) => {
  const msg = historico.find((m) => m.id === msgId);
  if (!msg) return;
  msg.reactions = reactions;
  const linha = document.querySelector(`.linha[data-id="${msgId}"]`);
  if (linha) linha.querySelector(".reacoes").replaceWith(criarReacoes(msg));
});

function reagir(msgId, emoji) {
  socket.emit("react", { msgId, emoji });
  guardarRecente(emoji);
}

// Lista de quem está online (com foto)
socket.on("online", (pessoas) => {
  $("qtd-online").textContent = pessoas.length;
  const ul = $("lista-online");
  ul.innerHTML = "";
  pessoas.forEach(({ name, admin }) => {
    const li = criar("li");
    const foto = criar("span", "com-status");
    foto.appendChild(criarAvatar(name, fotos[name], "pequeno"));
    li.appendChild(foto);
    li.appendChild(criar("span", "nome", name === meuNome ? name + " (você)" : name));
    if (admin) {
      const coroa = criar("span", "coroa", "👑");
      coroa.title = "Administrador";
      li.appendChild(coroa);
    }

    // Botões de expulsar/banir (só para o admin, e não em si mesmo)
    if (souAdmin && name !== meuNome) {
      const acoes = criar("span", "acoes-admin");
      const kick = criar("button", "", "🦶");
      kick.title = "Expulsar (pode voltar pelo convite)";
      kick.onclick = () => {
        if (confirm(`Expulsar ${name} da sala?`)) socket.emit("kick", { name });
      };
      const ban = criar("button", "", "🚫");
      ban.title = "Banir (não pode mais voltar)";
      ban.onclick = () => {
        if (confirm(`Banir ${name}? Ele(a) não vai conseguir entrar de novo.`)) socket.emit("ban", { name });
      };
      acoes.appendChild(kick);
      acoes.appendChild(ban);
      li.appendChild(acoes);
    }
    ul.appendChild(li);
  });
});

// ---------- Moderação ----------
// Fui expulso ou banido: volto para a tela inicial com o aviso
socket.on("kicked", ({ motivo }) => {
  foiExpulso = true;
  voltarParaEntrada();
  mostrarErro(motivo);
});

// Depois de expulso, o servidor corta a conexão; reconectamos para poder
// entrar em outra sala (sem entrar de novo na mesma automaticamente)
socket.on("disconnect", (motivo) => {
  if (motivo === "io server disconnect") socket.connect();
});

function voltarParaEntrada() {
  salaAtual = null;
  souAdmin = false;
  fecharPaineis();
  $("tela-chat").classList.add("oculto");
  $("tela-entrada").classList.remove("oculto");
  document.title = "Papo — Chat Online";
}

// Uma mensagem foi apagada pelo admin
socket.on("message-deleted", (msgId) => {
  historico = historico.filter((m) => m.id !== msgId);
  const estavaNoFim = estaNoFim();
  desenharTudo();
  if (estavaNoFim) rolarParaFim();
});

// Lista de banidos (só o admin recebe)
socket.on("banned-list", (nomes) => {
  $("bloco-banidos").classList.toggle("oculto", !nomes.length);
  const ul = $("lista-banidos");
  ul.innerHTML = "";
  nomes.forEach((n) => {
    const li = criar("li");
    li.appendChild(criar("span", "", n));
    const b = criar("button", "", "Desbanir");
    b.onclick = () => socket.emit("unban", { name: n });
    li.appendChild(b);
    ul.appendChild(li);
  });
});

// Link de admin: abre a sala como administrador em outro computador
$("btn-link-admin").onclick = async () => {
  const link = location.origin + "/?sala=" + salaAtual.id + "&admin=" + chavesAdmin()[salaAtual.id];
  try {
    await navigator.clipboard.writeText(link);
    aviso("Link de admin copiado. NÃO mande para ninguém!");
  } catch {
    prompt("Seu link de admin (não compartilhe):", link);
  }
};

// ---------- "Fulano está digitando..." ----------
const digitando = new Set();
socket.on("typing", ({ name, isTyping }) => {
  isTyping ? digitando.add(name) : digitando.delete(name);
  const nomes = [...digitando];
  $("digitando").textContent =
    nomes.length === 0 ? "" :
    nomes.length === 1 ? `${nomes[0]} está digitando...` :
    `${nomes.join(", ")} estão digitando...`;
});

let timerDigitando = null;
function ajustarAltura() {
  const t = $("texto");
  t.style.height = "auto";
  t.style.height = t.scrollHeight + "px";
}
$("texto").addEventListener("input", () => {
  ajustarAltura();
  socket.emit("typing", true);
  clearTimeout(timerDigitando);
  timerDigitando = setTimeout(() => socket.emit("typing", false), 1500);
});

// ---------- Enviar texto ----------
function enviarTexto() {
  const t = $("texto");
  const texto = t.value.trim();
  if (!texto) return;
  socket.emit("message", texto);
  socket.emit("typing", false);
  t.value = "";
  ajustarAltura();
  fecharPaineis();
}

$("form-msg").addEventListener("submit", (e) => { e.preventDefault(); enviarTexto(); });

// Enter envia, Shift+Enter pula linha
$("texto").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviarTexto(); }
});

// ---------- Seletor de emojis ----------
// O mesmo painel tem dois modos: escrever no texto ou reagir a uma mensagem
let modoEmoji = { tipo: "texto" };

function recentes() {
  try { return JSON.parse(localStorage.getItem("emojis-recentes")) || []; } catch { return []; }
}
function guardarRecente(emoji) {
  const lista = [emoji, ...recentes().filter((e) => e !== emoji)].slice(0, 16);
  localStorage.setItem("emojis-recentes", JSON.stringify(lista));
}

function montarPainelEmoji() {
  const abas = $("abas-emoji");
  const grade = $("grade-emoji");
  abas.innerHTML = "";
  grade.innerHTML = "";

  const categorias = [...EMOJIS];
  const rec = recentes();
  if (rec.length) categorias.unshift({ nome: "Recentes", icone: "🕘", lista: rec.join(" ") });

  categorias.forEach((cat, i) => {
    const titulo = criar("div", "titulo", cat.nome);
    grade.appendChild(titulo);
    cat.lista.split(" ").filter(Boolean).forEach((emoji) => {
      const b = criar("button", "", emoji);
      b.type = "button";
      b.onclick = () => escolherEmoji(emoji);
      grade.appendChild(b);
    });

    const aba = criar("button", i === 0 ? "ativa" : "", cat.icone);
    aba.type = "button";
    aba.title = cat.nome;
    aba.onclick = () => {
      grade.scrollTop = titulo.offsetTop - grade.offsetTop;
      abas.querySelectorAll("button").forEach((x) => x.classList.remove("ativa"));
      aba.classList.add("ativa");
    };
    abas.appendChild(aba);
  });
}

function escolherEmoji(emoji) {
  if (modoEmoji.tipo === "reacao") {
    reagir(modoEmoji.msgId, emoji);
    fecharPaineis();
    return;
  }
  // Insere o emoji onde está o cursor do texto
  const t = $("texto");
  t.setRangeText(emoji, t.selectionStart, t.selectionEnd, "end");
  t.focus();
  ajustarAltura();
  guardarRecente(emoji);
}

// Posiciona um painel flutuante perto de um botão, sem sair da tela
function posicionarPerto(painel, botao) {
  painel.classList.remove("oculto");
  const r = botao.getBoundingClientRect();
  const p = painel.getBoundingClientRect();
  let left = Math.min(r.left, innerWidth - p.width - 10);
  let top = r.top - p.height - 8;
  if (top < 10) top = r.bottom + 8;
  painel.style.left = Math.max(10, left) + "px";
  painel.style.top = Math.max(10, Math.min(top, innerHeight - p.height - 10)) + "px";
}

function abrirPainelEmoji(botao, modo) {
  modoEmoji = modo;
  montarPainelEmoji();
  $("barra-reacoes").classList.add("oculto");
  posicionarPerto($("painel-emoji"), botao);
}

$("btn-emoji").onclick = (e) => {
  e.stopPropagation();
  const aberto = !$("painel-emoji").classList.contains("oculto") && modoEmoji.tipo === "texto";
  aberto ? fecharPaineis() : abrirPainelEmoji($("btn-emoji"), { tipo: "texto" });
};

// Barrinha com reações rápidas (👍 ❤️ 😂 ...) + botão para ver todos
function abrirBarraReacoes(msgId, botao) {
  const barra = $("barra-reacoes");
  barra.innerHTML = "";
  REACOES_RAPIDAS.forEach((emoji) => {
    const b = criar("button", "", emoji);
    b.onclick = () => { reagir(msgId, emoji); fecharPaineis(); };
    barra.appendChild(b);
  });
  const mais = criar("button", "", "➕");
  mais.title = "Mais emojis";
  mais.onclick = (e) => { e.stopPropagation(); abrirPainelEmoji(botao, { tipo: "reacao", msgId }); };
  barra.appendChild(mais);

  $("painel-emoji").classList.add("oculto");
  posicionarPerto(barra, botao);
}

function fecharPaineis() {
  $("painel-emoji").classList.add("oculto");
  $("barra-reacoes").classList.add("oculto");
}

// Clicar fora fecha os painéis; Esc também
document.addEventListener("click", (e) => {
  if (!e.target.closest("#painel-emoji, #barra-reacoes, #btn-emoji")) fecharPaineis();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharPaineis(); });
$("mensagens").addEventListener("scroll", () => $("barra-reacoes").classList.add("oculto"));

// ---------- Enviar arquivos ----------
async function enviarArquivo(arquivo) {
  if (arquivo.size > 25 * 1024 * 1024) return aviso("Arquivo maior que 25 MB");
  aviso(`Enviando ${arquivo.name}...`);

  const dados = new FormData();
  dados.append("token", meuToken); // precisa vir antes do arquivo
  dados.append("file", arquivo);

  const resp = await fetch("/api/upload", { method: "POST", body: dados });
  const json = await resp.json().catch(() => ({}));
  aviso(resp.ok ? "Arquivo enviado!" : json.error || "Erro ao enviar");
}

$("input-arquivo").addEventListener("change", (e) => {
  [...e.target.files].forEach(enviarArquivo);
  e.target.value = "";
});

// Arrastar e soltar arquivos na janela
let contadorArrasto = 0;
window.addEventListener("dragenter", (e) => {
  if (!salaAtual || !e.dataTransfer.types.includes("Files")) return;
  contadorArrasto++;
  $("soltar-aqui").classList.remove("oculto");
});
window.addEventListener("dragleave", () => {
  if (--contadorArrasto <= 0) { contadorArrasto = 0; $("soltar-aqui").classList.add("oculto"); }
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  contadorArrasto = 0;
  $("soltar-aqui").classList.add("oculto");
  if (salaAtual) [...e.dataTransfer.files].forEach(enviarArquivo);
});

// Colar imagem com Ctrl+V (print de tela, por exemplo)
$("texto").addEventListener("paste", (e) => {
  const arquivos = [...e.clipboardData.files];
  if (arquivos.length) { e.preventDefault(); arquivos.forEach(enviarArquivo); }
});

// ---------- Convite e menu do celular ----------
$("btn-convite").onclick = async () => {
  const link = location.origin + "/?sala=" + salaAtual.id;
  try {
    await navigator.clipboard.writeText(link);
    aviso("Link copiado! Mande para quem você quer convidar.");
  } catch {
    prompt("Copie o link do convite:", link);
  }
};

$("btn-menu").onclick = () => $("lateral").classList.toggle("aberto");

// ---------- Emojis coloridos em qualquer computador (Twemoji) ----------
// Sistemas antigos (como o Windows 7) mostram emojis em preto e branco.
// O Twemoji troca cada emoji do texto por uma imagem colorida.
// O MutationObserver "vigia" a página: tudo que for adicionado depois
// (mensagens novas, painel de emojis, reações) também é convertido.
if (window.twemoji) {
  const opcoes = { base: "/twemoji/", folder: "svg", ext: ".svg" };
  const converter = (no) => {
    const alvo = no.nodeType === Node.TEXT_NODE ? no.parentNode : no;
    if (alvo && alvo.nodeType === Node.ELEMENT_NODE && !alvo.matches("img.emoji")) {
      twemoji.parse(alvo, opcoes);
    }
  };
  converter(document.body);
  new MutationObserver((mudancas) => {
    for (const m of mudancas) m.addedNodes.forEach(converter);
  }).observe(document.body, { childList: true, subtree: true });
}
$("mensagens").addEventListener("click", () => $("lateral").classList.remove("aberto"));
