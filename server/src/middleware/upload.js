import multer from 'multer';
import crypto from 'node:crypto';

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per image

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_IMAGES },
});

// Content-type sniffing: multer itself skips the parse when the request is not
// multipart, so JSON create/update requests behave exactly as before.
function detectType(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(png)) return 'png';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

// Runs before body validation: multer fills req.body (strings) and req.files.
// Magic-byte check happens here because file buffers only exist after the upload.
export default function uploadItemImages(req, res, next) {
  upload.array('images', MAX_IMAGES)(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') return next(badRequest('Each image must be 2 MB or smaller'));
      if (err.code === 'LIMIT_FILE_COUNT') return next(badRequest(`A listing can have at most ${MAX_IMAGES} images`));
      return next(badRequest('Image upload failed'));
    }
    if (err) return next(err);

    for (const file of req.files || []) {
      const ext = detectType(file.buffer);
      if (!ext) return next(badRequest('Image must be a valid jpg, png or webp file'));
      file.imageExt = ext;
      file.imageId = crypto.randomUUID(); // client filename never touches disk
    }
    return next();
  });
}
