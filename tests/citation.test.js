import { describe, it } from 'node:test';
import assert from 'node:assert';
import { validateCitations } from '../src/prompt.js';

describe('Citation Validation & Verification', () => {
  const mockRetrievedChunks = [
    {
      id: 'doc_cs101_c1',
      docId: 'doc_cs101',
      filename: 'operating_systems.pdf',
      page: 14,
      score: 0.88,
      text: 'A deadlock occurs when a set of processes are blocked because each process is holding a resource and waiting for another resource held by some other process.'
    },
    {
      id: 'doc_cs101_c2',
      docId: 'doc_cs101',
      filename: 'operating_systems.pdf',
      page: 15,
      score: 0.79,
      text: 'The four Coffman conditions for deadlock are: Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait.'
    }
  ];

  it('should verify legitimate citations referencing actual retrieved chunk IDs', () => {
    const answer = `A deadlock happens when processes cannot proceed because they mutually hold required resources [SOURCE ID: doc_cs101_c1]. There are four necessary conditions including circular wait [SOURCE ID: doc_cs101_c2].`;

    const result = validateCitations(answer, mockRetrievedChunks);

    assert.strictEqual(result.hasCitations, true);
    assert.strictEqual(result.verifiedCitations.length, 2);
    assert.strictEqual(result.fabricatedCitations.length, 0);

    assert.strictEqual(result.verifiedCitations[0].sourceId, 'doc_cs101_c1');
    assert.strictEqual(result.verifiedCitations[0].filename, 'operating_systems.pdf');
    assert.strictEqual(result.verifiedCitations[0].page, 14);

    assert.strictEqual(result.verifiedCitations[1].sourceId, 'doc_cs101_c2');
    assert.strictEqual(result.verifiedCitations[1].page, 15);
  });

  it('should detect fabricated source citations that were not in retrieved evidence', () => {
    const answer = `Virtual memory provides an illusion of a large memory space [SOURCE ID: doc_fake999_c5]. It also optimizes page swaps [SOURCE ID: doc_cs101_c1].`;

    const result = validateCitations(answer, mockRetrievedChunks);

    assert.strictEqual(result.verifiedCitations.length, 1);
    assert.strictEqual(result.verifiedCitations[0].sourceId, 'doc_cs101_c1');

    assert.strictEqual(result.fabricatedCitations.length, 1);
    assert.strictEqual(result.fabricatedCitations[0], 'doc_fake999_c5');
  });

  it('should extract filename citations if model references file directly', () => {
    const answer = `According to operating_systems.pdf, deadlocks require four fundamental conditions to hold simultaneously.`;

    const result = validateCitations(answer, mockRetrievedChunks);

    assert.strictEqual(result.hasCitations, true);
    assert.ok(result.verifiedCitations.length >= 1);
    assert.strictEqual(result.verifiedCitations[0].filename, 'operating_systems.pdf');
  });

  it('should return empty lists when answer contains no citations', () => {
    const answer = `This is a generic statement without any citations or references.`;
    const result = validateCitations(answer, mockRetrievedChunks);

    assert.strictEqual(result.hasCitations, false);
    assert.strictEqual(result.verifiedCitations.length, 0);
    assert.strictEqual(result.fabricatedCitations.length, 0);
  });
});
