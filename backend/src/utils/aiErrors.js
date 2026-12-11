/**
 * Engine error code -> HTTP status + message that is safe to show to end users.
 * Raw engine messages and stderr are logged on the server and never forwarded.
 */
export const ENGINE_ERROR_MAP = {
  INVALID_INPUT: [400, 'The request could not be processed.'],
  INVALID_URL: [400, 'That URL is not valid or is not allowed. Please enter a public http(s) link.'],
  OLLAMA_UNAVAILABLE: [503, 'The AI model server is not running. Please try again later.'],
  MODEL_NOT_FOUND: [503, 'The AI model is not installed on the server.'],
  LLM_GENERATION_FAILED: [502, 'The AI could not generate a response. Please try again.'],
  EXTRACTION_FAILED: [422, "We couldn't read the content of that page."],
  TRANSCRIPT_UNAVAILABLE: [422, 'This video does not have a transcript available.'],
  EMPTY_CONTENT: [422, 'No readable content was found at that link.'],
  EMBEDDING_FAILED: [503, 'The search model is not available right now. Please try again later.'],
  EMBEDDING_MODEL_NOT_FOUND: [503, 'The search (embedding) model is not installed on the server.'],
  LANGUAGE_NOT_SUPPORTED: [422, "The AI model couldn't write this language reliably. A larger model may be needed for it."],
  VECTOR_STORE_ERROR: [500, 'Something went wrong while searching this content. Please try again.'],
  ENGINE_UNREACHABLE: [503, 'The AI engine is not running. Please try again later.'],
  CONFIG_ERROR: [500, 'The AI engine is not configured correctly.'],
  TIMEOUT: [504, 'The AI took too long to respond. Please try again, or use shorter content.'],
  INTERNAL_ERROR: [500, 'The AI engine ran into an unexpected problem.'],
};

export const GENERIC_ENGINE_ERROR = [502, 'The AI engine returned an unexpected response.'];
