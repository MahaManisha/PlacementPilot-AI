import { createRequire } from 'module';
import { AppError } from '../middleware/errorHandler.js';

const require = createRequire(import.meta.url);
// Import internal implementation directly to avoid pdf-parse's index.js test-file quirk in ESM
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

/**
 * Extracts clean text from a text-based PDF buffer.
 */
export async function extractTextFromPdfBuffer(buffer) {
  if (!buffer || buffer.length === 0) {
    throw new AppError('Uploaded PDF file is empty.', 400);
  }

  try {
    // Pass a standalone Uint8Array copy (Buffer.from uses an 8KB slab pool on Node 22)
    const isolatedUint8 = Uint8Array.from(buffer);
    const data = await pdfParse(isolatedUint8);
    const cleaned = (data?.text || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!cleaned) {
      throw new AppError(
        'No readable text found in the PDF. Please ensure it is a text-based PDF (not a scanned image) or paste the requirements manually.',
        400
      );
    }

    return {
      text: cleaned,
      pageCount: data.numpages || 1,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Failed to parse PDF document: ${err.message}`, 400);
  }
}
