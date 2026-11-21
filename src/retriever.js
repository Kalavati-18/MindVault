import { config } from './config.js';
import { getEmbedding, cosineSimilarity } from './embeddings.js';

class InMemoryRetriever {
  constructor() {
    /** @type {Map<string, { id: string, filename: string, size: number, chunkCount: number, pageCount: number, uploadTime: string }>} */
    this.documents = new Map();
    /** @type {Array<{ id: string, docId: string, filename: string, page: number|null, chunkIndex: number, text: string, charCount: number, embedding: number[] }>} */
    this.chunks = [];
  }

  /**
   * Adds a processed document and its pre-computed embedded chunks to memory.
   *
   * @param {{ id: string, filename: string, size: number, pageCount: number }} metadata
   * @param {Array<{ id: string, docId: string, filename: string, page: number|null, chunkIndex: number, text: string, charCount: number, embedding: number[] }>} chunksWithEmbeddings
   */
  addDocument(metadata, chunksWithEmbeddings) {
    if (!metadata || !metadata.id) {
      throw new Error('Valid document metadata with ID is required.');
    }

    const docRecord = {
      id: metadata.id,
      filename: metadata.filename,
      size: metadata.size,
      chunkCount: chunksWithEmbeddings.length,
      pageCount: metadata.pageCount || 1,
      uploadTime: new Date().toISOString()
    };

    // Store document record
    this.documents.set(metadata.id, docRecord);

    // Append chunks
    this.chunks.push(...chunksWithEmbeddings);

    return docRecord;
  }

  /**
   * Retrieves single document metadata by ID.
   *
   * @param {string} docId
   * @returns {object|null}
   */
  getDocument(docId) {
    return this.documents.get(docId) || null;
  }

  /**
   * Removes a document and all of its chunks from memory.
   *
   * @param {string} docId
   * @returns {boolean} true if removed, false if not found
   */
  removeDocument(docId) {
    if (!this.documents.has(docId)) {
      return false;
    }

    this.documents.delete(docId);
    this.chunks = this.chunks.filter((c) => c.docId !== docId);
    return true;
  }

  /**
   * Clears all stored documents and chunks.
   */
  clearAll() {
    this.documents.clear();
    this.chunks = [];
  }

  /**
   * Returns metadata list of all active documents.
   */
  getDocuments() {
    return Array.from(this.documents.values());
  }

  /**
   * Returns all chunks for a specific document, or all chunks across all documents.
   *
   * @param {string} [docId='all']
   * @returns {Array<any>}
   */
  getChunksForDocument(docId = 'all') {
    if (!docId || docId === 'all') {
      return [...this.chunks];
    }
    return this.chunks.filter((c) => c.docId === docId);
  }

  /**
   * Prepares structured document content for whole-document tasks (summarization, revision, exam prep)
   * without needing a similarity search. Evenly samples chunks if document exceeds maxChunks.
   *
   * @param {string} [docId='all']
   * @param {number} [maxChunks=25]
   * @returns {{ chunks: Array<any>, totalChunks: number, docTitles: string[] }}
   */
  getFormattedDocumentContent(docId = 'all', maxChunks = 25) {
    const matchingChunks = this.getChunksForDocument(docId);
    if (matchingChunks.length === 0) {
      return { chunks: [], totalChunks: 0, docTitles: [] };
    }

    const uniqueTitles = [...new Set(matchingChunks.map((c) => c.filename))];

    if (matchingChunks.length <= maxChunks) {
      return {
        chunks: matchingChunks,
        totalChunks: matchingChunks.length,
        docTitles: uniqueTitles
      };
    }

    // Sample evenly across the entire document
    const step = matchingChunks.length / maxChunks;
    const sampled = [];
    for (let i = 0; i < maxChunks; i++) {
      const idx = Math.min(Math.floor(i * step), matchingChunks.length - 1);
      sampled.push(matchingChunks[idx]);
    }

    return {
      chunks: sampled,
      totalChunks: matchingChunks.length,
      docTitles: uniqueTitles
    };
  }

