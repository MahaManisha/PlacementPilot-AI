import { AppError } from '../middleware/errorHandler.js';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export function isValidObjectId(value) {
  return OBJECT_ID_REGEX.test(String(value || '').trim());
}

export function parseObjectId(value, label = 'ID') {
  const id = String(value || '').trim();
  if (!OBJECT_ID_REGEX.test(id)) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return id;
}
