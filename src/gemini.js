import { GoogleGenAI } from '@google/genai';
import { config } from './config.js';
import { SYSTEM_INSTRUCTION } from './prompt.js';

let aiInstance = null;

/**
 * Returns the cached GoogleGenAI instance or initializes it.
 *
 * @returns {GoogleGenAI}
 */
export function getAIClient() {
  if (!config.geminiApiKey) {
    throw new Error(
      'GEMINI_API_KEY is missing. Please set your free Gemini API key from Google AI Studio (https://aistudio.google.com/apikey) in your .env file or hosting environment variables.'
    );
  }

  if (!aiInstance) {
    aiInstance = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }

  return aiInstance;
}

/**
 * Checks if the Gemini API key has been configured.
 *
 * @returns {boolean}
 */
export function isGeminiConfigured() {
  return Boolean(config.geminiApiKey && config.geminiApiKey.trim().length > 0);
}

/**
 * Generates an answer from Gemini using grounded context with bounded retry on transient failure.
 *
 * @param {string} promptText
 * @param {object} options
 * @param {string} [options.systemInstruction]
 * @param {string} [options.model]
 * @param {number} [options.maxOutputTokens]
 * @param {number} [options.temperature]
 * @param {number} [options.retries]
 * @returns {Promise<string>}
 */
export async function generateAnswer(promptText, options = {}) {
  const ai = getAIClient();
  const model = options.model || config.geminiModel;
  const systemInstruction = options.systemInstruction || SYSTEM_INSTRUCTION;
  const maxOutputTokens = options.maxOutputTokens || config.maxOutputTokens;
  const temperature = options.temperature ?? config.temperature;
  const maxRetries = options.retries ?? 1;

  const timeoutMs = parseInt(process.env.GEMINI_TIMEOUT_MS, 10) || 60000;

  let attempt = 0;
  while (attempt <= maxRetries) {
    attempt++;
    const abortController = new AbortController();
    let isTimedOut = false;
    const timeoutId = setTimeout(() => {
      isTimedOut = true;
      abortController.abort();
    }, timeoutMs);

    try {
      const response = await ai.models.generateContent({
        model,
        contents: promptText,
        config: {
          systemInstruction,
          maxOutputTokens,
          temperature,
          abortSignal: abortController.signal
        }
      });

      clearTimeout(timeoutId);

      if (!response || !response.text) {
        throw new Error('Empty response received from Gemini model.');
      }

      return response.text;
    } catch (err) {
      clearTimeout(timeoutId);

      if (isTimedOut || err.name === 'AbortError' || (err.message && err.message.toLowerCase().includes('aborted'))) {
        throw new Error(`REQUEST_TIMEOUT: Gemini API did not respond within ${timeoutMs / 1000} seconds.`);
      }

      const errorMsg = err.message || String(err);

      // Check if transient error and we can retry once
      const isTransient = (
        errorMsg.includes('ECONNRESET') ||
        errorMsg.includes('ETIMEDOUT') ||
        errorMsg.includes('UND_ERR_CONNECT_TIMEOUT') ||
        errorMsg.includes('503') ||
        errorMsg.includes('500')
      );

      if (isTransient && attempt <= maxRetries) {
        console.warn(`[Gemini API] Transient error on attempt ${attempt}. Retrying in 1s...`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      // 1. Quota Exhaustion / Rate limit (HTTP 429)
      if (
        errorMsg.includes('429') ||
        errorMsg.includes('RESOURCE_EXHAUSTED') ||
        errorMsg.includes('Quota exceeded')
      ) {
        throw new Error(
          'Gemini API free tier quota limit reached (HTTP 429 Resource Exhausted). Please wait a few moments and try your question again.'
        );
      }

      // 2. Authentication / API key error
      if (
        errorMsg.includes('API_KEY_INVALID') ||
        errorMsg.includes('401') ||
        errorMsg.includes('403') ||
        errorMsg.includes('forbidden') ||
        errorMsg.includes('unauthorized')
      ) {
        throw new Error(
          'Invalid or unauthorized Gemini API key. Please check your GEMINI_API_KEY from Google AI Studio.'
        );
      }

      // 3. Model not found or deprecated
      if (
        errorMsg.includes('404') ||
        errorMsg.includes('not found') ||
        errorMsg.includes('MODEL_UNAVAILABLE')
      ) {
        throw new Error(
          `Configured model "${model}" is not available on your account. Set GEMINI_MODEL=gemini-3.8-flash in .env.`
        );
      }

      // 4. Timeout
      if (errorMsg.includes('REQUEST_TIMEOUT')) {
        throw new Error('The Gemini AI request timed out. Please check your network connection and click Retry.');
      }

      // Generic fallback without exposing internal stack traces
      throw new Error(`Gemini AI service error: ${errorMsg}`);
    }
  }
}

/**
 * Generates an educational answer from Gemini's general knowledge when
 * the question is not covered in the student's uploaded notes.
 *
 * @param {string} question
 * @returns {Promise<string>}
 */
export async function generateGeneralKnowledgeAnswer(question) {
  const prompt = `Student Educational Question: "${question}"
Please provide a clear, accurate, beginner-friendly explanation of this concept. Structure your response with:
1. Definition & Core Meaning
2. Key Concepts & How It Works
3. Real-world Example or Application`;

  const systemInstruction = `You are MindVault, an educational assistant. Provide a helpful, clear, factual educational explanation of the requested topic. Explain concepts concisely with bullet points where appropriate.`;

  const answer = await generateAnswer(prompt, {
    systemInstruction,
    maxOutputTokens: 1000,
    temperature: 0.3
  });

  return answer;
}
