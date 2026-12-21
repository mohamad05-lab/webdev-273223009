const geminiClient = require('./geminiClient');

const MAX_TITLE_LENGTH = 120;
const MAX_KEYWORDS_LENGTH = 300;
const MAX_SUGGESTION_LENGTH = 1000;
const REQUEST_TIMEOUT_MS = 8_000;
const NONDESCRIPTIVE_KEYWORDS = new Set(['and', 'for', 'the', 'with', 'from', 'club', 'event']);
const EMAIL_ADDRESS_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_NUMBER_PATTERN = /(?:^|[^\d])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/;

class EventDescriptionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EventDescriptionError';
    this.code = code;
  }
}

class SuggestionTimeoutError extends Error {
  constructor() {
    super('Gemini suggestion timed out.');
    this.name = 'SuggestionTimeoutError';
  }
}

function containsObviousPersonalInformation(value) {
  return EMAIL_ADDRESS_PATTERN.test(value) || PHONE_NUMBER_PATTERN.test(value);
}

function normalizeInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new EventDescriptionError(
      'invalid_suggestion_input',
      'Enter an event title and keywords within the allowed character limits.',
    );
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const keywords = typeof input.keywords === 'string' ? input.keywords.trim() : '';
  if (
    !title ||
    title.length > MAX_TITLE_LENGTH ||
    !keywords ||
    keywords.length > MAX_KEYWORDS_LENGTH
  ) {
    throw new EventDescriptionError(
      'invalid_suggestion_input',
      'Enter an event title and keywords within the allowed character limits.',
    );
  }
  if (containsObviousPersonalInformation(title) || containsObviousPersonalInformation(keywords)) {
    throw new EventDescriptionError(
      'invalid_suggestion_input',
      'Remove email addresses and phone numbers from the title and keywords before requesting a suggestion.',
    );
  }

  return { title, keywords };
}

function validateSuggestion(value, { title, keywords }) {
  if (typeof value !== 'string') return null;
  const suggestion = value.trim();
  if (
    suggestion.length < 20 ||
    suggestion.length > MAX_SUGGESTION_LENGTH ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(suggestion)
  ) {
    return null;
  }

  const suggestionLower = suggestion.toLocaleLowerCase();
  const matchesTitle = suggestionLower.includes(title.toLocaleLowerCase());
  const matchesKeyword = keywords
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((keyword) => (
      keyword.length >= 3 &&
      !NONDESCRIPTIVE_KEYWORDS.has(keyword) &&
      suggestionLower.split(/[^\p{L}\p{N}]+/u).includes(keyword)
    ));
  if (!matchesTitle && !matchesKeyword) return null;
  return suggestion;
}

function requestWithTimeout(client, input, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new SuggestionTimeoutError());
    }, timeoutMs);
  });
  const request = Promise.resolve().then(
    () => client.suggestDescription(input, { signal: controller.signal }),
  );

  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

function createEventDescriptionService(
  client = geminiClient,
  { timeoutMs = REQUEST_TIMEOUT_MS } = {},
) {
  async function suggestDescription(input) {
    const normalizedInput = normalizeInput(input);
    if (!client.isConfigured()) {
      return { suggestion: null, fallback: true, reason: 'not_configured' };
    }

    let response;
    try {
      response = await requestWithTimeout(client, normalizedInput, timeoutMs);
    } catch (error) {
      return {
        suggestion: null,
        fallback: true,
        reason: error instanceof SuggestionTimeoutError ? 'timeout' : 'provider_failure',
      };
    }

    const suggestion = validateSuggestion(response, normalizedInput);
    if (!suggestion) {
      return { suggestion: null, fallback: true, reason: 'invalid_response' };
    }
    return { suggestion, fallback: false };
  }

  return { suggestDescription };
}

module.exports = { createEventDescriptionService, EventDescriptionError };
