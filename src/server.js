import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

import { config } from './config.js';
import { initEmbeddings, getEmbedding, getEmbeddingStatus } from './embeddings.js';
import { extractText, createDocumentChunks, validateFile } from './documentProcessor.js';
import { retriever } from './retriever.js';
import {
  SYSTEM_INSTRUCTION,
  buildAdvancedPrompt,
  buildBaselinePrompt,
  validateCitations,
  detectDocumentWideQuestion
} from './prompt.js';
import { generateAnswer, isGeminiConfigured, generateGeneralKnowledgeAnswer } from './gemini.js';
import { recordAuditEvent, getAuditLogs, clearAuditLogs } from './audit.js';
import {
  generateSummary,
  generateQuiz,
  generateExamPrep,
  generateQuickRevision,
  generateFlashcards,
  generateEvaluationTest,
  gradeEvaluation
} from './studyTools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const app = express();

// In-memory rate limiting map
const ipRateLimitMap = new Map();

function rateLimiter(req, res, next) {
  const clientIp = req.ip || req.socket.remoteAddress || 'anonymous';
  const now = Date.now();
  let clientRecord = ipRateLimitMap.get(clientIp);

  if (!clientRecord || now - clientRecord.startTime > config.rateLimitWindowMs) {
    clientRecord = { startTime: now, count: 1 };
    ipRateLimitMap.set(clientIp, clientRecord);
  } else {
    clientRecord.count += 1;
  }

  res.setHeader('X-RateLimit-Limit', config.rateLimitMaxRequests);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, config.rateLimitMaxRequests - clientRecord.count));

  if (clientRecord.count > config.rateLimitMaxRequests) {
    return res.status(429).json({
      error: 'Rate limit exceeded',
      message: 'Too many requests from this address. Please wait a few minutes before trying again.'
    });
  }

  next();
}

// Multer memory storage configuration
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: config.maxUploadSizeBytes
  }
});

// Middleware
app.use(express.json({ limit: '2mb' }));
app.use(rateLimiter);

// Serve static frontend files from /public
app.use(express.static(path.join(rootDir, 'public')));

// High-impact question keyword check
function detectHighImpactTopic(text) {
  const lower = (text || '').toLowerCase();
  const medicalKeywords = ['diagnose', 'symptom', 'prescribe', 'treatment for illness', 'cancer', 'emergency dose', 'heart attack'];
  const legalKeywords = ['legal advice', 'lawsuit against', 'sue someone', 'guilty plea', 'custody rights'];
  const financeKeywords = ['investment guarantee', 'stock insider', 'crypto guarantee', 'tax evasion'];

  if (medicalKeywords.some((k) => lower.includes(k))) {
    return 'Medical Disclaimer: This information is derived from student study materials for educational purposes only. Always consult a qualified physician or healthcare provider for medical diagnosis or treatment.';
  }
  if (legalKeywords.some((k) => lower.includes(k))) {
    return 'Legal Disclaimer: This answer is based on academic notes and does not constitute formal legal advice. Please consult a licensed attorney for specific legal matters.';
  }
  if (financeKeywords.some((k) => lower.includes(k))) {
    return 'Financial Disclaimer: This response is for educational research and does not constitute professional investment or financial advice.';
  }
  return null;
}

// ==========================================
// API Endpoints
// ==========================================

/**
 * GET /api/status
 * Health check, configuration, and library statistics
 */
app.get('/api/status', (req, res) => {
  const stats = retriever.getStats();
  const embeddingStatus = getEmbeddingStatus();

  res.json({
    appName: 'MindVault — AI Personal Knowledge Assistant',
    status: 'healthy',
    configuredModel: config.geminiModel,
    isGeminiConfigured: isGeminiConfigured(),
    stats,
    embedding: embeddingStatus,
    limits: {
      maxUploadMb: config.maxUploadSizeBytes / (1024 * 1024),
      similarityThreshold: config.similarityThreshold,
      topK: config.topK
    }
  });
});

/**
 * GET /api/documents
 * List all active documents in memory
 */
