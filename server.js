const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const db = new sqlite3.Database('./chat.db');

const AI_CLIENT_ID = 'local-ai';

// Predefined Q&A database
const qaDatabase = [
  {
    keywords: ['hello', 'hi', 'hey', 'greetings'],
    answer: 'Hello! How can I help you today?'
  },
  {
    keywords: ['how are you', 'how is it going', 'how you doing'],
    answer: "I'm doing great, thanks for asking! How can I assist you?"
  },
  {
    keywords: ['what is your name', 'who are you', 'your name'],
    answer: "I'm a local AI assistant here to help answer your questions!"
  },
  {
    keywords: ['time', 'what time is it', 'current time'],
    answer: `The current time is ${new Date().toLocaleTimeString()}`
  },
  {
    keywords: ['date', 'what date is it', 'today date'],
    answer: `Today's date is ${new Date().toLocaleDateString()}`
  },
  {
    keywords: ['help', 'commands', 'what can you do'],
    answer: 'I can answer questions about greetings, time, date, and general information. Try asking me anything!'
  },
  {
    keywords: ['thank you', 'thanks', 'appreciate it'],
    answer: "You're welcome! Happy to help."
  },
  {
    keywords: ['goodbye', 'bye', 'see you', 'farewell'],
    answer: 'Goodbye! Feel free to reach out anytime.'
  }
];

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    clientId TEXT,
    text TEXT,
    time TEXT
  )`);
});

app.use(express.static('public'));
app.use(express.json());

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  db.all('SELECT clientId, text, time FROM messages ORDER BY id ASC LIMIT 100', (err, rows) => {
    if (err) {
      console.error('Failed to load chat history:', err);
      return;
    }
    socket.emit('chat history', rows);
  });

  // 💬 TEXT MESSAGE (UNCHANGED)
  socket.on('chat message', (msg) => {
    db.run(
      'INSERT INTO messages (clientId, text, time) VALUES (?, ?, ?)',
      [msg.id, msg.text, msg.time],
      (err) => {
        if (err) {
          console.error('Failed to save message:', err);
          return;
        }
        io.emit('chat message', msg);

        if (msg.id !== AI_CLIENT_ID) {
          generateLocalAiResponse(msg.text);
        }
      }
    );
  });

  // 🖼️ IMAGE MESSAGE (NEW FEATURE ADDED)
  socket.on('image message', async (msg) => {
    try {
      const base64Data = msg.image.split(',')[1];
      const buffer = Buffer.from(base64Data, 'base64');

      // Compress image
      const compressedBuffer = await sharp(buffer)
        .jpeg({ quality: 50 })
        .toBuffer();

      const compressedBase64 = `data:image/jpeg;base64,${compressedBuffer.toString('base64')}`;

      const originalSize = buffer.length;
      const compressedSize = compressedBuffer.length;
      const loss = ((originalSize - compressedSize) / originalSize * 100).toFixed(2);

      const imageMsg = {
        id: msg.id,
        clientId: msg.id,
        image: compressedBase64,
        originalSize,
        compressedSize,
        loss,
        time: new Date().toISOString(),
        type: "image"
      };

      io.emit('image message', imageMsg);

    } catch (err) {
      console.error("Image error:", err);
    }
  });

  socket.on('disconnect', () => {
    console.log('A user disconnected:', socket.id);
  });
});

// 🤖 AI LOGIC (UNCHANGED)
function findAnswer(userText) {
  const lowerText = userText.toLowerCase();

  for (const qa of qaDatabase) {
    for (const keyword of qa.keywords) {
      if (lowerText.includes(keyword)) {
        return qa.answer;
      }
    }
  }

  return "I'm not sure about that. Try asking something else!";
}

function generateLocalAiResponse(userText) {
  const answer = findAnswer(userText);

  const aiMessage = {
    id: AI_CLIENT_ID,
    clientId: AI_CLIENT_ID,
    text: answer,
    time: new Date().toISOString(),
  };

  db.run(
    'INSERT INTO messages (clientId, text, time) VALUES (?, ?, ?)',
    [aiMessage.clientId, aiMessage.text, aiMessage.time],
    (err) => {
      if (err) {
        console.error('Failed to save AI message:', err);
        return;
      }
      io.emit('chat message', aiMessage);
    }
  );
}

// 🚀 SERVER START
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Chatroom running on http://localhost:${PORT}`);
});