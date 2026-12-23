import crypto from "crypto";
import path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { storageService } from "../services/storageService";
import {
  ALLOWED_AUDIO_EXTENSIONS,
  type AllowedAudioExtension,
} from "../utils/audioValidation";

const diskStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, storageService.getTempDir());
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploader = multer({
  storage: diskStorage,
  limits: {
    fileSize: env.maxAudioFileSizeBytes,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_AUDIO_EXTENSIONS.includes(ext as AllowedAudioExtension)) {
      cb(
        new Error(
          `Unsupported audio format '${ext || "unknown"}'. Allowed formats: ${ALLOWED_AUDIO_EXTENSIONS.join(", ")}.`
        )
      );
      return;
    }
    cb(null, true);
  },
}).single("audio");

export function uploadAudioMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  uploader(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({
          success: false,
          message: `Audio file exceeds the maximum allowed size of ${env.maxAudioFileSizeMb} MB.`,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: err.message,
      });
      return;
    }

    res.status(400).json({
      success: false,
      message: err instanceof Error ? err.message : "Invalid file upload.",
    });
  });
}