  /**
   * Returns high-level statistics of the in-memory knowledge base.
   */
  getStats() {
    return {
      documentCount: this.documents.size,
      chunkCount: this.chunks.length,
      totalChars: this.chunks.reduce((sum, c) => sum + (c.charCount || 0), 0)
    };
  }

  /**
   * Retrieves the most relevant chunks for a question using cosine similarity
   * and lexical matching boost, scoped to a specific document or all documents.
   *
   * @param {string} queryText
   * @param {object} options
   * @param {string} [options.docId]
   * @param {number} [options.similarityThreshold]
   * @param {number} [options.topK]
   * @returns {Promise<{ status: 'SUCCESS'|'EMPTY_KB'|'BELOW_THRESHOLD', chunks: Array<any>, topScore?: number, bestScore?: number, message?: string }>}
   */
  async retrieve(queryText, options = {}) {
    if (this.chunks.length === 0) {
      return {
        status: 'EMPTY_KB',
        chunks: [],
        message: 'Your document library is currently empty. Please upload some study notes or PDFs first!'
      };
    }

    // Filter by selected document scope if specified
    const targetChunks = (options.docId && options.docId !== 'all')
      ? this.chunks.filter((c) => c.docId === options.docId)
      : this.chunks;

    if (targetChunks.length === 0) {
      return {
        status: 'BELOW_THRESHOLD',
        chunks: [],
        bestScore: 0,
        message: 'No chunks found for the selected document. The file may have been removed.'
      };
    }

    const threshold = typeof options.similarityThreshold === 'number'
      ? options.similarityThreshold
      : config.similarityThreshold;
    const topK = typeof options.topK === 'number' ? options.topK : config.topK;

    // Generate embedding for user question
    const queryVec = await getEmbedding(queryText);

    // Extract significant keywords from query for lexical matching boost
    const queryTokens = (queryText.toLowerCase().match(/\b[a-z0-9_]{3,}\b/g) || []).filter(
      (w) => !['what', 'when', 'where', 'which', 'who', 'whom', 'this', 'that', 'with', 'from', 'explain', 'describe'].includes(w)
    );

    // Score target chunks
    const scoredChunks = targetChunks.map((chunk) => {
      const cosScore = cosineSimilarity(queryVec, chunk.embedding);

      // Calculate keyword overlap
      let lexicalMatchCount = 0;
      if (queryTokens.length > 0) {
        const chunkLower = chunk.text.toLowerCase();
        for (const token of queryTokens) {
          if (chunkLower.includes(token)) {
            lexicalMatchCount++;
          }
        }
      }

      const lexicalFraction = queryTokens.length > 0 ? lexicalMatchCount / queryTokens.length : 0;
      // Combined hybrid score (80% dense vector, 20% lexical keyword overlap)
      const hybridScore = cosScore * 0.8 + lexicalFraction * 0.2;

      return {
        id: chunk.id,
        docId: chunk.docId,
        filename: chunk.filename,
        page: chunk.page,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        cosScore: Math.round(cosScore * 1000) / 1000,
        score: Math.round(hybridScore * 1000) / 1000
      };
    });

    // Sort descending by combined score
    scoredChunks.sort((a, b) => b.score - a.score);

    const bestScore = scoredChunks[0] ? scoredChunks[0].score : 0;

    // Filter by threshold
    const passingChunks = scoredChunks.filter((chunk) => chunk.score >= threshold);

    if (passingChunks.length === 0) {
      return {
        status: 'BELOW_THRESHOLD',
        chunks: [],
        bestScore,
        message: `No sufficiently relevant document excerpts were found for your question (highest similarity: ${bestScore}, required: ${threshold}).`
      };
    }

    const topChunks = passingChunks.slice(0, topK);

    return {
      status: 'SUCCESS',
      chunks: topChunks,
      topScore: topChunks[0].score,
      bestScore
    };
  }
}

// Export singleton instance
export const retriever = new InMemoryRetriever();
