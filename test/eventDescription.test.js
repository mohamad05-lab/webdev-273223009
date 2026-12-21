const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createEventDescriptionService,
  EventDescriptionError,
} = require('../src/services/eventDescriptionService');

const requestInput = {
  title: 'Campus Board Game Night',
  keywords: 'board games, pizza, social',
};
const validSuggestion = 'Join us for Campus Board Game Night, with friendly matches, pizza, and time to meet new people.';

test('AC-8 a fake Gemini client returns an editable validated suggestion', async () => {
  let receivedInput;
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async (input) => {
      receivedInput = input;
      return validSuggestion;
    },
  });

  const result = await service.suggestDescription(requestInput);

  assert.deepEqual(receivedInput, requestInput);
  assert.deepEqual(result, { suggestion: validSuggestion, fallback: false });
});

test('AC-8 an invalid fake Gemini response falls back to manual entry', async () => {
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async () => 'Join your friends for a delightful gathering and a great time together.',
  });

  assert.deepEqual(await service.suggestDescription(requestInput), {
    suggestion: null,
    fallback: true,
    reason: 'invalid_response',
  });
});

test('AC-8 missing Gemini configuration returns a deterministic manual-entry fallback', async () => {
  let called = false;
  const service = createEventDescriptionService({
    isConfigured: () => false,
    suggestDescription: async () => {
      called = true;
      return validSuggestion;
    },
  });
  const expected = { suggestion: null, fallback: true, reason: 'not_configured' };

  assert.deepEqual(await service.suggestDescription(requestInput), expected);
  assert.deepEqual(await service.suggestDescription(requestInput), expected);
  assert.equal(called, false);
});

test('AC-8 a fake Gemini provider failure returns the manual-entry fallback', async () => {
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async () => {
      throw new Error('simulated provider failure');
    },
  });

  assert.deepEqual(await service.suggestDescription(requestInput), {
    suggestion: null,
    fallback: true,
    reason: 'provider_failure',
  });
});

test('AC-8 a slow fake Gemini provider is aborted after the request timeout', async () => {
  let signal;
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async (_input, options) => {
      signal = options.signal;
      return new Promise(() => {});
    },
  }, { timeoutMs: 5 });

  assert.deepEqual(await service.suggestDescription(requestInput), {
    suggestion: null,
    fallback: true,
    reason: 'timeout',
  });
  assert.equal(signal.aborted, true);
});

test('AC-8 rejects malformed or oversized suggestion input', async () => {
  const service = createEventDescriptionService({ isConfigured: () => false });
  const invalidInputs = [
    null,
    [],
    { title: 7, keywords: 'board games' },
    { title: 'Board Night', keywords: null },
    { title: ' ', keywords: 'board games' },
    { title: 'Board Night', keywords: ' ' },
    { title: 't'.repeat(121), keywords: 'board games' },
    { title: 'Board Night', keywords: 'k'.repeat(301) },
  ];

  for (const input of invalidInputs) {
    await assert.rejects(
      service.suggestDescription(input),
      (error) => error instanceof EventDescriptionError
        && error.code === 'invalid_suggestion_input',
    );
  }
});

test('AC-8 rejects suggestions with invalid type, length, controls, or irrelevant content', async () => {
  const invalidResponses = [
    null,
    'Too short',
    `${requestInput.title} ${'x'.repeat(1000)}`,
    `${requestInput.title}\u0001 includes a control character and enough text to exceed the minimum length.`,
    'Join your friends for a delightful gathering and a great time together.',
  ];

  for (const response of invalidResponses) {
    const service = createEventDescriptionService({
      isConfigured: () => true,
      suggestDescription: async () => response,
    });
    assert.deepEqual(await service.suggestDescription(requestInput), {
      suggestion: null,
      fallback: true,
      reason: 'invalid_response',
    });
  }
});

test('AC-8 accepts a suggestion that matches a meaningful keyword without repeating the title', async () => {
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async () => (
      'Share board games, pizza, and a relaxed social evening with other students on campus.'
    ),
  });

  assert.deepEqual(await service.suggestDescription(requestInput), {
    suggestion: 'Share board games, pizza, and a relaxed social evening with other students on campus.',
    fallback: false,
  });
});

const obviousPersonalDataInputs = [
  {
    description: 'an email address in the event title',
    input: {
      title: 'Contact organizer@example.test about Campus Board Game Night',
      keywords: 'board games, pizza',
    },
  },
  {
    description: 'an email address in the keywords',
    input: {
      title: 'Campus Board Game Night',
      keywords: 'board games, organizer@example.test',
    },
  },
  {
    description: 'a phone number in the event title',
    input: {
      title: 'Call +1 (202) 555-0143 about Campus Board Game Night',
      keywords: 'board games, pizza',
    },
  },
  {
    description: 'a phone number in the keywords',
    input: {
      title: 'Campus Board Game Night',
      keywords: 'board games, +1 (202) 555-0143',
    },
  },
];

for (const { description, input } of obviousPersonalDataInputs) {
  test(`CE-03 rejects ${description} before calling Gemini`, async () => {
    let providerCalled = false;
    const service = createEventDescriptionService({
      isConfigured: () => true,
      suggestDescription: async ({ title, keywords }) => {
        providerCalled = true;
        return `${title} brings ${keywords} to a welcoming campus gathering for students.`;
      },
    });
    let error = null;

    try {
      await service.suggestDescription(input);
    } catch (caught) {
      error = caught;
    }

    assert.deepEqual(
      { providerCalled, errorCode: error?.code ?? null },
      { providerCalled: false, errorCode: 'invalid_suggestion_input' },
    );
  });
}

test('CE-03 ordinary event titles and keywords remain accepted', async () => {
  let receivedInput;
  const service = createEventDescriptionService({
    isConfigured: () => true,
    suggestDescription: async (input) => {
      receivedInput = input;
      return validSuggestion;
    },
  });

  const result = await service.suggestDescription(requestInput);

  assert.deepEqual(receivedInput, requestInput);
  assert.deepEqual(result, { suggestion: validSuggestion, fallback: false });
});
