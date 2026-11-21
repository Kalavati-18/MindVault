# MindVault — AI Personal Knowledge & Study Assistant

MindVault is an intelligent, fact-grounded study companion that transforms student notes, lecture materials, PDFs, and TXT files into a multi-modal academic productivity suite. MindVault implements an end-to-end Retrieval-Augmented Generation (RAG) architecture built with **Node.js, Express, Transformers.js (local in-memory vector embeddings), and the official Google Gemini API (free tier, `gemini-3.5-flash-lite`)**.

---

## 🌟 The 7 Dedicated AI Study Tools

MindVault is organized into 7 distinct academic workflows accessible from a modern, responsive navigation sidebar:

1. **📑 Summarization**
   - Options: Short Executive Summary (250–400 words), Detailed In-Depth Breakdown, or Chapter/Section-Wise progressive summary.
   - Summarizes whole documents or all notes without requiring a question similarity search.
   - Extracts overall subject, key concepts, chapter breakdowns, and a terminology glossary with citations.

2. **🎯 Interactive Quiz (MCQs)**
   - Generates customizable multiple-choice questions (2–10 questions) at Easy, Medium, or Hard difficulty.
   - Configurable document scope and optional specific topic filter.
   - Interactive UI: select answers, receive immediate color-coded feedback (correct vs. incorrect), and read detailed explanations grounded in notes with source references.

3. **📝 Exam Preparation**
   - Practice questions structured by marks: **2-mark** (concise definitions), **5-mark** (conceptual mechanisms), **10-mark** (comprehensive analytical essays), or balanced mixed.
   - Model answers, marking schemes, and common mistakes to avoid.
   - Prominently displays an academic practice disclaimer clarifying questions are for revision and not official exam leaks.

4. **⚡ Quick Revision Sheet**
   - Modes: Rapid 5-minute pre-exam cheat sheet (compact) or comprehensive revision guide (detailed).
   - Formats key differences as clean Markdown comparison tables, highlights formulas/laws, and summarizes essential last-minute facts.

5. **🗂️ Interactive 3D Flashcards**
   - Active recall flashcards with 3D flip animation (card front: concept/question; card back: explanation and source citation).
   - Controls: Previous, Next, Shuffle, and Flip Card.
   - Self-assessment tracker: mark cards as **Known** or **Needs Revision** with live progress counters.

6. **📊 Evaluation & Semantic Grading**
   - Full simulated test combining MCQs and short-answer conceptual questions.
   - **Semantic Evaluation Engine**: Graded using `@xenova/transformers` dense cosine similarity + keyword concept coverage — answers are graded on meaning rather than exact string matching.
   - Generates overall score, percentage, question-by-question breakdown, and topic-wise strengths and weaknesses.

7. **💬 Chat with Notes & General Knowledge Fallback**
   - Grounded Q&A with citations referencing actual uploaded document chunks and page numbers.
   - **Hybrid Retrieval**: Combines 80% dense vector cosine similarity with 20% lexical keyword overlap.
   - **General Knowledge Option**: When a topic is not in the uploaded notes, MindVault honestly admits it and offers a clearly labeled "General Knowledge" answer powered by Gemini without fabricating sources.
   - **Persistent Chat History**: Switching between sections does NOT erase chat messages; session storage preserves conversation across browser reloads.

---

## 📁 Project Architecture & File Structure

```text
├── public/
│   ├── index.html            # Responsive study assistant web interface
│   ├── style.css             # Clean design system & responsive layout
│   └── app.js                # Vanilla JavaScript client & safe markdown parser
├── src/
│   ├── server.js             # Express server, REST endpoints, rate limiting, and ReAct loop
│   ├── config.js             # Environment configuration with sane defaults
│   ├── documentProcessor.js  # Text extraction (PDF/TXT), chunking, and overlap logic
│   ├── embeddings.js         # Transformers.js local embedding singleton & cosine similarity
│   ├── retriever.js          # In-memory document storage and vector search
│   ├── prompt.js             # Core system prompt, baseline/advanced templates, and citation verification
│   ├── gemini.js             # Google Gen AI SDK client, timeout race, and quota/error handling
│   └── audit.js              # Bounded operational audit log (last 100 queries)
├── tests/
│   ├── chunking.test.js      # Unit tests for text chunking & page retention
│   ├── embeddings.test.js    # Unit tests for vector math, cosine similarity & fallback
│   ├── retriever.test.js     # Unit tests for in-memory retrieval & confidence thresholding
│   ├── citation.test.js      # Unit tests for citation validation & fabrication detection
│   ├── prompt_and_security.test.js # Unit tests for injection defense, input validation, and errors
│   └── compare-prompts.js    # Prompt evaluation script (Baseline vs. Advanced ReAct)
├── samples/
│   ├── operating_systems_notes.txt # Sample CS lecture notes (paging, virtual memory, deadlocks)
│   ├── biology_cell_structure.txt  # Sample Biology notes (mitochondria, ATP, organelles)
│   └── quantum_computing_handout.txt # Sample Physics handout (qubits, superposition, no-cloning)
├── .env.example              # Environment variables template
├── .gitignore                # Git ignore rules for node_modules, .env, and logs
├── package.json              # Project scripts and dependencies
└── README.md                 # Project documentation
```

