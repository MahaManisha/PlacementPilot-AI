import multer from 'multer';
import { AppError } from '../middleware/errorHandler.js';

const storage = multer.memoryStorage();

export const pdfUpload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname?.toLowerCase().endsWith('.pdf');
    if (isPdfMime || isPdfExt) {
      cb(null, true);
    } else {
      cb(new AppError('Only PDF (.pdf) files are allowed.', 400));
    }
  },
});
