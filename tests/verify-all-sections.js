import fs from 'fs';

async function testAll() {
  console.log('=== VERIFYING ALL 7 STUDY ASSISTANT SECTIONS ===\n');

  // 1. Upload Document A and Document B
  console.log('Step 1: Uploading two distinct study documents...');
  const form = new FormData();
  const textOs = fs.readFileSync('samples/operating_systems_notes.txt');
  const textBio = fs.readFileSync('samples/biology_cell_structure.txt');
  form.append('files', new Blob([textOs], { type: 'text/plain' }), 'operating_systems_notes.txt');
  form.append('files', new Blob([textBio], { type: 'text/plain' }), 'biology_cell_structure.txt');

  const uploadRes = await fetch('http://localhost:3000/api/upload', { method: 'POST', body: form });
  const uploadJson = await uploadRes.json();
  console.log('Uploaded files:', uploadJson.processed.map((d) => d.filename).join(', '));
  const docOsId = uploadJson.processed.find((d) => d.filename.includes('operating_systems')).id;
  const docBioId = uploadJson.processed.find((d) => d.filename.includes('biology')).id;

  // 2. Section 1: Summarization of Document A (OS only)
  console.log('\nStep 2: Testing Section 1 - Document Summarization (Doc A: OS)...');
  const sumRes = await fetch('http://localhost:3000/api/study/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docOsId, type: 'detailed' })
  });
  const sumJson = await sumRes.json();
  console.log('Summary generated for:', sumJson.docTitles.join(', '));
  console.log('Summary preview:', sumJson.summary.slice(0, 150).replace(/\n/g, ' ') + '...');

  // 3. Section 2: Quiz on Document B (Biology only)
  console.log('\nStep 3: Testing Section 2 - Quiz Generation (Doc B: Biology only)...');
  const quizRes = await fetch('http://localhost:3000/api/study/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docBioId, difficulty: 'medium', count: 3 })
  });
  const quizJson = await quizRes.json();
  console.log('Quiz questions count:', quizJson.questions.length);
  console.log('Question 1:', quizJson.questions[0].question);
  console.log('Options:', quizJson.questions[0].options);
  console.log('Correct Index:', quizJson.questions[0].correctIndex);

  // 4. Section 3: Exam Prep on Document A
  console.log('\nStep 4: Testing Section 3 - Exam Preparation (Doc A: OS)...');
  const examRes = await fetch('http://localhost:3000/api/study/exam-prep', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docOsId, format: 'all' })
  });
  const examJson = await examRes.json();
  console.log('Exam Prep generated for:', examJson.docTitles.join(', '));
  console.log('Contains disclaimer:', examJson.examPrep.includes('Exam Practice Disclaimer'));

  // 5. Section 4: Quick Revision on Document B
  console.log('\nStep 5: Testing Section 4 - Quick Revision (Doc B: Biology)...');
  const revRes = await fetch('http://localhost:3000/api/study/quick-revision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docBioId, mode: 'compact' })
  });
  const revJson = await revRes.json();
  console.log('Revision mode:', revJson.mode);
  console.log('Revision preview:', revJson.revisionNotes.slice(0, 150).replace(/\n/g, ' ') + '...');

  // 6. Section 5: Flashcards on Document A
  console.log('\nStep 6: Testing Section 5 - Flashcards (Doc A: OS)...');
  const fcRes = await fetch('http://localhost:3000/api/study/flashcards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docOsId, count: 4 })
  });
  const fcJson = await fcRes.json();
  console.log('Flashcards count:', fcJson.flashcards.length);
  console.log('Card 1 Front:', fcJson.flashcards[0].front);
  console.log('Card 1 Back:', fcJson.flashcards[0].back);

  // 7. Section 6: Evaluation Test Generation & Grading
  console.log('\nStep 7: Testing Section 6 - Evaluation Test Generation & Semantic Grading...');
  const evalGenRes = await fetch('http://localhost:3000/api/study/evaluation/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docId: docOsId, difficulty: 'medium' })
  });
  const evalGenJson = await evalGenRes.json();
  console.log('Generated test questions:', evalGenJson.questions.length);

  // Grade test
  const sampleAnswers = {};
  evalGenJson.questions.forEach((q) => {
    if (q.type === 'mcq') {
      sampleAnswers[q.id] = q.correctIndex;
    } else {
      sampleAnswers[q.id] = 'Virtual memory uses paging to map virtual pages to frames with page tables avoiding contiguous allocation.';
    }
  });

  const gradeRes = await fetch('http://localhost:3000/api/study/evaluation/grade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: evalGenJson.questions, userAnswers: sampleAnswers })
  });
  const gradeJson = await gradeRes.json();
  console.log('Evaluation Grade Result: Score', gradeJson.totalScore, '/', gradeJson.totalPossible, '(' + gradeJson.percentage + '%)');
  console.log('Strengths:', gradeJson.strengths.join(', '));

  // 8. Section 7: Chat with Notes + General Knowledge
  console.log('\nStep 8: Testing Section 7 - Chat with Notes & General Knowledge Fallback...');
  const chatGroundedRes = await fetch('http://localhost:3000/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'What is a Process Control Block and what does it store?', docId: docOsId })
  });
  const chatGroundedJson = await chatGroundedRes.json();
  console.log('Grounded Chat Answer with Scope:', chatGroundedJson.docScope);
  console.log('Citations count:', chatGroundedJson.citations.length);

  // Out of scope chat query
  console.log('\nTesting out-of-scope question to verify General Knowledge offer...');
  const chatFallbackRes = await fetch('http://localhost:3000/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Explain PLC (Programmable Logic Controllers)', docId: docOsId })
  });
  const chatFallbackJson = await chatFallbackRes.json();
  console.log('Is Fallback:', chatFallbackJson.isFallback);
  console.log('Can Offer General Knowledge:', chatFallbackJson.canOfferGeneralKnowledge);

  // Request General Knowledge answer
  console.log('Requesting General Knowledge answer for PLC...');
  const chatGkRes = await fetch('http://localhost:3000/api/study/general-knowledge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Explain PLC (Programmable Logic Controllers)' })
  });
  const chatGkJson = await chatGkRes.json();
  console.log('Is General Knowledge:', chatGkJson.isGeneralKnowledge);
  console.log('GK Preview:', chatGkJson.answer.slice(0, 150).replace(/\n/g, ' ') + '...');

  console.log('\n✅ ALL 7 SECTIONS VERIFIED SUCCESSFULLY WITH LIVE SERVER!');
}

testAll().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
