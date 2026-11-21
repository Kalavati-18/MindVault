import path from 'path';
import { PDFParse } from 'pdf-parse';
import { config } from './config.js';

/**
 * Validates an uploaded file object (from multer).
 *
 * @param {Express.Multer.File} file
 * @throws {Error} if validation fails
 */
export function validateFile(file) {
  if (!file) {
    throw new Error('No file provided.');
  }

  if (!file.buffer || file.buffer.length === 0) {
    throw new Error(`File "${file.originalname || 'unknown'}" is empty (0 bytes). Please upload a valid document.`);
  }

  if (file.size > config.maxUploadSizeBytes) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const maxMb = (config.maxUploadSizeBytes / (1024 * 1024)).toFixed(0);
    throw new Error(`File size (${sizeMb} MB) exceeds maximum limit of ${maxMb} MB.`);
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!config.allowedExtensions.includes(ext)) {
    throw new Error(`Unsupported file type "${ext}". Only PDF (.pdf) and TXT (.txt) files are accepted.`);
  }

  return true;
}

/**
 * Extracts text and page metadata from a TXT or PDF file buffer.
 *
 * @param {Express.Multer.File} file
 * @returns {Promise<Array<{ pageNumber: number|null, text: string }>>}
 */
export async function extractText(file) {
  validateFile(file);

  const ext = path.extname(file.originalname || '').toLowerCase();

  if (ext === '.txt') {
    const rawText = file.buffer.toString('utf-8');
    const cleanText = rawText.replace(/\r\n/g, '\n').trim();
    if (!cleanText) {
      throw new Error(`TXT file "${file.originalname}" has no readable content.`);
    }
    return [{ pageNumber: null, text: cleanText }];
  }

  if (ext === '.pdf') {
    try {
      const parser = new PDFParse({ data: file.buffer });
      const textResult = await parser.getText();
      await parser.destroy().catch(() => {});

      const pages = [];

      if (textResult && Array.isArray(textResult.pages) && textResult.pages.length > 0) {
        for (const p of textResult.pages) {
          const pageText = (p.text || '').replace(/\r\n/g, '\n').trim();
          if (pageText.length > 0) {
            pages.push({
              pageNumber: p.num || pages.length + 1,
              text: pageText
            });
          }
        }
      } else if (textResult && textResult.text && textResult.text.trim()) {
        pages.push({
          pageNumber: 1,
          text: textResult.text.replace(/\r\n/g, '\n').trim()
        });
      }

      if (pages.length === 0) {
        throw new Error(`PDF file "${file.originalname}" contains no extractable digital text. It may be a scanned document, image-only PDF, or password-protected. Please upload a PDF with selectable digital text or convert the content to a TXT file.`);
      }

      return pages;
    } catch (err) {
      if (err.message && err.message.includes('contains no extractable text')) {
        throw err;
      }
      throw new Error(`Failed to parse PDF "${file.originalname}": ${err.message || 'Corrupted or password-protected PDF.'}`);
    }
  }

  throw new Error(`Unsupported file format: ${ext}`);
}

/**
 * Splits text into overlapping chunks while trying to respect sentence or paragraph boundaries.
 *
 * @param {string} text
 * @param {number} targetChunkSize
 * @param {number} overlapSize
 * @returns {string[]}
 */
export function splitTextIntoChunks(text, targetChunkSize = config.chunkSize, overlapSize = config.chunkOverlap) {
  if (!text || typeof text !== 'string') return [];
  const clean = text.trim();
  if (clean.length === 0) return [];
  if (clean.length <= targetChunkSize) {
    return [clean];
  }

  const chunks = [];
  let startIndex = 0;

  while (startIndex < clean.length) {
    let endIndex = startIndex + targetChunkSize;

    if (endIndex >= clean.length) {
      const remaining = clean.slice(startIndex).trim();
      if (remaining) {
        chunks.push(remaining);
      }
      break;
    }

    // Try finding natural boundary (paragraph break, sentence end, punctuation, or space)
    const window = clean.slice(endIndex - 80, endIndex + 80);
    const searchSlice = clean.slice(startIndex, endIndex);

    let splitAt = -1;
    // 1. Double newline
    const doubleNewline = searchSlice.lastIndexOf('\n\n');
    if (doubleNewline > targetChunkSize * 0.5) {
      splitAt = startIndex + doubleNewline + 2;
    } else {
      // 2. Sentence end: period, question mark, exclamation followed by space or newline
      const match = searchSlice.match(/[.!?](\s+|$)[^.!?]*$/);
      if (match && match.index > targetChunkSize * 0.4) {
        splitAt = startIndex + match.index + 1;
      } else {
        // 3. Single newline
        const singleNewline = searchSlice.lastIndexOf('\n');
        if (singleNewline > targetChunkSize * 0.5) {
          splitAt = startIndex + singleNewline + 1;
        } else {
          // 4. Space
          const spaceIndex = searchSlice.lastIndexOf(' ');
          if (spaceIndex > targetChunkSize * 0.5) {
            splitAt = startIndex + spaceIndex + 1;
          } else {
            // Hard split
            splitAt = endIndex;
          }
        }
      }
    }

    const chunk = clean.slice(startIndex, splitAt).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    // Next chunk starts with overlap
    const step = Math.max(1, (splitAt - startIndex) - overlapSize);
    startIndex += step;

    // Safety check to avoid infinite loop
    if (startIndex >= splitAt && splitAt >= clean.length) {
      break;
    }
  }

  return chunks;
}

/**
 * Creates chunk records with rich metadata from extracted pages.
 *
 * @param {string} docId
 * @param {string} filename
 * @param {Array<{ pageNumber: number|null, text: string }>} pages
 * @param {object} options
 * @returns {Array<{ id: string, docId: string, filename: string, page: number|null, chunkIndex: number, text: string, charCount: number }>}
 */
export function createDocumentChunks(docId, filename, pages, options = {}) {
  const chunkSize = options.chunkSize || config.chunkSize;
  const chunkOverlap = options.chunkOverlap || config.chunkOverlap;

  const resultChunks = [];
  let globalChunkIndex = 0;

  for (const page of pages) {
    const rawChunks = splitTextIntoChunks(page.text, chunkSize, chunkOverlap);
    for (const chunkText of rawChunks) {
      resultChunks.push({
        id: `${docId}_c${globalChunkIndex + 1}`,
        docId,
        filename,
        page: page.pageNumber,
        chunkIndex: globalChunkIndex + 1,
        text: chunkText,
        charCount: chunkText.length
      });
      globalChunkIndex++;
    }
  }

  return resultChunks;
}
