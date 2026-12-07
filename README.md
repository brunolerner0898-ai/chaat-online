# papo. — Chat Online

Chat privado com salas, link de convite, senha opcional, envio de arquivos e imagens,
lista de quem está online e aviso de "digitando...".

## Rodar no seu PC

1. Instale o Node.js (versão 18 ou mais nova): https://nodejs.org
2. Abra o terminal dentro desta pasta e rode:

```
npm install
npm start
```

3. Abra http://localhost:3000 no navegador.

Para testar com "duas pessoas", abra uma aba normal e outra anônima.

## Colocar na internet (para os amigos entrarem)

O chat precisa de um servidor Node rodando o tempo todo, então Netlify/GitHub Pages não servem.
Uma opção gratuita é o Render (https://render.com):

1. Suba esta pasta para um repositório no GitHub.
2. No Render: New → Web Service → escolha o repositório.
3. Build Command: `npm install` — Start Command: `npm start`.
4. Depois do deploy, abra o endereço que o Render der, crie uma sala e copie o convite.

Atenção: no plano grátis do Render o disco é apagado quando o servidor reinicia,
então histórico e arquivos enviados podem sumir. Para guardar de verdade, use um
"Persistent Disk" (pago) ou um banco de dados.

## Foto do Google (opcional)

Sem configurar nada, cada pessoa pode enviar uma foto pelo botão "Enviar uma foto".
Para aparecer o botão "Fazer login com o Google":

1. Acesse https://console.cloud.google.com e crie um projeto.
2. Menu → "Google Auth Platform" (ou "APIs e serviços → Tela de consentimento OAuth") → Começar.
   Preencha nome do app e e-mail, escolha "Externo".
3. Em "Público-alvo" (Audience), adicione os e-mails de quem vai usar como "Usuários de teste".
4. Em "Clientes" → Criar cliente → "Aplicativo da Web".
   Em "Origens JavaScript autorizadas", coloque o endereço do seu chat (ex: https://chat-online-xxxx.onrender.com).
5. Copie o "ID do cliente" (termina em .apps.googleusercontent.com).
6. No Render → seu serviço → Environment → Add Environment Variable:
   nome `GOOGLE_CLIENT_ID`, valor = o ID copiado. Salve (o Render reinicia sozinho).

## Estrutura

```
server.js          → servidor (salas, mensagens em tempo real, uploads)
public/index.html  → estrutura das telas
public/style.css   → visual
public/app.js      → lógica do navegador
public/emojis.js   → lista de emojis do seletor
data/              → salas e mensagens (criado automaticamente)
uploads/           → arquivos enviados (criado automaticamente)
```