app.get('/api/documents', (req, res) => {
  const documents = retriever.getDocuments();
  const stats = retriever.getStats();
  res.json({ documents, stats });
});

/**
 * POST /api/upload
 * Handles PDF and TXT file uploads, text extraction, chunking, and embedding
 */
app.post('/api/upload', upload.array('files', 10), async (req, res) => {
  const startTime = Date.now();
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({
      error: 'Missing file',
      message: 'Please choose at least one PDF or TXT file to upload.'
    });
  }

  const uploadedResults = [];
  const errors = [];

  for (const file of req.files) {
    try {
      validateFile(file);

      // Generate unique document ID
      const docId = `doc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

      // Step 1: Extract text and pages
      const pages = await extractText(file);

      // Step 2: Split into overlapping chunks
      const chunks = createDocumentChunks(docId, file.originalname, pages, {
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap
      });

      if (chunks.length === 0) {
        throw new Error(`File "${file.originalname}" produced no readable text chunks.`);
      }

      // Step 3: Compute embeddings for each chunk locally
      const chunksWithEmbeddings = [];
      for (const chunk of chunks) {
        const embedding = await getEmbedding(chunk.text);
        chunksWithEmbeddings.push({
          ...chunk,
          embedding
        });
      }

      // Step 4: Save to in-memory retriever
      const docRecord = retriever.addDocument(
        {
          id: docId,
          filename: file.originalname,
          size: file.size,
          pageCount: pages.length
        },
        chunksWithEmbeddings
      );

      uploadedResults.push({
        ...docRecord,
        chunkCount: chunksWithEmbeddings.length
      });
    } catch (err) {
      console.error(`[Upload Error] ${file.originalname}:`, err.message);
      errors.push({
        filename: file.originalname,
        error: err.message
      });
    }
  }

  const durationMs = Date.now() - startTime;

  if (uploadedResults.length === 0 && errors.length > 0) {
    return res.status(400).json({
      error: 'Upload failed',
      message: errors.map((e) => `${e.filename}: ${e.error}`).join('; '),
      details: errors
    });
  }

  res.json({
    message: `Successfully processed ${uploadedResults.length} document(s).`,
    processed: uploadedResults,
    errors,
    stats: retriever.getStats(),
    durationMs
  });
});

/**
 * DELETE /api/documents/:id
 * Remove a single document
 */
app.delete('/api/documents/:id', (req, res) => {
  const { id } = req.params;
  const removed = retriever.removeDocument(id);

  if (!removed) {
    return res.status(404).json({
      error: 'Not found',
      message: `Document with ID "${id}" was not found.`
    });
  }

  res.json({
    message: `Document removed successfully.`,
    stats: retriever.getStats()
  });
});

/**
 * DELETE /api/documents
 * Clear entire document library
 */
app.delete('/api/documents', (req, res) => {
  retriever.clearAll();
  res.json({
    message: 'All documents and chunks have been cleared from memory.',
    stats: retriever.getStats()
  });
});

/**
 * POST /api/chat
 * Primary query endpoint implementing the auditable ReAct RAG workflow
 * Supports document scope filtering and General Knowledge fallback
 */
app.post('/api/chat', async (req, res) => {
  const startTime = Date.now();
  const { question, promptVersion = 'advanced', docId = 'all', useGeneralKnowledge = false } = req.body || {};

  // 1. OBSERVE: Validate question and check document library state
  if (!question || typeof question !== 'string' || question.trim().length === 0) {
    return res.status(400).json({
      error: 'Missing question',
      message: 'Please enter a question or study topic.'
    });
  }

  const cleanQuestion = question.trim();

  if (cleanQuestion.length > 1000) {
    return res.status(400).json({
      error: 'Question too long',
      message: 'Questions must be 1000 characters or fewer. Please be more concise.'
    });
  }

  // Handle explicit General Knowledge request
  if (useGeneralKnowledge) {
    try {
      const gkAnswer = await generateGeneralKnowledgeAnswer(cleanQuestion);
      const durationMs = Date.now() - startTime;
      recordAuditEvent({
        question: cleanQuestion,
        promptVersion: 'general-knowledge',
        fallbackReason: 'GENERAL_KNOWLEDGE_REQUESTED',
        answer: gkAnswer,
        status: 'SUCCESS',
        durationMs
      });
      return res.json({
        answer: gkAnswer,
        sources: [],
        citations: [],
        isGeneralKnowledge: true,
        generalKnowledgeDisclaimer: 'This answer is provided from General Educational Knowledge (Gemini) because this topic was requested outside or beyond the notes.',
        durationMs
      });
    } catch (err) {
      return res.status(502).json({
        error: 'General Knowledge Generation Failed',
        message: err.message
      });
    }
  }

  // Check for ambiguous single-character or overly trivial prompts
  if (cleanQuestion.length < 3 && !/^[0-9]+$/.test(cleanQuestion)) {
    return res.status(400).json({
      error: 'Ambiguous question',
      message: 'Your question is too short or ambiguous. Please provide a clear question about your study materials.'
    });
  }

  const libraryStats = retriever.getStats();
  if (libraryStats.documentCount === 0 || libraryStats.chunkCount === 0) {
    const fallbackAnswer = 'Your document library is currently empty. Please upload PDF or TXT notes in the sidebar so MindVault can retrieve answers from them.';
    recordAuditEvent({
      question: cleanQuestion,
      promptVersion,
      fallbackReason: 'NO_DOCUMENTS',
      answer: fallbackAnswer,
      status: 'FALLBACK',
      durationMs: Date.now() - startTime
    });

    return res.json({
      answer: fallbackAnswer,
      sources: [],
      citations: [],
      fallbackReason: 'NO_DOCUMENTS',
      isFallback: true,
      canOfferGeneralKnowledge: true,
      question: cleanQuestion
    });
  }

  const selectedDocRecord = docId !== 'all' ? retriever.getDocument(docId) : null;
  const docScopeLabel = selectedDocRecord ? selectedDocRecord.filename : 'All Uploaded Notes';

  // 1.5. CHECK FOR DOCUMENT-WIDE QUESTIONS
  // e.g. "summarize my notes", "list key concepts", "summarize definitions, formulas, or rules"
  const isDocumentWide = detectDocumentWideQuestion(cleanQuestion);

  if (isDocumentWide) {
    const content = retriever.getFormattedDocumentContent(docId, 40);
    if (content.chunks.length === 0) {
      const fallbackAnswer = `No document content found for the selected scope (${docScopeLabel}). Please upload notes first.`;
      return res.json({
        answer: fallbackAnswer,
        sources: [],
        citations: [],
        isFallback: true,
        isDocumentWide: true,
        docScope: docScopeLabel,
        question: cleanQuestion
      });
    }

    const allChunks = content.chunks;
    let rawAnswer = '';

    // If chunks <= 14, format in a single comprehensive synthesis prompt
    if (allChunks.length <= 14) {
      const evidence = allChunks.map((c) => {
        const pageStr = c.page ? ` (Page ${c.page})` : '';
        return `[SOURCE ID: ${c.id}] File: ${c.filename}${pageStr}\n${c.text}`;
      }).join('\n\n---\n\n');

      const docWidePrompt = `=== ALL RELEVANT DOCUMENT EVIDENCE (${content.docTitles.join(', ')}) ===
${evidence}
=== END OF EVIDENCE ===

STUDENT DOCUMENT-WIDE QUESTION:
"${cleanQuestion}"

EXHAUSTIVE SYNTHESIS & COMPLETENESS INSTRUCTIONS:
- You are answering an exhaustive document-wide request across all provided excerpts.
- Exhaustively extract and include ALL source-supported items in lists of methods, stages, rules, formulas, definitions, or categories mentioned in the notes.
- Do NOT omit any method, stage, rule, or category mentioned in the evidence.
- Never invent missing items, facts, or formulas. If a formula or rule is not explicitly stated in the evidence, state clearly that it is not covered.
- Deduplicate overlapping information across chunks and organize with clear Markdown headings (## and ###) and organized lists (- or 1.).
- Cite source filenames and page numbers for each major section or list item ([filename (Page X)] or [SOURCE ID: ...]).

OUTPUT STRUCTURE:
1. Answer (Comprehensive overview addressing the question)
2. Key Points / Complete Itemized List (all methods, stages, rules, definitions, formulas, or categories found)
3. Sources (Deduplicated list of source files and pages)
4. Limitations (Explicitly mention if certain formulas or methods were not covered in the notes)`;

      try {
        rawAnswer = await generateAnswer(docWidePrompt, {
          systemInstruction: SYSTEM_INSTRUCTION,
          maxOutputTokens: 2000,
          temperature: 0.2
        });
      } catch (err) {
        return res.status(502).json({
          error: 'AI Generation Failed',
          message: err.message
        });
      }
    } else {
      // Chunks > 14: Process in batches of 10, summarize/extract items, then consolidate
      const batchSize = 10;
      const intermediateSummaries = [];

      for (let i = 0; i < allChunks.length; i += batchSize) {
        const batch = allChunks.slice(i, i + batchSize);
        const batchEvidence = batch.map((c) => `[${c.filename}${c.page ? ` P${c.page}` : ''} - ID: ${c.id}]\n${c.text}`).join('\n\n');
        const batchPrompt = `DOCUMENT EXCERPTS (Batch ${Math.floor(i / batchSize) + 1}):
${batchEvidence}

QUESTION: "${cleanQuestion}"
Extract all key concepts, methods, stages, rules, formulas, and definitions related to this question from this batch with source references. Be concise and factual.`;

        try {
          const batchSummary = await generateAnswer(batchPrompt, {
            systemInstruction: 'Extract factual concepts, methods, formulas, and definitions without omission.',
            maxOutputTokens: 1000,
            temperature: 0.2
          });
          intermediateSummaries.push(batchSummary);
        } catch (err) {
          console.warn('[Batch Extraction Warning]', err.message);
        }
      }

      const consolidationPrompt = `INTERMEDIATE EXTRACTED NOTES FROM ALL DOCUMENT BATCHES:
${intermediateSummaries.join('\n\n=== NEXT BATCH ===\n\n')}

ORIGINAL STUDENT QUESTION:
"${cleanQuestion}"

CONSOLIDATION & COMPLETENESS INSTRUCTIONS:
- Synthesize all extracted items into a single complete, organized response.
- Include ALL methods, stages, rules, formulas, definitions, and categories without omitting any.
- Deduplicate overlapping items.
- Never invent missing facts or formulas.
- Format with clear Markdown headings and clean lists.
- Cite sources where available.

OUTPUT STRUCTURE:
1. Answer
2. Key Points / Complete Itemized List
3. Sources
4. Limitations`;

      try {
        rawAnswer = await generateAnswer(consolidationPrompt, {
          systemInstruction: SYSTEM_INSTRUCTION,
          maxOutputTokens: 2000,
          temperature: 0.2
        });
      } catch (err) {
        return res.status(502).json({
          error: 'AI Generation Failed',
          message: err.message
        });
      }
    }

    const citationCheck = validateCitations(rawAnswer, allChunks);

    recordAuditEvent({
      question: cleanQuestion,
      promptVersion: 'document-wide-synthesis',
      retrievedSourceIds: allChunks.map(c => c.id),
      retrievalScores: [1.0],
      answer: rawAnswer,
      status: 'SUCCESS',
      durationMs: Date.now() - startTime
    });

    return res.json({
      answer: rawAnswer,
      sources: allChunks.slice(0, 10).map((c) => ({
        id: c.id,
        filename: c.filename,
        page: c.page,
        score: 1.0
      })),
      citations: citationCheck.verifiedCitations,
      isDocumentWide: true,
      docScope: docScopeLabel,
      durationMs: Date.now() - startTime
    });
  }

  // 2. RETRIEVE: Compute question embedding & search chunks scoped to docId
  let retrievalResult;
  try {
    retrievalResult = await retriever.retrieve(cleanQuestion, { docId });
  } catch (err) {
    console.error('[Retrieval Error]', err);
    return res.status(500).json({
      error: 'Retrieval error',
      message: 'Failed to search document library.'
    });
  }

  // 3. DECIDE: Determine if retrieved evidence meets the confidence threshold
  if (retrievalResult.status === 'BELOW_THRESHOLD' || retrievalResult.chunks.length === 0) {
    const fallbackAnswer = `I searched your uploaded notes (Scope: **${docScopeLabel}**), but could not find sufficiently relevant information to answer this question (highest similarity score: ${retrievalResult.bestScore || 0}, threshold required: ${config.similarityThreshold}).\n\nWould you like a **General Knowledge answer** from Gemini for this concept?`;

    recordAuditEvent({
      question: cleanQuestion,
      promptVersion,
      retrievalScores: [retrievalResult.bestScore || 0],
      fallbackReason: 'BELOW_THRESHOLD',
      answer: fallbackAnswer,
      status: 'FALLBACK',
      durationMs: Date.now() - startTime
    });

    return res.json({
      answer: fallbackAnswer,
      sources: [],
      citations: [],
      retrievalScore: retrievalResult.bestScore || 0,
      fallbackReason: 'BELOW_THRESHOLD',
      isFallback: true,
      canOfferGeneralKnowledge: true,
      question: cleanQuestion,
      docScope: docScopeLabel
    });
  }

  const retrievedChunks = retrievalResult.chunks;
  const sourceIds = retrievedChunks.map((c) => c.id);
  const scores = retrievedChunks.map((c) => c.score);

  // 4. ACT: Construct grounded prompt and invoke Gemini API
  const promptText = promptVersion === 'baseline'
    ? buildBaselinePrompt(cleanQuestion, retrievedChunks)
    : buildAdvancedPrompt(cleanQuestion, retrievedChunks);

  let rawAnswer = '';
  try {
    rawAnswer = await generateAnswer(promptText, {
      systemInstruction: SYSTEM_INSTRUCTION
    });
  } catch (err) {
    console.error('[Gemini Generation Error]', err.message);

    recordAuditEvent({
      question: cleanQuestion,
      promptVersion,
      retrievedSourceIds: sourceIds,
      retrievalScores: scores,
      fallbackReason: `API_ERROR: ${err.message}`,
      answer: err.message,
      status: 'ERROR',
      durationMs: Date.now() - startTime
    });

    return res.status(502).json({
      error: 'AI Generation Failed',
      message: err.message,
      retrievedSources: retrievedChunks.map((c) => ({
        id: c.id,
        filename: c.filename,
        page: c.page,
        score: c.score
      }))
    });
  }

  // 5. VERIFY: Validate citations against trusted retrieval metadata
  const citationCheck = validateCitations(rawAnswer, retrievedChunks);

  // Check for high-impact topics (medical/legal/financial)
  const highImpactWarning = detectHighImpactTopic(cleanQuestion);

  // If high impact, append advisory to the answer
  let finalAnswer = rawAnswer;
  if (highImpactWarning) {
    finalAnswer += `\n\n> **Advisory:** ${highImpactWarning}`;
  }

  // 6. RESPOND: Return grounded response with citations and audit record
  const durationMs = Date.now() - startTime;

  recordAuditEvent({
    question: cleanQuestion,
    promptVersion,
    retrievedSourceIds: sourceIds,
    retrievalScores: scores,
    fallbackReason: null,
    answer: finalAnswer,
    status: 'SUCCESS',
    durationMs
  });

  res.json({
    answer: finalAnswer,
    sources: retrievedChunks.map((c) => ({
      id: c.id,
      filename: c.filename,
      page: c.page,
      score: c.score,
      excerpt: c.text
    })),
    citations: citationCheck.verifiedCitations,
    fabricatedCitations: citationCheck.fabricatedCitations,
    retrievalScore: retrievalResult.topScore,
    promptVersion,
    docScope: docScopeLabel,
    highImpactWarning,
    durationMs
  });
});

// ==========================================
// 7 AI Study Assistant Endpoints
// ==========================================

/**
 * POST /api/study/summarize
 * Generates Short, Detailed, or Chapter-wise summaries from selected document(s)
 */
app.post('/api/study/summarize', async (req, res) => {
  const { docId = 'all', type = 'detailed' } = req.body || {};
  try {
    const result = await generateSummary(docId, type);
    res.json(result);
  } catch (err) {
    console.error('[Summarization Error]', err.message);
    res.status(500).json({ error: 'Summarization failed', message: err.message });
  }
});

/**
 * POST /api/study/quiz
 * Generates MCQs with 4 options, 1 correct answer, and explanations
 */
app.post('/api/study/quiz', async (req, res) => {
  const { docId = 'all', difficulty = 'medium', count = 5, topic = '' } = req.body || {};
  try {
    const result = await generateQuiz(docId, { difficulty, count, topic });
    res.json(result);
  } catch (err) {
    console.error('[Quiz Error]', err.message);
    res.status(500).json({ error: 'Quiz generation failed', message: err.message });
  }
});

/**
 * POST /api/study/exam-prep
 * Generates 2-mark, 5-mark, and 10-mark practice questions and model answers
 */
app.post('/api/study/exam-prep', async (req, res) => {
  const { docId = 'all', format = 'all' } = req.body || {};
  try {
    const result = await generateExamPrep(docId, format);
    res.json(result);
  } catch (err) {
    console.error('[Exam Prep Error]', err.message);
    res.status(500).json({ error: 'Exam preparation generation failed', message: err.message });
  }
});

/**
 * POST /api/study/quick-revision
 * Generates concise revision notes, definitions, formulas, and comparison tables
 */
app.post('/api/study/quick-revision', async (req, res) => {
  const { docId = 'all', mode = 'compact' } = req.body || {};
  try {
    const result = await generateQuickRevision(docId, mode);
    res.json(result);
  } catch (err) {
    console.error('[Quick Revision Error]', err.message);
    res.status(500).json({ error: 'Quick revision generation failed', message: err.message });
  }
});

/**
 * POST /api/study/flashcards
 * Generates interactive front/back flashcards
 */
app.post('/api/study/flashcards', async (req, res) => {
  const { docId = 'all', count = 6, topic = '' } = req.body || {};
  try {
    const result = await generateFlashcards(docId, { count, topic });
    res.json(result);
  } catch (err) {
    console.error('[Flashcards Error]', err.message);
    res.status(500).json({ error: 'Flashcards generation failed', message: err.message });
  }
});

/**
 * POST /api/study/evaluation/generate
 * Generates an evaluation test with MCQs and Short Answer Questions
 */
app.post('/api/study/evaluation/generate', async (req, res) => {
  const { docId = 'all', difficulty = 'medium', count = 5 } = req.body || {};
  try {
    const result = await generateEvaluationTest(docId, { difficulty, count });
    res.json(result);
  } catch (err) {
    console.error('[Evaluation Test Generation Error]', err.message);
    res.status(500).json({ error: 'Evaluation test generation failed', message: err.message });
  }
});

/**
 * POST /api/study/evaluation/grade
 * Evaluates student answers, grading short answers using semantic vector similarity
 */
app.post('/api/study/evaluation/grade', async (req, res) => {
  const { questions, userAnswers = {} } = req.body || {};
  try {
    const result = await gradeEvaluation(questions, userAnswers);
    res.json(result);
  } catch (err) {
    console.error('[Evaluation Grading Error]', err.message);
    res.status(500).json({ error: 'Grading failed', message: err.message });
  }
});

/**
 * POST /api/study/general-knowledge
 * Generates a general educational answer for questions not in notes
 */
app.post('/api/study/general-knowledge', async (req, res) => {
  const { question } = req.body || {};
  if (!question || typeof question !== 'string' || question.trim().length === 0) {
    return res.status(400).json({ error: 'Question is required' });
  }
  try {
    const answer = await generateGeneralKnowledgeAnswer(question.trim());
    res.json({
      answer,
      isGeneralKnowledge: true,
      generalKnowledgeDisclaimer: 'This answer is provided from General Educational Knowledge (Gemini) because your uploaded notes do not cover this topic.'
    });
  } catch (err) {
    console.error('[General Knowledge Error]', err.message);
    res.status(500).json({ error: 'General Knowledge generation failed', message: err.message });
  }
});

/**
 * GET /api/audit
 * Returns recent bounded audit records
 */
app.get('/api/audit', (req, res) => {
  const logs = getAuditLogs(50);
  res.json({ logs, count: logs.length });
});

/**
 * DELETE /api/audit
 * Clears audit logs
 */
app.delete('/api/audit', (req, res) => {
  clearAuditLogs();
  res.json({ message: 'Audit logs cleared.' });
});

/**
 * POST /api/compare
 * Optional evaluation helper: runs baseline vs advanced prompts
 * on a specified question to compare groundedness and citations
 */
app.post('/api/compare', async (req, res) => {
  const { question } = req.body || {};

  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'Question is required for comparison.' });
  }

  const retrievalResult = await retriever.retrieve(question);
  if (retrievalResult.chunks.length === 0) {
    return res.json({
      message: 'No relevant chunks found to perform comparison.',
      retrievalResult
    });
  }

  const chunks = retrievalResult.chunks;
  const baselinePrompt = buildBaselinePrompt(question, chunks);
  const advancedPrompt = buildAdvancedPrompt(question, chunks);

  let baselineOutput = null;
  let advancedOutput = null;
  let baselineError = null;
  let advancedError = null;

  try {
    baselineOutput = await generateAnswer(baselinePrompt, {
      systemInstruction: 'Answer the question based on context.'
    });
  } catch (e) {
    baselineError = e.message;
  }

  try {
    advancedOutput = await generateAnswer(advancedPrompt, {
      systemInstruction: SYSTEM_INSTRUCTION
    });
  } catch (e) {
    advancedError = e.message;
  }

  const baselineCitations = baselineOutput ? validateCitations(baselineOutput, chunks) : null;
  const advancedCitations = advancedOutput ? validateCitations(advancedOutput, chunks) : null;

  res.json({
    question,
    retrievedChunks: chunks.map((c) => ({ id: c.id, filename: c.filename, page: c.page, score: c.score })),
    baseline: {
      answer: baselineOutput,
      citations: baselineCitations,
      error: baselineError
    },
    advanced: {
      answer: advancedOutput,
      citations: advancedCitations,
      error: advancedError
    }
  });
});

// Centralized error handler to ensure stack traces and sensitive details are never leaked
app.use((err, req, res, next) => {
  console.error('[Unhandled Error]', err.message);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File too large',
        message: `File exceeds maximum upload size limit (${config.maxUploadSizeBytes / (1024 * 1024)} MB).`
      });
    }
  }

  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message || 'An unexpected error occurred.'
  });
});

// Server Initialization
export async function startServer() {
  console.log('--------------------------------------------------');
  console.log(' MindVault — AI Personal Knowledge Assistant');
  console.log('--------------------------------------------------');
  console.log(`Node Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Port: ${config.port} | Host: ${config.host}`);
  console.log(`Configured Model: ${config.geminiModel}`);
  console.log(`Gemini API Key: ${isGeminiConfigured() ? 'CONFIGURED [OK]' : 'MISSING (Add GEMINI_API_KEY in .env)'}`);
  console.log('Pre-warming local embedding engine...');

  await initEmbeddings();

  const server = app.listen(config.port, config.host, () => {
    console.log(`[Server] MindVault is listening on http://${config.host}:${config.port}`);
    console.log(`[Server] Local URL: http://localhost:${config.port}`);
    console.log('--------------------------------------------------');
  });

  return server;
}

// Start immediately if executed directly
if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  startServer().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}

export { app };
