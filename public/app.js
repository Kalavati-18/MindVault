/**
 * MindVault — AI Personal Knowledge & Study Assistant
 * Multi-Tool Client with Persistent Conversations & Scoped Retrieval
 */

document.addEventListener('DOMContentLoaded', () => {
  // ================= Central Application State =================
  const state = {
    activeSection: 'chat',
    documents: [],
    configuredModel: 'gemini-3.5-flash-lite',
    chat: {
      conversations: {}, // Keyed by docScope: { [docScope: string]: Array<Message> }
      activeDocScope: 'all',
      promptVersion: 'advanced',
      isProcessing: false
    },
    summarization: {
      docScope: 'all',
      type: 'detailed',
      result: null,
      isLoading: false
    },
    quiz: {
      docScope: 'all',
      difficulty: 'medium',
      count: 5,
      questions: [],
      userAnswers: {},
      submitted: false,
      scoreResult: null,
      isLoading: false
    },
    examPrep: {
      docScope: 'all',
      format: 'all',
      result: null,
      isLoading: false
    },
    quickRevision: {
      docScope: 'all',
      mode: 'compact',
      result: null,
      isLoading: false
    },
    flashcards: {
      docScope: 'all',
      count: 6,
      cards: [],
      currentIdx: 0,
      isFlipped: false,
      knownIds: new Set(),
      needsRevisionIds: new Set(),
      filterRevisionOnly: false,
      isLoading: false
    },
    evaluation: {
      docScope: 'all',
      difficulty: 'medium',
      test: null,
      userAnswers: {},
      gradeResult: null,
      isLoading: false
    }
  };

  // Restore session chat conversations if available
  try {
    const savedConvs = sessionStorage.getItem('mindvault_chat_conversations');
    if (savedConvs) {
      state.chat.conversations = JSON.parse(savedConvs);
    }
    const oldHistory = sessionStorage.getItem('mindvault_chat_history');
    if (oldHistory && (!state.chat.conversations || Object.keys(state.chat.conversations).length === 0)) {
      state.chat.conversations = { all: JSON.parse(oldHistory) };
    }
    const savedScope = sessionStorage.getItem('mindvault_chat_active_scope');
    if (savedScope) {
      state.chat.activeDocScope = savedScope;
    }
  } catch (e) {
    console.warn('Could not restore chat session:', e);
  }

  // ================= UI Element References =================
  const fileInput = document.getElementById('file-input');
  const dropZone = document.getElementById('drop-zone');
  const uploadProgress = document.getElementById('upload-progress');
  const uploadError = document.getElementById('upload-error');
  const uploadSuccess = document.getElementById('upload-success');

  const docList = document.getElementById('doc-list');
  const docEmptyState = document.getElementById('doc-empty-state');
  const statDocs = document.getElementById('stat-docs');
  const statChunks = document.getElementById('stat-chunks');
  const btnClearDocs = document.getElementById('btn-clear-docs');

  const modelLabel = document.getElementById('model-label');
  const docCountLabel = document.getElementById('doc-count-label');

  // Navigation
  const navTabs = document.getElementById('nav-tabs');
  const toolSections = document.querySelectorAll('.tool-section');
  const allDocSelectors = document.querySelectorAll('.doc-scope-selector');

  // Chat Elements
  const messagesContainer = document.getElementById('messages-container');
  const welcomeCard = document.getElementById('welcome-card');
  const chatForm = document.getElementById('chat-form');
  const queryInput = document.getElementById('query-input');
  const charCounter = document.getElementById('char-counter');
  const btnSend = document.getElementById('btn-send');
  const btnClearChat = document.getElementById('btn-clear-chat');
  const promptSelect = document.getElementById('prompt-select');
  const chatDocScope = document.getElementById('chat-doc-scope');

  // Summarization Elements
  const summarizeDocScope = document.getElementById('summarize-doc-scope');
  const btnGenerateSummary = document.getElementById('btn-generate-summary');
  const btnEmptySummary = document.getElementById('btn-empty-summary');
  const summaryEmpty = document.getElementById('summary-empty');
  const summaryResult = document.getElementById('summary-result');
  const summaryMarkdown = document.getElementById('summary-markdown');
  const summaryMetaBadge = document.getElementById('summary-meta-badge');
  const btnCopySummary = document.getElementById('btn-copy-summary');

  // Quiz Elements
  const quizDocScope = document.getElementById('quiz-doc-scope');
  const quizDifficulty = document.getElementById('quiz-difficulty');
  const quizCount = document.getElementById('quiz-count');
  const btnGenerateQuiz = document.getElementById('btn-generate-quiz');
  const btnEmptyQuiz = document.getElementById('btn-empty-quiz');
  const quizEmpty = document.getElementById('quiz-empty');
  const quizWrapper = document.getElementById('quiz-wrapper');
  const quizQuestionsList = document.getElementById('quiz-questions-list');
  const quizForm = document.getElementById('quiz-form');
  const btnSubmitQuiz = document.getElementById('btn-submit-quiz');
  const btnRetakeQuiz = document.getElementById('btn-retake-quiz');
  const btnNewQuiz = document.getElementById('btn-new-quiz');
  const quizProgressText = document.getElementById('quiz-progress-text');
  const quizScoreBadge = document.getElementById('quiz-score-badge');

  // Exam Prep Elements
  const examprepDocScope = document.getElementById('examprep-doc-scope');
  const examprepFormat = document.getElementById('examprep-format');
  const btnGenerateExamprep = document.getElementById('btn-generate-examprep');
  const btnEmptyExamprep = document.getElementById('btn-empty-examprep');
  const examprepEmpty = document.getElementById('examprep-empty');
  const examprepResult = document.getElementById('examprep-result');
  const examprepMarkdown = document.getElementById('examprep-markdown');
  const btnCopyExamprep = document.getElementById('btn-copy-examprep');

  // Quick Revision Elements
  const revisionDocScope = document.getElementById('revision-doc-scope');
  const btnGenerateRevision = document.getElementById('btn-generate-revision');
  const btnEmptyRevision = document.getElementById('btn-empty-revision');
  const revisionEmpty = document.getElementById('revision-empty');
  const revisionResult = document.getElementById('revision-result');
  const revisionMarkdown = document.getElementById('revision-markdown');
  const revisionMetaBadge = document.getElementById('revision-meta-badge');
  const btnCopyRevision = document.getElementById('btn-copy-revision');

  // Flashcards Elements
  const flashcardDocScope = document.getElementById('flashcard-doc-scope');
  const flashcardCount = document.getElementById('flashcard-count');
  const btnGenerateFlashcards = document.getElementById('btn-generate-flashcards');
  const btnEmptyFlashcards = document.getElementById('btn-empty-flashcards');
  const flashcardsEmpty = document.getElementById('flashcards-empty');
  const flashcardsView = document.getElementById('flashcards-view');
  const fcContainer = document.getElementById('flashcard-container');
  const fcInner = document.getElementById('flashcard-inner');
  const fcFrontText = document.getElementById('fc-front-text');
  const fcBackText = document.getElementById('fc-back-text');
  const fcSourceText = document.getElementById('fc-source-text');
  const fcCounter = document.getElementById('fc-counter');
  const pillFcKnown = document.getElementById('pill-fc-known');
  const pillFcRevision = document.getElementById('pill-fc-revision');
  const fcFilterRevision = document.getElementById('fc-filter-revision');
  const btnFcPrev = document.getElementById('btn-fc-prev');
  const btnFcNext = document.getElementById('btn-fc-next');
  const btnFcFlip = document.getElementById('btn-fc-flip');
  const btnFcShuffle = document.getElementById('btn-fc-shuffle');
  const btnFcMarkKnown = document.getElementById('btn-fc-mark-known');
  const btnFcMarkRevision = document.getElementById('btn-fc-mark-revision');

  // Evaluation Elements
  const evalDocScope = document.getElementById('eval-doc-scope');
  const evalDifficulty = document.getElementById('eval-difficulty');
  const btnGenerateEval = document.getElementById('btn-generate-eval');
  const btnEmptyEval = document.getElementById('btn-empty-eval');
  const evaluationEmpty = document.getElementById('evaluation-empty');
  const evalTestWrapper = document.getElementById('eval-test-wrapper');
  const evalQuestionsList = document.getElementById('eval-questions-list');
  const evalTestForm = document.getElementById('eval-test-form');
  const evalResultsWrapper = document.getElementById('eval-results-wrapper');
  const evalScoreNum = document.getElementById('eval-score-num');
  const evalScorePct = document.getElementById('eval-score-pct');
  const evalStrengthsList = document.getElementById('eval-strengths-list');
  const evalWeaknessesList = document.getElementById('eval-weaknesses-list');
  const evalDetailedReview = document.getElementById('eval-detailed-review');
  const btnEvalRetake = document.getElementById('btn-eval-retake');

  // Audit Modal
  const btnViewAudit = document.getElementById('btn-view-audit');
  const auditModal = document.getElementById('audit-modal');
  const btnCloseAudit = document.getElementById('btn-close-audit');
  const btnModalDone = document.getElementById('btn-modal-done');
  const btnClearAudit = document.getElementById('btn-clear-audit');
  const auditModalBody = document.getElementById('audit-modal-body');

  // ================= XSS-Safe HTML & Markdown Renderer =================
  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMarkdown(rawText) {
    if (!rawText) return '';
    let text = escapeHtml(rawText);

    // 1. Code blocks
    text = text.replace(/```([\s\S]*?)```/g, (match, code) => {
      return `<pre><code>${code.trim()}</code></pre>`;
    });

    // 2. Inline code
    text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

    // 3. Bold & Italics
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

    // 4. Tables
    text = text.replace(/((?:\|[^\n]+\|\r?\n)+)/g, (match) => {
      const rows = match.trim().split('\n');
      if (rows.length < 2) return match;
      let tableHtml = '<table>';
      rows.forEach((row, rIdx) => {
        if (row.includes('---')) return; // skip delimiter
        const cells = row.split('|').map((c) => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
        if (cells.length === 0) return;
        tableHtml += '<tr>';
        cells.forEach((cell) => {
          tableHtml += rIdx === 0 ? `<th>${cell}</th>` : `<td>${cell}</td>`;
        });
        tableHtml += '</tr>';
      });
      tableHtml += '</table>';
      return tableHtml;
    });

    // 5. Line-by-line parsing for Headings, Blockquotes, Ordered/Unordered Lists, and Paragraphs
    const lines = text.split(/\r?\n/);
    const output = [];
    let inUl = false;
    let inOl = false;

    function closeLists() {
      if (inUl) { output.push('</ul>'); inUl = false; }
      if (inOl) { output.push('</ol>'); inOl = false; }
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        closeLists();
        continue;
      }

      // Check pre-rendered HTML blocks (tables, code blocks)
      if (trimmed.startsWith('<table>') || trimmed.startsWith('<pre>')) {
        closeLists();
        output.push(trimmed);
        continue;
      }

      // Headings
      if (/^####\s+(.*$)/.test(trimmed)) {
        closeLists();
        output.push(`<h4>${trimmed.replace(/^####\s+/, '')}</h4>`);
        continue;
      }
      if (/^###\s+(.*$)/.test(trimmed)) {
        closeLists();
        output.push(`<h3>${trimmed.replace(/^###\s+/, '')}</h3>`);
        continue;
      }
      if (/^##\s+(.*$)/.test(trimmed)) {
        closeLists();
        output.push(`<h2>${trimmed.replace(/^##\s+/, '')}</h2>`);
        continue;
      }
      if (/^#\s+(.*$)/.test(trimmed)) {
        closeLists();
        output.push(`<h1>${trimmed.replace(/^#\s+/, '')}</h1>`);
        continue;
      }

      // Blockquotes
      if (/^>\s?(.*$)/.test(trimmed)) {
        closeLists();
        output.push(`<blockquote>${trimmed.replace(/^>\s?/, '')}</blockquote>`);
        continue;
      }

      // Unordered lists (- or * or + with optional leading spaces)
      if (/^\s*[-*+]\s+(.*$)/.test(line)) {
        if (inOl) { output.push('</ol>'); inOl = false; }
        if (!inUl) { output.push('<ul>'); inUl = true; }
        const itemContent = line.replace(/^\s*[-*+]\s+/, '');
        output.push(`<li>${itemContent}</li>`);
        continue;
      }

      // Ordered lists (1. or 2. with optional leading spaces)
      if (/^\s*\d+\.\s+(.*$)/.test(line)) {
        if (inUl) { output.push('</ul>'); inUl = false; }
        if (!inOl) { output.push('<ol>'); inOl = true; }
        const itemContent = line.replace(/^\s*\d+\.\s+/, '');
        output.push(`<li>${itemContent}</li>`);
        continue;
      }

      // Plain paragraph line
      closeLists();
      output.push(`<p>${trimmed}</p>`);
    }
    closeLists();

    return output.join('\n');
  }

  // ================= Navigation Between Sections =================
  navTabs.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('.nav-tab');
    if (!tabBtn) return;
    const targetSection = tabBtn.getAttribute('data-section');
    switchSection(targetSection);
  });

  function switchSection(sectionId) {
    state.activeSection = sectionId;

    // Update active tab button
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      if (tab.getAttribute('data-section') === sectionId) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    // Switch visible tool section
    toolSections.forEach((sec) => {
      if (sec.id === `section-${sectionId}`) {
        sec.classList.add('active');
      } else {
        sec.classList.remove('active');
      }
    });
  }

  // ================= Reusable Document Selectors =================
  function updateAllDocumentSelectors() {
    allDocSelectors.forEach((sel) => {
      const currentVal = sel.value;
      sel.innerHTML = '<option value="all">📚 All Uploaded Documents</option>';

      state.documents.forEach((doc) => {
        const opt = document.createElement('option');
        opt.value = doc.id;
        opt.textContent = `📄 ${doc.filename}`;
        sel.appendChild(opt);
      });

      // Keep selected value if document still exists
      if (sel === chatDocScope) {
        if (state.chat.activeDocScope && (state.chat.activeDocScope === 'all' || state.documents.some((d) => d.id === state.chat.activeDocScope))) {
          sel.value = state.chat.activeDocScope;
        } else {
          sel.value = 'all';
          state.chat.activeDocScope = 'all';
        }
      } else {
        if (currentVal && (currentVal === 'all' || state.documents.some((d) => d.id === currentVal))) {
          sel.value = currentVal;
        } else {
          sel.value = 'all';
        }
      }
    });

    // Sync state scopes
    state.chat.activeDocScope = chatDocScope.value;
    state.summarization.docScope = summarizeDocScope.value;
    state.quiz.docScope = quizDocScope.value;
    state.examPrep.docScope = examprepDocScope.value;
    state.quickRevision.docScope = revisionDocScope.value;
    state.flashcards.docScope = flashcardDocScope.value;
    state.evaluation.docScope = evalDocScope.value;
  }

  // Listen to selector changes
  allDocSelectors.forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const sec = e.target.getAttribute('data-section');
      const val = e.target.value;
      if (sec === 'chat') {
        switchChatConversation(val);
      }
      if (sec === 'summarize') state.summarization.docScope = val;
      if (sec === 'quiz') state.quiz.docScope = val;
      if (sec === 'examprep') state.examPrep.docScope = val;
      if (sec === 'revision') state.quickRevision.docScope = val;
      if (sec === 'flashcard') state.flashcards.docScope = val;
      if (sec === 'eval') state.evaluation.docScope = val;
    });
  });

  // ================= App Initialization & Status Check =================
  async function fetchStatus() {
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error('Status endpoint unavailable');
      const data = await res.json();

      state.configuredModel = data.configuredModel || 'gemini-3.5-flash-lite';
      modelLabel.textContent = `Model: ${state.configuredModel}`;
      statDocs.textContent = data.stats.documentCount || 0;
      statChunks.textContent = data.stats.chunkCount || 0;
      docCountLabel.textContent = `${data.stats.documentCount || 0} Documents`;

      if (!data.isGeminiConfigured) {
        modelLabel.innerHTML = `⚠️ <span style="color:#ef4444">API Key Missing</span>`;
      }

      await fetchDocuments();
    } catch (err) {
      console.warn('Could not fetch server status:', err.message);
    }
  }

  async function fetchDocuments() {
    try {
      const res = await fetch('/api/documents');
      if (!res.ok) throw new Error('Failed to load documents');
      const data = await res.json();
      state.documents = data.documents || [];
      renderDocumentList();
      updateAllDocumentSelectors();
    } catch (err) {
      console.error('Error fetching documents:', err);
    }
  }

  function renderDocumentList() {
    statDocs.textContent = state.documents.length;
    docCountLabel.textContent = `${state.documents.length} Document${state.documents.length === 1 ? '' : 's'}`;

    if (state.documents.length === 0) {
      docList.innerHTML = '';
      docList.appendChild(docEmptyState);
      docEmptyState.style.display = 'block';
      return;
    }

    docEmptyState.style.display = 'none';
    docList.innerHTML = '';

    let totalChunks = 0;
    state.documents.forEach((doc) => {
      totalChunks += doc.chunkCount || 0;
      const isPdf = doc.filename.toLowerCase().endsWith('.pdf');
      const icon = isPdf ? '📄' : '📝';
      const sizeKb = (doc.size / 1024).toFixed(1);

      const item = document.createElement('div');
      item.className = 'doc-item';
      item.innerHTML = `
        <div class="doc-item-info">
          <span class="doc-item-icon">${icon}</span>
          <div class="doc-item-details">
            <span class="doc-item-name" title="${escapeHtml(doc.filename)}">${escapeHtml(doc.filename)}</span>
            <span class="doc-item-meta">
              <span>${doc.chunkCount} chunks</span>
              <span>•</span>
              <span>${sizeKb} KB</span>
              ${doc.pageCount ? `<span>•</span><span>${doc.pageCount} pg</span>` : ''}
            </span>
          </div>
        </div>
        <button class="btn-remove-doc" data-id="${doc.id}" title="Remove file">✕</button>
      `;

      item.querySelector('.btn-remove-doc').addEventListener('click', (e) => {
        e.stopPropagation();
        removeDocument(doc.id, doc.filename);
      });

      docList.appendChild(item);
    });

    statChunks.textContent = totalChunks;
  }

  // ================= Upload Handling =================
  function showUploadError(msg) {
    uploadError.textContent = msg;
    uploadError.style.display = 'block';
    uploadSuccess.style.display = 'none';
  }

  function showUploadSuccess(msg) {
    uploadSuccess.textContent = msg;
    uploadSuccess.style.display = 'block';
    uploadError.style.display = 'none';
    setTimeout(() => { uploadSuccess.style.display = 'none'; }, 4000);
  }

  async function handleFilesUpload(files) {
    if (!files || files.length === 0) return;

    uploadError.style.display = 'none';
    uploadSuccess.style.display = 'none';
    uploadProgress.style.display = 'flex';

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append('files', files[i]);
    }

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      uploadProgress.style.display = 'none';

      if (!res.ok) throw new Error(data.message || 'Upload failed');

      showUploadSuccess(data.message || 'Documents successfully loaded and indexed!');
      await fetchDocuments();
    } catch (err) {
      uploadProgress.style.display = 'none';
      showUploadError(err.message || 'Error uploading file.');
    } finally {
      fileInput.value = '';
    }
  }

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => { dropZone.classList.remove('dragover'); });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesUpload(e.dataTransfer.files);
    }
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesUpload(e.target.files);
    }
  });

  async function removeDocument(docId, filename) {
    if (!confirm(`Remove "${filename}" from the current session?`)) return;
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete document');
      await fetchDocuments();
    } catch (err) {
      alert(`Could not remove document: ${err.message}`);
    }
  }

  btnClearDocs.addEventListener('click', async () => {
    if (state.documents.length === 0) return;
    if (!confirm('Clear all uploaded documents and in-memory embeddings?')) return;
    try {
      const res = await fetch('/api/documents', { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to clear documents');
      await fetchDocuments();
      showUploadSuccess('All documents cleared from memory.');
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });

  // ================= 1. PERSISTENT CHAT WITH NOTES (PER-DOCUMENT CONVERSATIONS) =================
  function getActiveChatMessages() {
    const scope = state.chat.activeDocScope || 'all';
    if (!state.chat.conversations[scope]) {
      state.chat.conversations[scope] = [];
    }
    return state.chat.conversations[scope];
  }

  function saveChatToSession() {
    try {
      sessionStorage.setItem('mindvault_chat_conversations', JSON.stringify(state.chat.conversations));
      sessionStorage.setItem('mindvault_chat_active_scope', state.chat.activeDocScope || 'all');
      sessionStorage.setItem('mindvault_chat_history', JSON.stringify(getActiveChatMessages()));
    } catch (e) {
      console.warn('Could not save chat to session storage:', e);
    }
  }

  function switchChatConversation(newScope) {
    state.chat.activeDocScope = newScope;
    saveChatToSession();
    renderCurrentConversation();
  }

  function renderCurrentConversation() {
    messagesContainer.innerHTML = '';
    const msgs = getActiveChatMessages();
    if (msgs.length === 0) {
      messagesContainer.appendChild(welcomeCard);
      welcomeCard.style.display = 'block';
      const welcomeSubtitle = welcomeCard.querySelector('.welcome-subtitle');
      if (welcomeSubtitle) {
        if (state.chat.activeDocScope === 'all') {
          welcomeSubtitle.textContent = 'Upload study materials (PDF, TXT) and ask questions grounded directly in your notes.';
        } else {
          const selectedDoc = state.documents.find((d) => d.id === state.chat.activeDocScope);
          const docName = selectedDoc ? selectedDoc.filename : state.chat.activeDocScope;
          welcomeSubtitle.textContent = `Active Scope: ${docName}. Ask questions specific to this document.`;
        }
      }
    } else {
      welcomeCard.style.display = 'none';
      msgs.forEach((msg) => {
        if (msg.role === 'user') {
          appendUserMessageDOM(msg.text);
        } else {
          appendAssistantMessageDOM(msg);
        }
      });
      scrollToBottom();
    }
  }

  function renderSavedChatMessages() {
    renderCurrentConversation();
  }

  function scrollToBottom() {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function appendUserMessageDOM(text) {
    welcomeCard.style.display = 'none';
    const row = document.createElement('div');
    row.className = 'message-row user';
    row.innerHTML = `
      <div class="message-bubble">
        <p>${escapeHtml(text)}</p>
      </div>
      <div class="message-avatar">👤</div>
    `;
    messagesContainer.appendChild(row);
    scrollToBottom();
  }

  function appendAssistantMessageDOM({
    answer,
    sources = [],
    citations = [],
    highImpactWarning,
    isFallback,
    isGeneralKnowledge,
    generalKnowledgeDisclaimer,
    canOfferGeneralKnowledge,
    retrievalScore,
    durationMs,
    error,
    question
  }) {
    const loadingBubble = document.getElementById('loading-bubble');
    if (loadingBubble) loadingBubble.remove();

    const row = document.createElement('div');
    row.className = 'message-row assistant';

    let gkBadgeHtml = '';
    if (isGeneralKnowledge) {
      gkBadgeHtml = `
        <div class="general-knowledge-badge">
          <span>💡 General Knowledge Answer (Gemini)</span>
        </div>
      `;
    }

    let citationsHtml = '';
    if (citations && citations.length > 0) {
      // Deduplicate citations by sourceId or by filename + page
      const uniqueCitations = [];
      const seenCitations = new Set();
      for (const c of citations) {
        const key = `${c.sourceId || ''}_${c.filename}_${c.page || 'none'}`;
        if (!seenCitations.has(key)) {
          seenCitations.add(key);
          uniqueCitations.push(c);
        }
      }

      const itemsHtml = uniqueCitations.map((c) => {
        const pageText = c.page ? `Page ${c.page}` : 'Section';
        const scoreText = c.score ? `Similarity: ${c.score}` : '';
        return `
          <div class="citation-item">
            <div class="citation-item-title">
              <span>📄 <strong>${escapeHtml(c.filename)}</strong></span>
              <span class="citation-meta-pill">${pageText}${scoreText ? ` • ${scoreText}` : ''}</span>
            </div>
            <div class="citation-excerpt">"${escapeHtml(c.excerpt)}"</div>
          </div>
        `;
      }).join('');

      citationsHtml = `
        <div class="citations-card">
          <div class="citations-header" onclick="this.nextElementSibling.style.display = this.nextElementSibling.style.display === 'none' ? 'flex' : 'none'">
            <span>📚 Verified Source Citations (${uniqueCitations.length})</span>
            <span style="font-size:0.7rem;">▼ Toggle</span>
          </div>
          <div class="citations-list">${itemsHtml}</div>
        </div>
      `;
    }

    let gkOfferHtml = '';
    if (canOfferGeneralKnowledge && question) {
      gkOfferHtml = `
        <div style="margin-top: 10px;">
          <button class="btn-get-gk" data-question="${escapeHtml(question)}">
            💡 Get General Knowledge Answer
          </button>
        </div>
      `;
    }

    let warningHtml = '';
    if (highImpactWarning) {
      warningHtml = `
        <div class="alert alert-error" style="margin-top:10px; font-size:0.75rem;">
          ⚠️ <strong>Advisory:</strong> ${escapeHtml(highImpactWarning)}
        </div>
      `;
    }

    let metaFooter = '';
    if (durationMs !== undefined) {
      const sourceCount = sources ? sources.length : 0;
      metaFooter = `
        <div class="answer-footer-meta">
          <span>⏱️ ${durationMs}ms</span>
          ${sourceCount > 0 ? `<span>•</span><span>Chunks: ${sourceCount}</span>` : ''}
          ${retrievalScore ? `<span>•</span><span>Score: ${retrievalScore}</span>` : ''}
          ${isGeneralKnowledge ? `<span>•</span><span style="color:#b45309">General Knowledge</span>` : ''}
          ${isFallback ? `<span>•</span><span style="color:#d97706">Fallback: Not in Notes</span>` : ''}
        </div>
      `;
    }

    const contentHtml = error
      ? `<div class="alert alert-error"><strong>Error:</strong> ${escapeHtml(error)}</div>`
      : `<div class="markdown-body">${renderMarkdown(answer)}</div>`;

    row.innerHTML = `
      <div class="message-avatar">🧠</div>
      <div class="message-bubble">
        ${gkBadgeHtml}
        ${contentHtml}
        ${citationsHtml}
        ${gkOfferHtml}
        ${warningHtml}
        ${metaFooter}
      </div>
    `;

    // Hook up General Knowledge button if offered
    const gkBtn = row.querySelector('.btn-get-gk');
    if (gkBtn) {
      gkBtn.addEventListener('click', () => {
        const q = gkBtn.getAttribute('data-question');
        submitQuestion(q, true);
      });
    }

    messagesContainer.appendChild(row);
    scrollToBottom();
  }

  function appendLoadingBubble() {
    const row = document.createElement('div');
    row.className = 'message-row assistant message-loading';
    row.id = 'loading-bubble';
    row.innerHTML = `
      <div class="message-avatar">🧠</div>
      <div class="message-bubble">
        <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); font-size:0.85rem;">
          <div class="spinner"></div>
          <span>Retrieving evidence & generating grounded answer...</span>
        </div>
      </div>
    `;
    messagesContainer.appendChild(row);
    scrollToBottom();
    return row;
  }

  async function submitQuestion(questionText, forceGeneralKnowledge = false) {
    if (!questionText || !questionText.trim()) return;
    if (state.chat.isProcessing) return;

    const trimmed = questionText.trim();
    if (trimmed.length > 1000) {
      alert('Question is too long (maximum 1000 characters).');
      return;
    }

    queryInput.value = '';
    charCounter.textContent = '0 / 1000';
    queryInput.style.height = 'auto';

    const currentScope = state.chat.activeDocScope || 'all';
    const msgs = getActiveChatMessages();

    if (!forceGeneralKnowledge) {
      appendUserMessageDOM(trimmed);
      msgs.push({ role: 'user', text: trimmed });
      saveChatToSession();
    }

    appendLoadingBubble();
    state.chat.isProcessing = true;
    btnSend.disabled = true;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          docId: currentScope,
          promptVersion: state.chat.promptVersion,
          useGeneralKnowledge: forceGeneralKnowledge
        })
      });

      const data = await res.json();

      if (!res.ok) {
        const errorMsg = { role: 'assistant', error: data.message || data.error || 'Failed to generate answer from server.' };
        if (state.chat.activeDocScope === currentScope) {
          appendAssistantMessageDOM(errorMsg);
        }
        msgs.push(errorMsg);
      } else {
        const assistantMsg = {
          role: 'assistant',
          answer: data.answer,
          sources: data.sources,
          citations: data.citations,
          highImpactWarning: data.highImpactWarning,
          isFallback: data.isFallback,
          isGeneralKnowledge: data.isGeneralKnowledge,
          generalKnowledgeDisclaimer: data.generalKnowledgeDisclaimer,
          canOfferGeneralKnowledge: data.canOfferGeneralKnowledge,
          question: data.question,
          retrievalScore: data.retrievalScore,
          durationMs: data.durationMs,
          isDocumentWide: data.isDocumentWide
        };
        if (state.chat.activeDocScope === currentScope) {
          appendAssistantMessageDOM(assistantMsg);
        }
        msgs.push(assistantMsg);
      }
      saveChatToSession();
    } catch (err) {
      const networkErrorMsg = { role: 'assistant', error: `Network error: ${err.message}. Click retry to try again.` };
      if (state.chat.activeDocScope === currentScope) {
        appendAssistantMessageDOM(networkErrorMsg);
      }
      msgs.push(networkErrorMsg);
      saveChatToSession();
    } finally {
      state.chat.isProcessing = false;
      btnSend.disabled = false;
      queryInput.focus();
    }
  }

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitQuestion(queryInput.value);
  });

  queryInput.addEventListener('input', () => {
    queryInput.style.height = 'auto';
    queryInput.style.height = Math.min(queryInput.scrollHeight, 120) + 'px';
    charCounter.textContent = `${queryInput.value.length} / 1000`;
  });

  queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitQuestion(queryInput.value);
    }
  });

  document.querySelectorAll('.prompt-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-prompt');
      if (prompt) submitQuestion(prompt);
    });
  });

  btnClearChat.addEventListener('click', () => {
    const activeScope = state.chat.activeDocScope || 'all';
    const scopeLabel = activeScope === 'all'
      ? 'All Documents'
      : (state.documents.find((d) => d.id === activeScope)?.filename || activeScope);

    if (!confirm(`Are you sure you want to clear your conversation history for "${scopeLabel}"? (Other document conversations and your uploaded notes will NOT be cleared.)`)) {
      return;
    }

    state.chat.conversations[activeScope] = [];
    saveChatToSession();
    renderCurrentConversation();
  });

  promptSelect.addEventListener('change', (e) => {
    state.chat.promptVersion = e.target.value;
  });

  // ================= 2. SUMMARIZATION TOOL =================
  document.querySelectorAll('[data-summary-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-summary-type]').forEach((b) => b.classList.remove('active-mode'));
      btn.classList.add('active-mode');
      state.summarization.type = btn.getAttribute('data-summary-type');
    });
  });

  async function runSummarization() {
    if (state.summarization.isLoading) return;
    const docScope = summarizeDocScope.value;

    summaryEmpty.style.display = 'none';
    summaryResult.style.display = 'block';
    summaryMarkdown.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Reading whole document chunks & synthesizing ${state.summarization.type} summary...</span>
      </div>
    `;

    state.summarization.isLoading = true;
    btnGenerateSummary.disabled = true;

    try {
      const res = await fetch('/api/study/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docId: docScope,
          type: state.summarization.type
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to generate summary');

      state.summarization.result = data;
      summaryMetaBadge.textContent = `${data.type.toUpperCase()} SUMMARY (${data.docTitles.join(', ')})`;
      summaryMarkdown.innerHTML = renderMarkdown(data.summary);
    } catch (err) {
      summaryMarkdown.innerHTML = `
        <div class="alert alert-error">
          <strong>Summarization Error:</strong> ${escapeHtml(err.message)}
          <br><br>
          <button class="btn btn-outline btn-sm" id="btn-retry-summary">🔄 Retry</button>
        </div>
      `;
      document.getElementById('btn-retry-summary')?.addEventListener('click', runSummarization);
    } finally {
      state.summarization.isLoading = false;
      btnGenerateSummary.disabled = false;
    }
  }

  btnGenerateSummary.addEventListener('click', runSummarization);
  btnEmptySummary.addEventListener('click', runSummarization);

  btnCopySummary.addEventListener('click', () => {
    if (state.summarization.result?.summary) {
      navigator.clipboard.writeText(state.summarization.result.summary);
      btnCopySummary.textContent = '✓ Copied!';
      setTimeout(() => { btnCopySummary.textContent = '📋 Copy Summary'; }, 2000);
    }
  });

  // ================= 3. INTERACTIVE QUIZ TOOL =================
  async function runQuizGeneration() {
    if (state.quiz.isLoading) return;
    const docScope = quizDocScope.value;
    const diff = quizDifficulty.value;
    const cnt = parseInt(quizCount.value, 10);

    quizEmpty.style.display = 'none';
    quizWrapper.style.display = 'block';
    quizScoreBadge.style.display = 'none';
    btnRetakeQuiz.style.display = 'none';
    btnSubmitQuiz.style.display = 'inline-flex';
    quizProgressText.textContent = `Generating ${cnt} ${diff} MCQs from notes...`;
    quizQuestionsList.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Generating fact-grounded multiple-choice questions...</span>
      </div>
    `;

    state.quiz.isLoading = true;
    btnGenerateQuiz.disabled = true;

    try {
      const res = await fetch('/api/study/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: docScope, difficulty: diff, count: cnt })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to generate quiz');

      state.quiz.questions = data.questions || [];
      state.quiz.userAnswers = {};
      state.quiz.submitted = false;
      state.quiz.scoreResult = null;

      renderQuizQuestions();
    } catch (err) {
      quizQuestionsList.innerHTML = `
        <div class="alert alert-error">
          <strong>Quiz Error:</strong> ${escapeHtml(err.message)}
          <br><br>
          <button class="btn btn-outline btn-sm" id="btn-retry-quiz">🔄 Retry</button>
        </div>
      `;
      document.getElementById('btn-retry-quiz')?.addEventListener('click', runQuizGeneration);
    } finally {
      state.quiz.isLoading = false;
      btnGenerateQuiz.disabled = false;
    }
  }

  function renderQuizQuestions() {
    quizProgressText.textContent = `${state.quiz.questions.length} Questions (${state.quiz.questions[0]?.source || 'Notes'})`;
    quizQuestionsList.innerHTML = '';

    state.quiz.questions.forEach((q, qIdx) => {
      const card = document.createElement('div');
      card.className = 'quiz-question-card';
      card.id = `quiz-card-${q.id}`;

      const optionsHtml = q.options.map((opt, oIdx) => {
        const isSelected = state.quiz.userAnswers[q.id] === oIdx;
        let extraClass = isSelected ? 'selected' : '';

        if (state.quiz.submitted) {
          if (oIdx === q.correctIndex) {
            extraClass += ' correct';
          } else if (isSelected && oIdx !== q.correctIndex) {
            extraClass += ' incorrect';
          }
        }

        return `
          <div class="quiz-option ${extraClass}" data-qid="${q.id}" data-oidx="${oIdx}">
            <span style="font-weight:700;">${['A', 'B', 'C', 'D'][oIdx]}.</span>
            <span>${escapeHtml(opt)}</span>
          </div>
        `;
      }).join('');

      let explanationHtml = '';
      if (state.quiz.submitted) {
        explanationHtml = `
          <div class="quiz-explanation-box">
            <strong>💡 Explanation:</strong> ${escapeHtml(q.explanation)}
            <br><small style="color:var(--text-light); font-style:italic;">Source: ${escapeHtml(q.source)}</small>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="quiz-q-header">
          <span class="quiz-q-num">Q${qIdx + 1}</span>
          <span class="quiz-q-text">${escapeHtml(q.question)}</span>
        </div>
        <div class="quiz-options-group">
          ${optionsHtml}
        </div>
        ${explanationHtml}
      `;

      // Option click listener (only before submission)
      if (!state.quiz.submitted) {
        card.querySelectorAll('.quiz-option').forEach((optEl) => {
          optEl.addEventListener('click', () => {
            const qid = optEl.getAttribute('data-qid');
            const oidx = parseInt(optEl.getAttribute('data-oidx'), 10);
            state.quiz.userAnswers[qid] = oidx;
            card.querySelectorAll('.quiz-option').forEach((el) => el.classList.remove('selected'));
            optEl.classList.add('selected');
          });
        });
      }

      quizQuestionsList.appendChild(card);
    });
  }

  quizForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.quiz.submitted) return;

    let correctCount = 0;
    state.quiz.questions.forEach((q) => {
      const selected = state.quiz.userAnswers[q.id];
      if (selected === q.correctIndex) {
        correctCount++;
      }
    });

    state.quiz.submitted = true;
    const total = state.quiz.questions.length;
    const pct = Math.round((correctCount / total) * 100);

    quizScoreBadge.textContent = `Score: ${correctCount} / ${total} (${pct}%)`;
    quizScoreBadge.style.display = 'inline-block';
    btnSubmitQuiz.style.display = 'none';
    btnRetakeQuiz.style.display = 'inline-flex';

    renderQuizQuestions();
  });

  btnRetakeQuiz.addEventListener('click', () => {
    state.quiz.userAnswers = {};
    state.quiz.submitted = false;
    quizScoreBadge.style.display = 'none';
    btnRetakeQuiz.style.display = 'none';
    btnSubmitQuiz.style.display = 'inline-flex';
    renderQuizQuestions();
  });

  btnNewQuiz.addEventListener('click', runQuizGeneration);
  btnGenerateQuiz.addEventListener('click', runQuizGeneration);
  btnEmptyQuiz.addEventListener('click', runQuizGeneration);

  // ================= 4. EXAM PREPARATION TOOL =================
  async function runExamPrep() {
    if (state.examPrep.isLoading) return;
    const docScope = examprepDocScope.value;
    const format = examprepFormat.value;

    examprepEmpty.style.display = 'none';
    examprepResult.style.display = 'block';
    examprepMarkdown.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Generating practice questions, model answers, and marking schemes...</span>
      </div>
    `;

    state.examPrep.isLoading = true;
    btnGenerateExamprep.disabled = true;

    try {
      const res = await fetch('/api/study/exam-prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: docScope, format })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to generate exam prep');

      state.examPrep.result = data;
      examprepMarkdown.innerHTML = renderMarkdown(data.examPrep);
    } catch (err) {
      examprepMarkdown.innerHTML = `
        <div class="alert alert-error">
          <strong>Exam Prep Error:</strong> ${escapeHtml(err.message)}
          <br><br>
          <button class="btn btn-outline btn-sm" id="btn-retry-examprep">🔄 Retry</button>
        </div>
      `;
      document.getElementById('btn-retry-examprep')?.addEventListener('click', runExamPrep);
    } finally {
      state.examPrep.isLoading = false;
      btnGenerateExamprep.disabled = false;
    }
  }

  btnGenerateExamprep.addEventListener('click', runExamPrep);
  btnEmptyExamprep.addEventListener('click', runExamPrep);

  btnCopyExamprep.addEventListener('click', () => {
    if (state.examPrep.result?.examPrep) {
      navigator.clipboard.writeText(state.examPrep.result.examPrep);
      btnCopyExamprep.textContent = '✓ Copied!';
      setTimeout(() => { btnCopyExamprep.textContent = '📋 Copy Practice Questions'; }, 2000);
    }
  });

  // ================= 5. QUICK REVISION TOOL =================
  document.querySelectorAll('[data-revision-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-revision-mode]').forEach((b) => b.classList.remove('active-mode'));
      btn.classList.add('active-mode');
      state.quickRevision.mode = btn.getAttribute('data-revision-mode');
    });
  });

  async function runQuickRevision() {
    if (state.quickRevision.isLoading) return;
    const docScope = revisionDocScope.value;

    revisionEmpty.style.display = 'none';
    revisionResult.style.display = 'block';
    revisionMarkdown.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Generating high-density revision sheet and comparison tables...</span>
      </div>
    `;

    state.quickRevision.isLoading = true;
    btnGenerateRevision.disabled = true;

    try {
      const res = await fetch('/api/study/quick-revision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: docScope, mode: state.quickRevision.mode })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to generate revision');

      state.quickRevision.result = data;
      revisionMetaBadge.textContent = `${data.mode.toUpperCase()} REVISION SHEET`;
      revisionMarkdown.innerHTML = renderMarkdown(data.revisionNotes);
    } catch (err) {
      revisionMarkdown.innerHTML = `
        <div class="alert alert-error">
          <strong>Revision Error:</strong> ${escapeHtml(err.message)}
          <br><br>
          <button class="btn btn-outline btn-sm" id="btn-retry-revision">🔄 Retry</button>
        </div>
      `;
      document.getElementById('btn-retry-revision')?.addEventListener('click', runQuickRevision);
    } finally {
      state.quickRevision.isLoading = false;
      btnGenerateRevision.disabled = false;
    }
  }

  btnGenerateRevision.addEventListener('click', runQuickRevision);
  btnEmptyRevision.addEventListener('click', runQuickRevision);

  btnCopyRevision.addEventListener('click', () => {
    if (state.quickRevision.result?.revisionNotes) {
      navigator.clipboard.writeText(state.quickRevision.result.revisionNotes);
      btnCopyRevision.textContent = '✓ Copied!';
      setTimeout(() => { btnCopyRevision.textContent = '📋 Copy Sheet'; }, 2000);
    }
  });

  // ================= 6. FLASHCARDS TOOL =================
  async function runFlashcardsGeneration() {
    if (state.flashcards.isLoading) return;
    const docScope = flashcardDocScope.value;
    const count = parseInt(flashcardCount.value, 10);

    flashcardsEmpty.style.display = 'none';
    flashcardsView.style.display = 'none';

    const tempLoading = document.createElement('div');
    tempLoading.id = 'fc-temp-loading';
    tempLoading.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0; justify-content:center;">
        <div class="spinner"></div>
        <span>Generating interactive active-recall flashcards...</span>
      </div>
    `;
    document.getElementById('flashcards-content').appendChild(tempLoading);

    state.flashcards.isLoading = true;
    btnGenerateFlashcards.disabled = true;

    try {
      const res = await fetch('/api/study/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: docScope, count })
      });

      const data = await res.json();
      tempLoading.remove();

      if (!res.ok) throw new Error(data.message || data.error || 'Failed to generate flashcards');

      state.flashcards.cards = data.flashcards || [];
      state.flashcards.currentIdx = 0;
      state.flashcards.isFlipped = false;
      state.flashcards.knownIds = new Set();
      state.flashcards.needsRevisionIds = new Set();

      flashcardsView.style.display = 'flex';
      renderCurrentFlashcard();
    } catch (err) {
      tempLoading.remove();
      flashcardsEmpty.style.display = 'block';
      alert(`Flashcards Error: ${err.message}`);
    } finally {
      state.flashcards.isLoading = false;
      btnGenerateFlashcards.disabled = false;
    }
  }

  function getActiveFlashcardsList() {
    if (state.flashcards.filterRevisionOnly) {
      const filtered = state.flashcards.cards.filter((c) => state.flashcards.needsRevisionIds.has(c.id));
      return filtered.length > 0 ? filtered : state.flashcards.cards;
    }
    return state.flashcards.cards;
  }

  function renderCurrentFlashcard() {
    const list = getActiveFlashcardsList();
    if (list.length === 0) return;

    if (state.flashcards.currentIdx >= list.length) {
      state.flashcards.currentIdx = 0;
    }

    const card = list[state.flashcards.currentIdx];
    fcFrontText.textContent = card.front;
    fcBackText.textContent = card.back;
    fcSourceText.textContent = card.source ? `Source: ${card.source}` : '';

    state.flashcards.isFlipped = false;
    fcInner.classList.remove('flipped');

    fcCounter.textContent = `Card ${state.flashcards.currentIdx + 1} of ${list.length}`;
    pillFcKnown.textContent = `Known: ${state.flashcards.knownIds.size}`;
    pillFcRevision.textContent = `Needs Revision: ${state.flashcards.needsRevisionIds.size}`;

    btnFcPrev.disabled = state.flashcards.currentIdx === 0;
    btnFcNext.disabled = state.flashcards.currentIdx === list.length - 1;
  }

  function flipFlashcard() {
    state.flashcards.isFlipped = !state.flashcards.isFlipped;
    if (state.flashcards.isFlipped) {
      fcInner.classList.add('flipped');
    } else {
      fcInner.classList.remove('flipped');
    }
  }

  fcContainer.addEventListener('click', flipFlashcard);
  btnFcFlip.addEventListener('click', (e) => { e.stopPropagation(); flipFlashcard(); });

  btnFcNext.addEventListener('click', () => {
    const list = getActiveFlashcardsList();
    if (state.flashcards.currentIdx < list.length - 1) {
      state.flashcards.currentIdx++;
      renderCurrentFlashcard();
    }
  });

  btnFcPrev.addEventListener('click', () => {
    if (state.flashcards.currentIdx > 0) {
      state.flashcards.currentIdx--;
      renderCurrentFlashcard();
    }
  });

  btnFcShuffle.addEventListener('click', () => {
    // Fisher-Yates shuffle
    for (let i = state.flashcards.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.flashcards.cards[i], state.flashcards.cards[j]] = [state.flashcards.cards[j], state.flashcards.cards[i]];
    }
    state.flashcards.currentIdx = 0;
    renderCurrentFlashcard();
  });

  btnFcMarkKnown.addEventListener('click', () => {
    const list = getActiveFlashcardsList();
    const card = list[state.flashcards.currentIdx];
    if (card) {
      state.flashcards.knownIds.add(card.id);
      state.flashcards.needsRevisionIds.delete(card.id);
      if (state.flashcards.currentIdx < list.length - 1) {
        state.flashcards.currentIdx++;
      }
      renderCurrentFlashcard();
    }
  });

  btnFcMarkRevision.addEventListener('click', () => {
    const list = getActiveFlashcardsList();
    const card = list[state.flashcards.currentIdx];
    if (card) {
      state.flashcards.needsRevisionIds.add(card.id);
      state.flashcards.knownIds.delete(card.id);
      if (state.flashcards.currentIdx < list.length - 1) {
        state.flashcards.currentIdx++;
      }
      renderCurrentFlashcard();
    }
  });

  fcFilterRevision.addEventListener('change', (e) => {
    state.flashcards.filterRevisionOnly = e.target.checked;
    state.flashcards.currentIdx = 0;
    renderCurrentFlashcard();
  });

  btnGenerateFlashcards.addEventListener('click', runFlashcardsGeneration);
  btnEmptyFlashcards.addEventListener('click', runFlashcardsGeneration);

  // ================= 7. EVALUATION TOOL =================
  async function runEvaluationGeneration() {
    if (state.evaluation.isLoading) return;
    const docScope = evalDocScope.value;
    const diff = evalDifficulty.value;

    evaluationEmpty.style.display = 'none';
    evalTestWrapper.style.display = 'block';
    evalResultsWrapper.style.display = 'none';

    evalQuestionsList.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Generating structured evaluation test (MCQs + Conceptual Short Answers)...</span>
      </div>
    `;

    state.evaluation.isLoading = true;
    btnGenerateEval.disabled = true;

    try {
      const res = await fetch('/api/study/evaluation/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: docScope, difficulty: diff })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Failed to create test');

      state.evaluation.test = data;
      state.evaluation.userAnswers = {};
      renderEvaluationTest();
    } catch (err) {
      evalQuestionsList.innerHTML = `
        <div class="alert alert-error">
          <strong>Evaluation Error:</strong> ${escapeHtml(err.message)}
          <br><br>
          <button class="btn btn-outline btn-sm" id="btn-retry-eval">🔄 Retry</button>
        </div>
      `;
      document.getElementById('btn-retry-eval')?.addEventListener('click', runEvaluationGeneration);
    } finally {
      state.evaluation.isLoading = false;
      btnGenerateEval.disabled = false;
    }
  }

  function renderEvaluationTest() {
    const questions = state.evaluation.test.questions || [];
    evalQuestionsList.innerHTML = '';

    questions.forEach((q, qIdx) => {
      const card = document.createElement('div');
      card.className = 'eval-question-card';

      if (q.type === 'mcq') {
        const optionsHtml = q.options.map((opt, oIdx) => `
          <label class="quiz-option" style="cursor:pointer; display:flex;">
            <input type="radio" name="eval_q_${q.id}" value="${oIdx}" style="margin-right:8px;">
            <span><strong>${['A', 'B', 'C', 'D'][oIdx]}.</strong> ${escapeHtml(opt)}</span>
          </label>
        `).join('');

        card.innerHTML = `
          <div class="eval-q-header">
            <span><strong>Question ${qIdx + 1} (MCQ)</strong></span>
            <span class="eval-q-meta">${q.maxMarks || 2} Marks • ${escapeHtml(q.topic || 'General')}</span>
          </div>
          <p style="font-size:0.9rem; font-weight:600; margin-bottom:12px;">${escapeHtml(q.question)}</p>
          <div class="quiz-options-group">${optionsHtml}</div>
        `;
      } else {
        card.innerHTML = `
          <div class="eval-q-header">
            <span><strong>Question ${qIdx + 1} (Short Answer)</strong></span>
            <span class="eval-q-meta">${q.maxMarks || 5} Marks • ${escapeHtml(q.topic || 'Theory')}</span>
          </div>
          <p style="font-size:0.9rem; font-weight:600; margin-bottom:10px;">${escapeHtml(q.question)}</p>
          <textarea class="eval-short-answer-input" data-qid="${q.id}" placeholder="Type your answer based on your study notes here..."></textarea>
        `;
      }

      evalQuestionsList.appendChild(card);
    });
  }

  evalTestForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.evaluation.test) return;

    // Collect answers
    const userAnswers = {};
    state.evaluation.test.questions.forEach((q) => {
      if (q.type === 'mcq') {
        const checked = document.querySelector(`input[name="eval_q_${q.id}"]:checked`);
        if (checked) {
          userAnswers[q.id] = parseInt(checked.value, 10);
        }
      } else {
        const textarea = document.querySelector(`textarea[data-qid="${q.id}"]`);
        if (textarea) {
          userAnswers[q.id] = textarea.value.trim();
        }
      }
    });

    evalTestWrapper.style.display = 'none';
    evalResultsWrapper.style.display = 'flex';
    evalDetailedReview.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; color:var(--text-muted); padding:30px 0;">
        <div class="spinner"></div>
        <span>Evaluating answers with semantic vector analysis & generating feedback...</span>
      </div>
    `;

    try {
      const res = await fetch('/api/study/evaluation/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: state.evaluation.test.questions,
          userAnswers
        })
      });

      const gradeData = await res.json();
      if (!res.ok) throw new Error(gradeData.message || 'Grading failed');

      state.evaluation.gradeResult = gradeData;
      renderEvaluationResults(gradeData);
    } catch (err) {
      evalDetailedReview.innerHTML = `<div class="alert alert-error">Grading error: ${escapeHtml(err.message)}</div>`;
    }
  });

  function renderEvaluationResults(grade) {
    evalScoreNum.textContent = `${grade.totalScore} / ${grade.totalPossible}`;
    evalScorePct.textContent = `(${grade.percentage}%)`;

    evalStrengthsList.innerHTML = grade.strengths.length > 0
      ? grade.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join('')
      : '<li>Continue practicing to develop mastery.</li>';

    evalWeaknessesList.innerHTML = grade.weaknesses.length > 0
      ? grade.weaknesses.map((w) => `<li>${escapeHtml(w)}</li>`).join('')
      : '<li>None identified! Great performance across all topics.</li>';

    evalDetailedReview.innerHTML = '';
    grade.questionResults.forEach((r, idx) => {
      const card = document.createElement('div');
      const isFull = r.marksEarned === r.maxMarks;
      const isZero = r.marksEarned === 0;
      card.className = `eval-review-card ${isFull ? 'correct' : isZero ? 'incorrect' : 'partial'}`;

      let specificDetails = '';
      if (r.type === 'mcq') {
        specificDetails = `
          <p style="font-size:0.8rem; margin:6px 0;">Your answer: <strong>${escapeHtml(r.userAnswer)}</strong></p>
          <p style="font-size:0.8rem; margin:6px 0;">Correct answer: <strong style="color:#059669;">${escapeHtml(r.correctAnswer)}</strong></p>
          <div class="eval-feedback-box"><strong>Explanation:</strong> ${escapeHtml(r.explanation)}</div>
        `;
      } else {
        const criteriaHtml = Array.isArray(r.criterionScores) && r.criterionScores.length > 0
          ? `
            <div style="margin: 8px 0; padding: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
              <strong style="font-size:0.75rem; color:#475569; text-transform:uppercase; letter-spacing:0.04em;">Weighted Rubric Criteria:</strong>
              <ul style="margin: 4px 0 0 16px; padding: 0; font-size: 0.8rem; color: #334155;">
                ${r.criterionScores.map((c) => `
                  <li><strong>${escapeHtml(c.criterion)}:</strong> ${c.marksEarned} / ${c.maxMarks} Marks <span style="font-size:0.7rem; color:${c.status === 'MET' ? '#059669' : c.status === 'PARTIAL' ? '#d97706' : '#dc2626'}; font-weight:600;">[${c.status || 'SCORED'}]</span></li>
                `).join('')}
              </ul>
            </div>
          `
          : '';

        const feedbackObj = r.feedback && typeof r.feedback === 'object' ? r.feedback : null;
        const feedbackHtml = feedbackObj
          ? `
            <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px; font-size:0.8rem;">
              <div style="color:#059669;">✅ <strong>What is correct:</strong> ${escapeHtml(feedbackObj.correct)}</div>
              <div style="color:#dc2626;">❌ <strong>What is missing:</strong> ${escapeHtml(feedbackObj.missing)}</div>
              <div style="color:#2563eb;">💡 <strong>How to improve:</strong> ${escapeHtml(feedbackObj.improvement)}</div>
            </div>
          `
          : `<p style="font-size:0.8rem; margin:6px 0;"><strong>Feedback:</strong> ${escapeHtml(r.feedbackSummary || r.feedback || '')}</p>`;

        specificDetails = `
          <p style="font-size:0.8rem; margin:6px 0;">Your response: <em>"${escapeHtml(r.userAnswer)}"</em></p>
          <div class="eval-feedback-box">
            <strong>Model Answer:</strong> ${escapeHtml(r.modelAnswer)}
            ${criteriaHtml}
            ${feedbackHtml}
          </div>
        `;
      }

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong>Q${idx + 1}: ${escapeHtml(r.question)}</strong>
          <span style="font-weight:700; color:${isFull ? '#059669' : isZero ? '#dc2626' : '#d97706'}">
            ${r.marksEarned} / ${r.maxMarks} Marks
          </span>
        </div>
        ${specificDetails}
      `;

      evalDetailedReview.appendChild(card);
    });
  }

  btnEvalRetake.addEventListener('click', runEvaluationGeneration);
  btnGenerateEval.addEventListener('click', runEvaluationGeneration);
  btnEmptyEval.addEventListener('click', runEvaluationGeneration);

  // ================= Operational Audit Modal =================
  async function loadAuditModal() {
    auditModal.style.display = 'flex';
    auditModalBody.innerHTML = '<p class="text-muted">Loading audit records...</p>';

    try {
      const res = await fetch('/api/audit');
      if (!res.ok) throw new Error('Failed to fetch audit data');
      const data = await res.json();
      const logs = data.logs || [];

      if (logs.length === 0) {
        auditModalBody.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">No queries recorded in this session yet.</p>';
        return;
      }

      const rows = logs.map((log) => {
        const time = new Date(log.timestamp).toLocaleTimeString();
        const statusBadge = log.status === 'SUCCESS'
          ? '<span style="color:#059669; font-weight:600;">SUCCESS</span>'
          : log.status === 'FALLBACK'
            ? `<span style="color:#d97706; font-weight:600;">FALLBACK (${escapeHtml(log.fallbackReason)})</span>`
            : `<span style="color:#dc2626; font-weight:600;">ERROR</span>`;

        return `
          <tr>
            <td>${time}</td>
            <td style="max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(log.question)}">${escapeHtml(log.question)}</td>
            <td>${statusBadge}</td>
            <td>${log.retrievedCount} chunks</td>
            <td>${log.durationMs}ms</td>
          </tr>
        `;
      }).join('');

      auditModalBody.innerHTML = `
        <table class="audit-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Question</th>
              <th>Outcome</th>
              <th>Evidence</th>
              <th>Latency</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    } catch (err) {
      auditModalBody.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  btnViewAudit.addEventListener('click', loadAuditModal);
  btnCloseAudit.addEventListener('click', () => { auditModal.style.display = 'none'; });
  btnModalDone.addEventListener('click', () => { auditModal.style.display = 'none'; });
  btnClearAudit.addEventListener('click', async () => {
    try {
      await fetch('/api/audit', { method: 'DELETE' });
      await loadAuditModal();
    } catch (err) {
      alert(`Could not clear audit: ${err.message}`);
    }
  });

  // Initial load
  fetchStatus();
  renderSavedChatMessages();
});
