// =============================================================
//  LISTA DE EMOJIS DO SELETOR
//  Cada categoria tem um ícone (aba) e uma lista separada por espaços.
//  Quer adicionar mais? É só colar o emoji no texto, com um espaço.
// =============================================================

const EMOJIS = [
  {
    nome: "Carinhas",
    icone: "😀",
    lista: "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾",
  },
  {
    nome: "Gestos",
    icone: "👍",
    lista: "👋 🤚 ✋ 🖖 👌 🤌 🤏 🤞 🤟 🤘 🤙 👈 👉 👆 👇 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🦾 👀 👁️ 👅 👄 🫶 🧠 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙋 🙆 🙅 🤷 🤦 💁 🙇",
  },
  {
    nome: "Amor",
    icone: "❤️",
    lista: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 💍 💐 🌹 🥀 🌷 🌸 💑 💏 😻 🫂",
  },
  {
    nome: "Bichos",
    icone: "🐱",
    lista: "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦉 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🦖 🐙 🦑 🐠 🐟 🐬 🐳 🦈 🐊 🐘 🦒 🐈 🐕 🐿️ 🌲 🌳 🌴 🌵 🍀 🍁 🍂 🌻 🌼 🌙 ⭐ 🌟 ✨ ⚡ 🔥 🌈 ☀️ ⛅ ☁️ 🌧️ ⛈️ ❄️ ☃️ 🌊",
  },
  {
    nome: "Comida",
    icone: "🍕",
    lista: "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🌽 🥕 🥔 🥐 🍞 🧀 🥚 🍳 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍣 🍱 🍤 🍙 🍚 🍦 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 🍿 ☕ 🍵 🧃 🥤 🍺 🍻 🥂 🍷 🍹",
  },
  {
    nome: "Atividades",
    icone: "⚽",
    lista: "⚽ 🏀 🏈 ⚾ 🎾 🏐 🏉 🎱 🏓 🏸 🥊 🛹 ⛸️ 🎿 🏆 🥇 🥈 🥉 🏅 🎮 🕹️ 🎲 ♟️ 🎯 🎳 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎸 🎻 🎉 🎊 🎈 🎁 🎀 🎄 🎃",
  },
  {
    nome: "Objetos",
    icone: "💡",
    lista: "💻 🖥️ ⌨️ 🖱️ 📱 ☎️ 📷 📹 📺 📻 ⏰ ⌛ 💡 🔦 💸 💵 💰 💳 💎 🔧 🔨 🛠️ ⚙️ 🔑 🔒 🔓 🚪 🛏️ 🛋️ 🚿 🧸 🎒 👓 🕶️ 👕 👖 👗 👟 👠 🧢 👑 📚 📖 📝 ✏️ 📌 📎 ✂️ 📦 📫 📅 📈 📉 🗑️ 🚗 🚕 🚌 🏍️ 🚲 ✈️ 🚀 🛸 🏠 🏢 🏥 🏖️ 🏝️ ⛺ 🗺️",
  },
  {
    nome: "Símbolos",
    icone: "✅",
    lista: "✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ❓ ❗ ‼️ ⁉️ 💯 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟥 🟩 🟦 ⬆️ ⬇️ ⬅️ ➡️ 🔄 🔁 ⏩ ⏪ ▶️ ⏸️ ⏹️ 🔊 🔇 🔔 🔕 💤 💬 💭 🗯️ ♻️ ⚠️ 🚫 ⛔ 🆗 🆕 🆒 🆘 ©️ ®️ ™️ 💲",
  },
];

// Reações rápidas que aparecem ao passar o mouse numa mensagem
const REACOES_RAPIDAS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];
