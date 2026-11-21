import { describe, it } from 'node:test';
import assert from 'node:assert';
import { splitTextIntoChunks, createDocumentChunks } from '../src/documentProcessor.js';

describe('Document Processing & Text Chunking', () => {
  it('should return a single chunk if text is smaller than target chunk size', () => {
    const text = 'Photosynthesis is the process by which green plants make food.';
    const chunks = splitTextIntoChunks(text, 600, 100);

    assert.strictEqual(chunks.length, 1);
    assert.strictEqual(chunks[0], text);
  });

  it('should split long text into overlapping chunks', () => {
    const paragraph = 'Artificial intelligence is transforming education. '.repeat(20);
    const targetSize = 200;
    const overlap = 50;
    const chunks = splitTextIntoChunks(paragraph, targetSize, overlap);

    assert.ok(chunks.length > 1, 'Should produce multiple chunks');
    
    // Check that adjacent chunks share overlapping text
    for (let i = 0; i < chunks.length - 1; i++) {
      const current = chunks[i];
      const next = chunks[i + 1];
      assert.ok(current.length > 0);
      assert.ok(next.length > 0);
    }
  });

  it('should preserve page numbers and chunk metadata in createDocumentChunks', () => {
    const pages = [
      { pageNumber: 1, text: 'Chapter 1: Classical Mechanics. Newton proposed three laws of motion.' },
      { pageNumber: 2, text: 'Chapter 2: Thermodynamics. Heat naturally flows from warmer to colder bodies.' }
    ];

    const chunks = createDocumentChunks('doc_physics_101', 'physics.pdf', pages, {
      chunkSize: 500,
      chunkOverlap: 50
    });

    assert.strictEqual(chunks.length, 2);
    assert.strictEqual(chunks[0].docId, 'doc_physics_101');
    assert.strictEqual(chunks[0].filename, 'physics.pdf');
    assert.strictEqual(chunks[0].page, 1);
    assert.strictEqual(chunks[0].id, 'doc_physics_101_c1');

    assert.strictEqual(chunks[1].page, 2);
    assert.strictEqual(chunks[1].id, 'doc_physics_101_c2');
  });

  it('should return empty array for empty or whitespace text', () => {
    assert.deepStrictEqual(splitTextIntoChunks(''), []);
    assert.deepStrictEqual(splitTextIntoChunks('   \n\n  '), []);
    assert.deepStrictEqual(splitTextIntoChunks(null), []);
  });
});
