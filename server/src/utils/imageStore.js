import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Storage abstraction: only this file knows where bytes live. To move to S3/GCS
// later, replace these three functions; controllers and visibility rules stay unchanged.
const ROOT = path.resolve(
  process.env.BORROWLOOP_UPLOAD_DIR ||
    path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../../uploads'),
  'items',
);

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function resolvePath(itemId, image) {
  // itemId is a validated ObjectId and image.id a server-generated uuid, both
  // re-checked here so a bad DB row still cannot escape the storage root.
  const dir = path.resolve(ROOT, String(itemId));
  const abs = path.resolve(dir, `${image.id}.${image.ext}`);
  if (!abs.startsWith(dir + path.sep)) throw new Error('Invalid image path');
  return abs;
}

export function imagePath(itemId, image) {
  return resolvePath(itemId, image);
}

export function imageMime(ext) {
  return MIME[ext] || 'application/octet-stream';
}

export async function saveImage(itemId, image, buffer) {
  const abs = resolvePath(itemId, image);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buffer);
  return abs;
}

export async function removeImage(itemId, image) {
  await fs.rm(resolvePath(itemId, image), { force: true });
}

export async function imageExists(itemId, image) {
  try {
    await fs.access(resolvePath(itemId, image));
    return true;
  } catch {
    return false;
  }
}
