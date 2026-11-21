import { config } from './config.js';

let auditLogCounter = 0;
const auditLogs = [];

/**
 * Records an operational audit event for a query.
 *
 * @param {object} params
 * @param {string} params.question
 * @param {string} params.promptVersion
 * @param {string[]} [params.retrievedSourceIds]
 * @param {number[]} [params.retrievalScores]
 * @param {string|null} [params.fallbackReason]
 * @param {string} [params.answer]
 * @param {number} [params.durationMs]
 * @param {'SUCCESS'|'FALLBACK'|'ERROR'} params.status
 * @returns {object} The recorded audit entry
 */
export function recordAuditEvent({
  question,
  promptVersion = 'advanced',
  retrievedSourceIds = [],
  retrievalScores = [],
  fallbackReason = null,
  answer = '',
  durationMs = 0,
  status = 'SUCCESS'
}) {
  auditLogCounter++;

  const entry = {
    id: `audit_${Date.now()}_${auditLogCounter}`,
    timestamp: new Date().toISOString(),
    question: (question || '').slice(0, 250),
    promptVersion,
    retrievedCount: retrievedSourceIds.length,
    retrievedSourceIds,
    retrievalScores,
    fallbackReason,
    answerSummary: (answer || '').slice(0, 200) + ((answer || '').length > 200 ? '...' : ''),
    durationMs,
    status
  };

  auditLogs.unshift(entry); // newest first

  // Keep bounded
  if (auditLogs.length > config.maxAuditLogSize) {
    auditLogs.length = config.maxAuditLogSize;
  }

  // Also print a concise, auditable operational log to stdout
  console.log(
    `[Audit] [${entry.timestamp}] Q: "${entry.question.slice(0, 40)}" | Status: ${status} | Chunks: ${entry.retrievedCount} | Fallback: ${fallbackReason || 'None'} | ${durationMs}ms`
  );

  return entry;
}

/**
 * Returns recent bounded audit records.
 *
 * @param {number} limit
 * @returns {object[]}
 */
export function getAuditLogs(limit = 50) {
  return auditLogs.slice(0, limit);
}

/**
 * Clears the audit logs.
 */
export function clearAuditLogs() {
  auditLogs.length = 0;
}
