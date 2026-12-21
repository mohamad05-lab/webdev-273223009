const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
const authService = require('../src/services/authService');
const eventsService = require('../src/services/eventsService');
const reservationsService = require('../src/services/reservationsService');

const lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function textResult(id, text, isError) {
  return {
    jsonrpc: '2.0',
    id,
    result: {
      content: [{ type: 'text', text }],
      isError,
    },
  };
}

const tools = [
  {
    name: 'find_lecture',
    description: 'Look up course information.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer' },
      },
      required: ['number'],
    },
  },
  {
    name: 'search_topics',
    description: 'Find lectures related to a specific topic and display their titles and contents.',
    inputSchema: {
      type: 'object',
      properties: {
        keyword: { type: 'string' },
      },
      required: ['keyword'],
    },
  },
  {
    name: 'list_events',
    description: 'List upcoming club events and availability for the authenticated student.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'my_reservations',
    description: 'List active event reservations belonging to the authenticated student.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'reserve_event',
    description: 'Reserve an available place for the authenticated student at an event.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: { type: 'string', format: 'uuid' },
      },
      required: ['eventId'],
      additionalProperties: false,
    },
  },
];

const PROJECT_ERROR_MESSAGES = {
  duplicate_reservation: 'You already have an active reservation for this event.',
  event_full: 'The event is full.',
  event_not_found: 'The event was not found.',
  student_required: 'Only students can reserve places at events.',
};

function send(reply) {
  process.stdout.write(`${JSON.stringify(reply)}\n`);
}

async function callProjectTool(id, name, args) {
  try {
    const user = await authService.findSessionUser(process.env.MCP_TOKEN);
    if (!user) {
      return textResult(id, 'Authentication required: MCP_TOKEN must identify an active student session.', true);
    }

    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return textResult(id, 'Invalid tool arguments.', true);
    }

    if (name === 'list_events') {
      if (Object.keys(args).length !== 0) {
        return textResult(id, 'list_events accepts no arguments.', true);
      }
      const events = await eventsService.listUpcomingEvents(user.id);
      return textResult(id, JSON.stringify({ events }), false);
    }

    if (name === 'my_reservations') {
      if (Object.keys(args).length !== 0) {
        return textResult(id, 'my_reservations accepts no arguments.', true);
      }
      const reservations = await reservationsService.listMyReservations(user.id);
      return textResult(id, JSON.stringify({ reservations }), false);
    }

    if (
      name === 'reserve_event'
      && Object.keys(args).length === 1
      && typeof args.eventId === 'string'
      && UUID_PATTERN.test(args.eventId)
    ) {
      const reservation = await reservationsService.reserveEvent(user.id, args.eventId, user.role);
      return textResult(id, JSON.stringify({
        reservationId: reservation.id,
        eventId: reservation.event_id,
        status: reservation.status,
      }), false);
    }

    return textResult(id, 'Invalid tool arguments.', true);
  } catch (error) {
    const message = Object.hasOwn(PROJECT_ERROR_MESSAGES, error.code)
      ? PROJECT_ERROR_MESSAGES[error.code]
      : 'The Club Events operation could not be completed.';
    return textResult(id, message, true);
  }
}

async function handle(msg) {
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
    return { jsonrpc: '2.0', id: msg.id, result: { tools } };
  }
  if (msg.method === 'tools/call') {
    const name = msg.params.name;
    const args = msg.params.arguments || {};
    if (name === 'find_lecture') {
      const lecture = lectures.find((item) => item.number === args.number);
      if (!lecture) {
        return textResult(
          msg.id,
          `There is no lecture ${args.number}. The course has lectures 1 to 12.`,
          true,
        );
      }
      return textResult(
        msg.id,
        `Lecture ${lecture.number}: ${lecture.title}. Topics: ${lecture.topics}`,
        false,
      );
    }
    if (name === 'search_topics') {
      const keyword = args.keyword.toLowerCase();
      const matches = lectures.filter((item) => item.topics.toLowerCase().includes(keyword));
      return textResult(msg.id, matches.map((item) => item.title).join('\n'), false);
    }
    if (['list_events', 'my_reservations', 'reserve_event'].includes(name)) {
      return callProjectTool(msg.id, name, args);
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32602, message: `Unknown tool: ${name}` },
    };
  }
  if (msg.id !== undefined) {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32601, message: `Unknown method: ${msg.method}` },
    };
  }
  return null;
}

const lines = readline.createInterface({ input: process.stdin });
lines.on('line', async (line) => {
  console.error(`got: ${line}`);
  const reply = await handle(JSON.parse(line));
  if (reply) send(reply);
});