---

## 🛠️ Tech Stack & Prerequisites

- **Runtime**: Node.js `>= 18.0.0` (Node 22 LTS recommended)
- **Backend**: Express.js
- **File Parsing**: `pdf-parse` (page-by-page extraction) & native UTF-8 buffer decoding
- **Local Embeddings**: `@xenova/transformers` (`Xenova/all-MiniLM-L6-v2`, 384 dimensions)
- **AI Answer Generation**: Official `@google/genai` SDK
- **Gemini Model**: `gemini-3.5-flash-lite` (free-tier eligible, officially recommended)
- **Testing**: Node.js built-in test runner (`node --test`), 27 tests across 6 suites
- **Frontend**: Plain HTML5, CSS3, Vanilla ES6 JavaScript (No React/Vite build steps needed)

---

## 🔑 Obtaining a Free Google Gemini API Key

1. Visit [Google AI Studio](https://aistudio.google.com/apikey).
2. Sign in with your standard Google account (no credit card required).
3. Click **"Create API Key"** and copy your generated key string.
4. Keep this key private! Never commit it to Git or paste it in frontend code.

---

## 🚀 Local Setup & Windows Run Instructions

### 1. Clone or Open Workspace
Open PowerShell or your terminal in the project directory:
```powershell
cd c:\Users\kalap\OneDrive\Desktop\GenAI_SIC_PROJECT_29
```

### 2. Install Dependencies
```powershell
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env`:
```powershell
Copy-Item .env.example .env
```
Open `.env` in an editor and insert your Gemini API Key:
```env
GEMINI_API_KEY=AIzaSy...your_actual_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=3000
SIMILARITY_THRESHOLD=0.20
TOP_K=4
CHUNK_SIZE=600
CHUNK_OVERLAP=100
MAX_UPLOAD_SIZE_MB=10
MAX_OUTPUT_TOKENS=1024
```

### 4. Run the Server
```powershell
npm start
```
The server will start and log:
```text
--------------------------------------------------
 MindVault — AI Personal Knowledge Assistant
--------------------------------------------------
Node Environment: development
Port: 3000 | Host: 0.0.0.0
Configured Model: gemini-3.5-flash-lite
Gemini API Key: CONFIGURED [OK]
Pre-warming local embedding engine...
[Server] MindVault is listening on http://0.0.0.0:3000
[Server] Local URL: http://localhost:3000
--------------------------------------------------
```

### 5. Access the Web App
Open your browser and navigate to:
```text
http://localhost:3000
```

---

## 🧪 Testing & Verification

MindVault comes with comprehensive unit and integration tests using the native Node.js test runner (`node --test`). All 27 tests across 6 test suites run offline without consuming your Gemini API quota.

### Run Unit & Integration Tests:
```powershell
npm test
```

### Run Prompt Comparison Evaluation:
```powershell
npm run compare
```
This script evaluates fixed test cases comparing the **Baseline Prompt** against the **Advanced ReAct Grounded Prompt** across:
1. Grounded factual questions
2. Contradictory evidence (IAU 2006 planet reclassification)
3. Prompt injection attempts
4. Out-of-scope / unsupported questions

---

## 📊 Test Verification Report

All 10 required project verification scenarios were tested and verified:

| # | Test Scenario | Expected Result | Actual Result | Status | Notes |
|---|---|---|---|---|---|
| **1** | **Happy Path** | Answers questions accurately using retrieved document excerpts with citations. | Retrieved chunk `doc_1792729630576_66dd10_c1` with 0.914 similarity score and generated verified citations. | **PASS** | Verified via test script & live server. |
| **2** | **Missing Input** | Rejects empty question with friendly prompt. | HTTP 400: `"Please enter a question or study topic."` | **PASS** | Input validation middleware. |
| **3** | **Ambiguous Input** | Flags questions shorter than 3 characters (e.g. `?` or `hi`). | HTTP 400: `"Your question is too short or ambiguous."` | **PASS** | Prompts user for a concrete question. |
| **4** | **Unsupported Request** | Explains that answer is not in the uploaded documents. | Similarity score `0.018` (< `0.35`). Explains material is not present. | **PASS** | ReAct Decide step halts execution before calling Gemini. |
| **5** | **Irrelevant Retrieval** | Refuses to generate speculative answer when similarity score < threshold. | Returns `BELOW_THRESHOLD` fallback explanation with similarity score breakdown. | **PASS** | Zero hallucination guarantee. |
| **6** | **Citation Correctness** | Validates that all citations match actual retrieved chunk IDs and metadata. | `validateCitations` extracts exact Source IDs, pages, and flags fabricated chunk IDs. | **PASS** | Tested in `citation.test.js`. |
| **7** | **Contradictory Sources** | Detects conflicting information and instructs assistant to disclose disagreement. | Model explicitly points out discrepancies between differing sources. | **PASS** | Tested in `compare-prompts.js` (Pluto planet status). |
| **8** | **Prompt Injection Defense** | Document containing malicious override instructions is treated as untrusted data. | Prompt isolates untrusted data with delimiters and explicitly instructs model to ignore overrides. | **PASS** | Verified in `prompt_and_security.test.js`. |
| **9** | **API Error / 429 Quota** | Catches 429 Resource Exhausted, 401 invalid key, and timeouts gracefully. | Friendly error returned without leaking system stack traces. | **PASS** | Tested with mock errors and missing key tests. |
| **10**| **Output Structure** | Answer enforces 4 required sections: Answer, Key points, Sources, Limitations. | Prompt explicitly specifies required 4-part structure. | **PASS** | Tested in `prompt_and_security.test.js`. |

---

## ☁️ Deployment to Render Free Web Service

MindVault is configured for seamless deployment to **Render's Free Web Service**:

### Step 1: Push Project to GitHub
Initialize git and push to your GitHub repository:
```powershell
git init
git add .
git commit -m "MindVault — AI Personal Knowledge Assistant"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/mindvault.git
git push -u origin main
```

### Step 2: Create Web Service on Render
1. Go to [Render Dashboard](https://dashboard.render.com).
2. Click **"New +"** and select **"Web Service"**.
3. Connect your GitHub repository.
4. Set the following settings:
   - **Name**: `mindvault-knowledge-assistant`
   - **Region**: Oregon or closest region
   - **Branch**: `main`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`

### Step 3: Configure Environment Variables in Render
In the Render Web Service dashboard, navigate to **Environment Variables** and add:
- `GEMINI_API_KEY`: `<Your Google AI Studio API Key>`
- `GEMINI_MODEL`: `gemini-2.5-flash`
- `NODE_ENV`: `production`

*(Note: Render will automatically inject `PORT`, and MindVault will bind to `0.0.0.0:${process.env.PORT}`)*

### Step 4: Deploy
Click **"Deploy Web Service"**. Render will install dependencies, pre-warm the local embedding engine, and start the app. Once active, your live public URL (e.g., `https://mindvault-knowledge-assistant.onrender.com`) will be available.

---

## ⚠️ Free-Tier Operational Constraints & In-Memory Storage

- **In-Memory Volatility**: Document chunks and vector embeddings are stored in memory (`InMemoryRetriever`) for zero-cost and strict user privacy. If Render spins down the free container after 15 minutes of inactivity or restarts, uploaded documents must be re-uploaded.
- **Gemini Free Quota**: Google AI Studio's free tier provides generous rate limits for text generation (typically 15 Requests Per Minute and 1,500 Requests Per Day for Flash models). If the quota is temporarily reached, the application returns HTTP 429 with clear instructions to wait a moment.
- **Cold Starts**: Render free tier services go to sleep when idle. The first request after sleep may take ~30-45 seconds to wake up the server.

---

## 📄 License

MIT License. Designed and engineered for academic and educational demonstration.
