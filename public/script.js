const socket = io();
const chatWindow = document.getElementById('chatWindow');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');

const clientId = Math.random().toString(36).substring(2, 10);
const AI_CLIENT_ID = 'local-ai';

function addMessage(text, type) {
  const messageEl = document.createElement('div');
  messageEl.classList.add('message', type);
  
  const contentEl = document.createElement('div');
  contentEl.classList.add('message-content');
  contentEl.textContent = text;
  
  messageEl.appendChild(contentEl);
  chatWindow.appendChild(messageEl);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;

  socket.emit('chat message', {
    id: clientId,
    text,
    time: new Date().toISOString(),
  });

  messageInput.value = '';
});

socket.on('chat history', (messages) => {
  if (!Array.isArray(messages)) return;
  messages.forEach((message) => {
    const senderId = message.clientId || message.id;
    const isMe = senderId === clientId;
    const isAssistant = senderId === AI_CLIENT_ID;
    addMessage(message.text, isMe ? 'me' : isAssistant ? 'assistant' : 'other');
  });
});

socket.on('chat message', (message) => {
  const senderId = message.clientId || message.id;
  const isMe = senderId === clientId;
  const isAssistant = senderId === AI_CLIENT_ID;
  addMessage(message.text, isMe ? 'me' : isAssistant ? 'assistant' : 'other');
});