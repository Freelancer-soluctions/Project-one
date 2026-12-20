import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';

const storage = multer.memoryStorage();
const upload = multer({ storage });

const conditionalSingle = (fieldName: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const contentType = String(req.headers?.['content-type'] || '');
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return next();
    }
    return upload.single(fieldName)(req, res, next);
  };
};

export default {
  single: conditionalSingle,
  ...upload,
};
