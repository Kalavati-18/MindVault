import dotenv from 'dotenv';
dotenv.config();

export const config = {
  // Server binding
  port: parseInt(process.env.PORT, 10) || 3000,
  host: '0.0.0.0',

  // Gemini API configuration
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  maxOutputTokens: parseInt(process.env.MAX_OUTPUT_TOKENS, 10) || 2048,
  temperature: 0.2, // Low temperature for deterministic, grounded answers

  // RAG and Chunking configuration
  chunkSize: parseInt(process.env.CHUNK_SIZE, 10) || 600,
  chunkOverlap: parseInt(process.env.CHUNK_OVERLAP, 10) || 100,
  similarityThreshold: parseFloat(process.env.SIMILARITY_THRESHOLD) || 0.20,
  topK: parseInt(process.env.TOP_K, 10) || 4,

  // Embedding configuration
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',

  // Upload limits
  maxUploadSizeBytes: (parseInt(process.env.MAX_UPLOAD_SIZE_MB, 10) || 10) * 1024 * 1024,
  allowedMimeTypes: ['application/pdf', 'text/plain'],
  allowedExtensions: ['.pdf', '.txt'],

  // Rate Limiting
  rateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
  rateLimitMaxRequests: 100, // max 100 requests per 15 min per IP

  // Audit
  maxAuditLogSize: 100
};
