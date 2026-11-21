import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { retriever } from '../src/retriever.js';
import { getEmbedding } from '../src/embeddings.js';

describe('In-Memory Retriever & RAG Search', () => {
  beforeEach(() => {
    retriever.clearAll();
  });

  it('should return EMPTY_KB status when no documents exist', async () => {
    const res = await retriever.retrieve('What is Ohm law?');
    assert.strictEqual(res.status, 'EMPTY_KB');
    assert.strictEqual(res.chunks.length, 0);
  });

  it('should add documents and retrieve matching chunks above threshold', async () => {
    const docId = 'doc_circuits_01';
    const filename = 'electronics_notes.txt';
    const textChunk1 = 'Ohm law states that electric current through a conductor between two points is directly proportional to voltage, represented as V = I * R.';
    const textChunk2 = 'Photosynthesis uses sunlight to synthesize nutrients from carbon dioxide and water.';

    const emb1 = await getEmbedding(textChunk1);
    const emb2 = await getEmbedding(textChunk2);

    retriever.addDocument(
      { id: docId, filename, size: 500, pageCount: 1 },
      [
        { id: `${docId}_c1`, docId, filename, page: 1, chunkIndex: 1, text: textChunk1, charCount: textChunk1.length, embedding: emb1 },
        { id: `${docId}_c2`, docId, filename, page: 1, chunkIndex: 2, text: textChunk2, charCount: textChunk2.length, embedding: emb2 }
      ]
    );

    const stats = retriever.getStats();
    assert.strictEqual(stats.documentCount, 1);
    assert.strictEqual(stats.chunkCount, 2);

    // Retrieve question related to Ohm's law
    const res = await retriever.retrieve('What is Ohm law formula relating voltage and resistance?', {
      similarityThreshold: 0.25,
      topK: 2
    });

    assert.strictEqual(res.status, 'SUCCESS');
    assert.ok(res.chunks.length >= 1);
    assert.strictEqual(res.chunks[0].id, `${docId}_c1`);
    assert.ok(res.chunks[0].score > 0.25);
  });

  it('should return BELOW_THRESHOLD when query is completely irrelevant to indexed chunks', async () => {
    const docId = 'doc_history_01';
    const filename = 'history.txt';
    const text = 'The Roman Empire transitioned from a republic under Augustus Caesar in 27 BC.';
    const emb = await getEmbedding(text);

    retriever.addDocument(
      { id: docId, filename, size: 200, pageCount: 1 },
      [{ id: `${docId}_c1`, docId, filename, page: 1, chunkIndex: 1, text, charCount: text.length, embedding: emb }]
    );

    // Search for completely unrelated quantum physics query with reasonable threshold
    const res = await retriever.retrieve('Calculate the quantum mechanical spin angular momentum of an electron', {
      similarityThreshold: 0.7
    });

    assert.strictEqual(res.status, 'BELOW_THRESHOLD');
    assert.strictEqual(res.chunks.length, 0);
  });

  it('should remove a document and its chunks', async () => {
    const docId = 'doc_remove_me';
    const emb = await getEmbedding('Temporary study note content');

    retriever.addDocument(
      { id: docId, filename: 'temp.txt', size: 100, pageCount: 1 },
      [{ id: `${docId}_c1`, docId, filename: 'temp.txt', page: 1, chunkIndex: 1, text: 'Temporary study note content', charCount: 30, embedding: emb }]
    );

    assert.strictEqual(retriever.getStats().documentCount, 1);

    const removed = retriever.removeDocument(docId);
    assert.strictEqual(removed, true);
    assert.strictEqual(retriever.getStats().documentCount, 0);
    assert.strictEqual(retriever.getStats().chunkCount, 0);
  });
});
