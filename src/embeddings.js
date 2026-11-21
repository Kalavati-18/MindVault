import { pipeline } from '@xenova/transformers';
import { config } from './config.js';

let extractorInstance = null;
let initPromise = null;
let useFallback = false;

/**
 * Deterministic fallback embedding generator for offline testing or environments
 * without internet access to HuggingFace model hub.
 * Generates a normalized 384-dimensional vector based on character and word n-grams.
 *
 * @param {string} text
 * @param {number} dimensions
 * @returns {number[]}
 */
export function generateFallbackEmbedding(text, dimensions = 384) {
  const vec = new Array(dimensions).fill(0);
  if (!text || typeof text !== 'string') return vec;

  const normalized = text.toLowerCase().trim();
  const tokens = normalized.match(/\b\w+\b/g) || [];

  // Hash tokens into dimensions
  for (const token of tokens) {
    let hash = 5381;
    for (let i = 0; i < token.length; i++) {
      hash = ((hash << 5) + hash) + token.charCodeAt(i);
      hash = hash & hash; // Convert to 32bit integer
    }
    const idx = Math.abs(hash) % dimensions;
    vec[idx] += 1.0;

    // Bigram character hash for sub-word features
    for (let i = 0; i < token.length - 1; i++) {
      const subHash = (token.charCodeAt(i) * 31 + token.charCodeAt(i + 1)) % dimensions;
      vec[Math.abs(subHash)] += 0.5;
    }
  }

  // Normalize vector to unit length
  let norm = 0;
  for (let i = 0; i < dimensions; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dimensions; i++) {
      vec[i] /= norm;
    }
  }
  return vec;
}

/**
 * Initializes and caches the Transformers.js feature-extraction pipeline.
 * Loads the lightweight model once.
 *
 * @returns {Promise<any>}
 */
export async function initEmbeddings() {
  if (extractorInstance) return extractorInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      extractorInstance = await pipeline('feature-extraction', config.embeddingModel, {
        quantized: true
      });
      useFallback = false;
      return extractorInstance;
    } catch (err) {
      console.warn(`[Embeddings] Note: Could not load remote Transformers model (${err.message}). Using deterministic fallback embedding engine.`);
      useFallback = true;
      return null;
    }
  })();

  return initPromise;
}

/**
 * Generates an embedding vector for a given text string.
 *
 * @param {string} text
 * @returns {Promise<number[]>}
 */
export async function getEmbedding(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Text must be a non-empty string to generate an embedding.');
  }

  try {
    const extractor = await initEmbeddings();
    if (extractor && !useFallback) {
      const output = await extractor(text, { pooling: 'mean', normalize: true });
      return Array.from(output.data);
    }
  } catch (err) {
    console.warn(`[Embeddings] Inference error: ${err.message}. Falling back.`);
    useFallback = true;
  }

  // Fallback
  return generateFallbackEmbedding(text, 384);
}

/**
 * Calculates cosine similarity between two numeric vectors.
 *
 * @param {number[]|Float32Array} vecA
 * @param {number[]|Float32Array} vecB
 * @returns {number} Cosine similarity in range [-1, 1]
 */
export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  // Bound result to [-1, 1] to avoid float precision overflow
  return Math.max(-1, Math.min(1, similarity));
}

/**
 * Returns current embedding engine status
 */
export function getEmbeddingStatus() {
  return {
    model: config.embeddingModel,
    isLoaded: extractorInstance !== null || useFallback,
    isFallback: useFallback
  };
}
