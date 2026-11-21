import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { retriever } from '../src/retriever.js';
import { getEmbedding } from '../src/embeddings.js';
import { gradeEvaluation } from '../src/studyTools.js';
import { detectDocumentWideQuestion } from '../src/prompt.js';

describe('Study Tools, Document Scoping & Evaluation Grading', () => {
  beforeEach(async () => {
    retriever.clearAll();

    // Index Document A (Operating Systems)
    const textA = 'Paging is a memory management scheme that eliminates contiguous allocation. The page table translates page number to frame number.';
    const embA = await getEmbedding(textA);
    retriever.addDocument(
      { id: 'doc_os', filename: 'os_notes.txt', size: 150, pageCount: 1 },
      [{ id: 'doc_os_c1', docId: 'doc_os', filename: 'os_notes.txt', page: 1, chunkIndex: 1, text: textA, charCount: textA.length, embedding: embA }]
    );

    // Index Document B (Biology)
    const textB = 'Mitochondria produce ATP through oxidative phosphorylation and the Krebs cycle in eukaryotic cells.';
    const embB = await getEmbedding(textB);
    retriever.addDocument(
      { id: 'doc_bio', filename: 'bio_notes.txt', size: 150, pageCount: 1 },
      [{ id: 'doc_bio_c1', docId: 'doc_bio', filename: 'bio_notes.txt', page: 1, chunkIndex: 1, text: textB, charCount: textB.length, embedding: embB }]
    );
  });

  it('should scope retrieval to a specific document and ignore unselected documents', async () => {
    // Query with scope set to doc_os only
    const resOs = await retriever.retrieve('What is the function of mitochondria?', { docId: 'doc_os' });
    // Since doc_os has no biology info, it should NOT return doc_bio chunks!
    assert.strictEqual(resOs.status, 'BELOW_THRESHOLD');
    assert.strictEqual(resOs.chunks.length, 0);

    // Now query with scope set to doc_bio
    const resBio = await retriever.retrieve('What is the function of mitochondria in ATP production?', { docId: 'doc_bio' });
    assert.strictEqual(resBio.status, 'SUCCESS');
    assert.strictEqual(resBio.chunks[0].docId, 'doc_bio');
    assert.strictEqual(resBio.chunks[0].filename, 'bio_notes.txt');
  });

  it('should extract formatted document content without needing question similarity search', () => {
    const osContent = retriever.getFormattedDocumentContent('doc_os');
    assert.strictEqual(osContent.chunks.length, 1);
    assert.strictEqual(osContent.docTitles[0], 'os_notes.txt');

    const allContent = retriever.getFormattedDocumentContent('all');
    assert.strictEqual(allContent.chunks.length, 2);
    assert.deepStrictEqual(allContent.docTitles.sort(), ['bio_notes.txt', 'os_notes.txt']);
  });

  it('should grade short answers using semantic similarity rather than exact string matching', async () => {
    const testQuestions = [
      {
        id: 1,
        type: 'mcq',
        question: 'Which organelle produces ATP?',
        options: ['Nucleus', 'Mitochondria', 'Ribosome', 'Golgi'],
        correctIndex: 1,
        maxMarks: 2,
        explanation: 'Mitochondria produce ATP.',
        topic: 'Cell Biology'
      },
      {
        id: 2,
        type: 'short_answer',
        question: 'Explain how virtual memory paging works.',
        modelAnswer: 'Paging divides memory into fixed-size pages and frames. The page table translates virtual page numbers to physical frame numbers to avoid contiguous allocation.',
        keyPoints: ['page table', 'frame', 'non-contiguous'],
        maxMarks: 5,
        topic: 'Operating Systems'
      }
    ];

    // Student provides paraphrase with different wording but correct semantic meaning
    const userAnswers = {
      1: 1, // Correct MCQ
      2: 'In virtual memory, the operating system uses a page table to map virtual pages into physical memory frames, allowing programs to run without contiguous memory.'
    };

    const gradeResult = await gradeEvaluation(testQuestions, userAnswers);

    assert.strictEqual(gradeResult.totalPossible, 7);
    // Student should earn full marks for MCQ (2) and high marks for good semantic explanation (> 3.5 out of 5)
    assert.ok(gradeResult.totalScore >= 5.5, `Expected score >= 5.5, got ${gradeResult.totalScore}`);
    assert.ok(gradeResult.percentage >= 75);
    assert.strictEqual(gradeResult.questionResults[0].isCorrect, true);
    assert.ok(gradeResult.questionResults[1].marksEarned > 3.0);
    assert.ok(gradeResult.questionResults[1].similarityScore > 0.5);
  });

  it('should award 0 marks for completely irrelevant or blank short answers', async () => {
    const testQuestions = [
      {
        id: 1,
        type: 'short_answer',
        question: 'What are Coffman conditions?',
        modelAnswer: 'The four conditions are Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait.',
        maxMarks: 5,
        topic: 'Operating Systems'
      }
    ];

    const blankResult = await gradeEvaluation(testQuestions, { 1: '' });
    assert.strictEqual(blankResult.totalScore, 0);

    const irrelevantResult = await gradeEvaluation(testQuestions, { 1: 'Photosynthesis is how plants turn sunlight into glucose.' });
    assert.ok(irrelevantResult.totalScore <= 1.0, `Expected low score for irrelevant answer, got ${irrelevantResult.totalScore}`);
  });

  it('Benchmark Q4: should award only justified partial credit (1.0/5) when student mentions overfitting without explaining hallucination mechanisms', async () => {
    const q4 = [
      {
        id: 4,
        type: 'short_answer',
        question: 'Why do large language models hallucinate?',
        modelAnswer: 'LLMs hallucinate due to context loss, lack of factual grounding in external knowledge, and the fact that they generate statistically probable text rather than verifying factual truth.',
        maxMarks: 5,
        topic: 'Generative AI'
      }
    ];

    const studentAnswer = {
      4: 'They try to touch every point in training data set which may lead to overfitting'
    };

    const result = await gradeEvaluation(q4, studentAnswer);
    const qResult = result.questionResults[0];

    // Must NOT award marks for missing explanations
    assert.strictEqual(qResult.marksEarned, 1.0, `Expected partial credit of 1.0, got ${qResult.marksEarned}`);
    assert.strictEqual(result.totalScore, 1.0);

    // Criteria marks must add up to marksEarned
    const criteriaSum = qResult.criterionScores.reduce((sum, c) => sum + c.marksEarned, 0);
    assert.strictEqual(Math.round(criteriaSum * 10) / 10, qResult.marksEarned);

    // Feedback must explicitly state what is correct, missing, and how to improve
    assert.ok(qResult.feedback.correct.length > 0, 'Should state what is correct');
    assert.ok(qResult.feedback.missing.includes('context loss') || qResult.feedback.missing.includes('factual grounding'), 'Should state missing mechanisms');
    assert.ok(qResult.feedback.improvement.length > 0, 'Should state how to improve');
  });

  it('Benchmark Q5: should award only limited identification credit (1.5/4) when student merely names methods without use case explanations', async () => {
    const q5 = [
      {
        id: 5,
        type: 'short_answer',
        question: 'Explain the methods for using LLMs (e.g., Direct API, Fine-Tuning, RAG) and their use cases.',
        modelAnswer: 'Direct Use (API) uses pre-trained models via prompt engineering for standard tasks. Fine-Tuning adapts model weights on task-specific domain datasets. RAG dynamically retrieves relevant external document context at query time to augment the prompt with grounded evidence.',
        maxMarks: 4,
        topic: 'Generative AI Architecture'
      }
    ];

    const studentAnswer = {
      5: 'Direct Use (API), Fine-Tuning, and RAG'
    };

    const result = await gradeEvaluation(q5, studentAnswer);
    const qResult = result.questionResults[0];

    // Must NOT receive 3.8/4; limited identification credit only
    assert.strictEqual(qResult.marksEarned, 1.5, `Expected 1.5/4 for naming only, got ${qResult.marksEarned}`);
    assert.strictEqual(result.totalScore, 1.5);

    // Criteria marks must add up to marksEarned
    const criteriaSum = qResult.criterionScores.reduce((sum, c) => sum + c.marksEarned, 0);
    assert.strictEqual(Math.round(criteriaSum * 10) / 10, qResult.marksEarned);

    // Feedback must state what is correct, missing, and how to improve
    assert.ok(qResult.feedback.correct.includes('identified'), 'Should state identification is correct');
    assert.ok(qResult.feedback.missing.toLowerCase().includes('use case') || qResult.feedback.missing.toLowerCase().includes('explanation'), 'Should state use case explanations are missing');
    assert.ok(qResult.feedback.improvement.length > 0, 'Should explain how to earn full marks');
  });

  it('Correct answers for Q4 and Q5 must receive full marks with complete criteria', async () => {
    const questions = [
      {
        id: 4,
        type: 'short_answer',
        question: 'Why do large language models hallucinate?',
        modelAnswer: 'LLMs hallucinate due to context loss, lack of factual grounding in external knowledge, and the fact that they generate statistically probable text rather than verifying factual truth.',
        maxMarks: 5,
        topic: 'Generative AI'
      },
      {
        id: 5,
        type: 'short_answer',
        question: 'Explain the methods for using LLMs (e.g., Direct API, Fine-Tuning, RAG) and their use cases.',
        modelAnswer: 'Direct Use (API) uses pre-trained models via prompt engineering for standard tasks. Fine-Tuning adapts model weights on task-specific domain datasets. RAG dynamically retrieves relevant external document context at query time to augment the prompt with grounded evidence.',
        maxMarks: 4,
        topic: 'Generative AI Architecture'
      }
    ];

    const fullAnswers = {
      4: 'Large language models hallucinate because they predict statistically probable next tokens rather than verifying factual truth. In addition, they lack real-time factual grounding in external sources, and can suffer from context loss or training cutoff limits.',
      5: '1. Direct Use (API): Sending prompts to pre-trained APIs for standard general tasks without modifying weights. 2. Fine-Tuning: Adapting model weights on specialized domain-specific datasets for specialized style or vocabulary. 3. RAG: Retrieving external document chunks dynamically at runtime to ground the answer in factual data.'
    };

    const result = await gradeEvaluation(questions, fullAnswers);

    assert.strictEqual(result.questionResults[0].marksEarned, 5.0, 'Q4 full answer should earn 5/5');
    assert.strictEqual(result.questionResults[1].marksEarned, 4.0, 'Q5 full answer should earn 4/4');
    assert.strictEqual(result.totalScore, 9.0);
    assert.strictEqual(result.percentage, 100);
  });

  it('should accurately detect document-wide questions vs targeted questions', () => {
    // Document-wide questions
    assert.strictEqual(detectDocumentWideQuestion('summarize my notes'), true);
    assert.strictEqual(detectDocumentWideQuestion('Give me a summary of the whole document'), true);
    assert.strictEqual(detectDocumentWideQuestion('list key concepts from my notes'), true);
    assert.strictEqual(detectDocumentWideQuestion('summarize definitions, formulas, or rules'), true);
    assert.strictEqual(detectDocumentWideQuestion('what are all the methods mentioned?'), true);
    assert.strictEqual(detectDocumentWideQuestion('list all stages and categories throughout the notes'), true);

    // Targeted questions (must use standard similarity retrieval)
    assert.strictEqual(detectDocumentWideQuestion('What is process scheduling?'), false);
    assert.strictEqual(detectDocumentWideQuestion('How does virtual memory paging translate addresses?'), false);
    assert.strictEqual(detectDocumentWideQuestion('What is ATP synthase?'), false);
    assert.strictEqual(detectDocumentWideQuestion('Explain quantum superposition in 2 sentences.'), false);
  });
});
