import { describe, it } from 'node:test';
import assert from 'node:assert';
import { cosineSimilarity, generateFallbackEmbedding } from '../src/embeddings.js';

describe('Vector Mathematics & Cosine Similarity', () => {
  it('should return 1.0 for identical normalized vectors', () => {
    const vecA = [0.6, 0.8, 0.0];
    const vecB = [0.6, 0.8, 0.0];
    const similarity = cosineSimilarity(vecA, vecB);

    assert.ok(Math.abs(similarity - 1.0) < 1e-5, `Expected ~1.0, got ${similarity}`);
  });

  it('should return 0.0 for orthogonal vectors', () => {
    const vecA = [1.0, 0.0, 0.0];
    const vecB = [0.0, 1.0, 0.0];
    const similarity = cosineSimilarity(vecA, vecB);

    assert.strictEqual(similarity, 0.0);
  });

  it('should return -1.0 for opposite vectors', () => {
    const vecA = [1.0, 0.0];
    const vecB = [-1.0, 0.0];
    const similarity = cosineSimilarity(vecA, vecB);

    assert.ok(Math.abs(similarity - (-1.0)) < 1e-5);
  });

  it('should safely return 0 for zero vectors or mismatched dimensions', () => {
    assert.strictEqual(cosineSimilarity([0, 0], [0, 0]), 0);
    assert.strictEqual(cosineSimilarity([1, 2], [1, 2, 3]), 0);
    assert.strictEqual(cosineSimilarity(null, [1, 2]), 0);
  });

  it('should produce unit-length vectors with generateFallbackEmbedding', () => {
    const embedding = generateFallbackEmbedding('Cellular respiration produces ATP in mitochondria.');
    assert.strictEqual(embedding.length, 384);

    let norm = 0;
    for (const val of embedding) {
      norm += val * val;
    }
    const magnitude = Math.sqrt(norm);
    assert.ok(Math.abs(magnitude - 1.0) < 1e-4, `Expected unit magnitude ~1.0, got ${magnitude}`);
  });

  it('should score semantically overlapping texts higher than unrelated texts', () => {
    const query = generateFallbackEmbedding('mitochondria cellular respiration energy');
    const relevantDoc = generateFallbackEmbedding('mitochondria generates ATP energy through cellular respiration.');
    const unrelatedDoc = generateFallbackEmbedding('The French Revolution began with the storming of the Bastille.');

    const scoreRelevant = cosineSimilarity(query, relevantDoc);
    const scoreUnrelated = cosineSimilarity(query, unrelatedDoc);

    assert.ok(
      scoreRelevant > scoreUnrelated,
      `Expected relevant score (${scoreRelevant}) to be higher than unrelated (${scoreUnrelated})`
    );
  });
});
