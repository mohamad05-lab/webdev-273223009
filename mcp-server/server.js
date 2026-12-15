const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
const lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));
function textResult(id, text, isError) {
  return {
    jsonrpc: '2.0',
    id: id,
    result: {
      content: [{ type: 'text', text: text }],
      isError: isError
    }
  };
}
const tools = [{
  name: 'find_lecture',
  description: 'Find a course lecture by its number and return its title and topics.',
  inputSchema: {
    type: 'object',
    properties: {
      number: { type: 'integer' }
    },
    required: ['number']
  }
},{
  name: 'search_topics',
  description: 'Find lectures related to a specific topic and display their titles and contents.',
  inputSchema: {
    type: 'object',
    properties: {
      keyword: { type: 'string' }
    },
    required: ['keyword']
  }
},
];
function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}
function handle(msg) {
    if (msg.method === 'initialize') {
return {
  jsonrpc: '2.0',
  id: msg.id,
  result: {
    protocolVersion: msg.params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'lectures', version: '0.1.0' },
  },
};
}
if (msg.method === 'notifications/initialized') {
  return null;
}
if (msg.method === 'tools/list') {
  return { jsonrpc: '2.0', id: msg.id, result: { tools: tools } };
}
if (msg.method === 'tools/call') {
    const name = msg.params.name;
const args = msg.params.arguments || {};
if (name === 'find_lecture') {
  const lecture = lectures.find((l) => l.number === args.number);
  return textResult(msg.id, 'Lecture ' + lecture.number + ': ' + lecture.title + '. Topics: ' + lecture.topics, false);
}
if (name === 'search_topics') {
    const keyword = args.keyword.toLowerCase();
    const matches = lectures.filter((l) => l.______.toLowerCase().includes(keyword));
}
}
return null;
}
const lines = readline.createInterface({ input: process.stdin });
lines.on('line', (line) => {
  console.error('got: ' + line);
  const reply = handle(JSON.parse(line));
if (reply) send(reply);
});
