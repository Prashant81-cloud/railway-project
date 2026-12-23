import crypto from "crypto";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { env } from "../config/env";

export interface StoredFileInfo {
  storageKey: string;
  storedFilename: string;
  size: number;
}

export interface AudioStorageProvider {
  ensureReady(): Promise<void>;
  getTempDir(): string;
  saveOriginalFromTemp(tempPath: string, extension: string): Promise<StoredFileInfo>;
  savePreparedBuffer(buffer: Buffer, baseId: string): Promise<StoredFileInfo>;
  resolveSafePath(storageKey: string): string;
  getFileStat(storageKey: string): Promise<fs.Stats | null>;
  createReadStream(
    storageKey: string,
    options?: { start?: number; end?: number }
  ): fs.ReadStream;
  deleteFile(storageKey: string): Promise<boolean>;
  removeTempFile(tempPath: string | undefined): Promise<void>;
}

const RECORDINGS_SUBDIR = "recordings";
const PREPARED_SUBDIR = "prepared";
const TEMP_SUBDIR = "tmp";

export class LocalAudioStorageProvider implements AudioStorageProvider {
  private readonly baseDir: string;
  private readonly recordingsDir: string;
  private readonly preparedDir: string;
  private readonly tempDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
    this.recordingsDir = path.join(this.baseDir, RECORDINGS_SUBDIR);
    this.preparedDir = path.join(this.baseDir, PREPARED_SUBDIR);
    this.tempDir = path.join(this.baseDir, TEMP_SUBDIR);
  }

  async ensureReady(): Promise<void> {
    await Promise.all([
      fsp.mkdir(this.recordingsDir, { recursive: true }),
      fsp.mkdir(this.preparedDir, { recursive: true }),
      fsp.mkdir(this.tempDir, { recursive: true }),
    ]);
  }

  getTempDir(): string {
    fs.mkdirSync(this.tempDir, { recursive: true });
    return this.tempDir;
  }

  resolveSafePath(storageKey: string): string {
    if (!storageKey || path.isAbsolute(storageKey) || storageKey.includes("\0")) {
      throw new Error("Invalid storage key");
    }

    const normalized = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, "");
    const resolved = path.resolve(this.baseDir, normalized);
    const relative = path.relative(this.baseDir, resolved);

    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Storage key escapes storage root");
    }

    return resolved;
  }

  async saveOriginalFromTemp(
    tempPath: string,
    extension: string
  ): Promise<StoredFileInfo> {
    await this.ensureReady();
    const safeExt = extension.startsWith(".") ? extension.toLowerCase() : `.${extension.toLowerCase()}`;
    const storedFilename = `${crypto.randomUUID()}${safeExt}`;
    const storageKey = `${RECORDINGS_SUBDIR}/${storedFilename}`;
    const targetPath = this.resolveSafePath(storageKey);

    try {
      await fsp.rename(tempPath, targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EXDEV") {
        await fsp.copyFile(tempPath, targetPath);
        await fsp.unlink(tempPath);
      } else {
        throw error;
      }
    }

    const stat = await fsp.stat(targetPath);
    return {
      storageKey,
      storedFilename,
      size: stat.size,
    };
  }

  async savePreparedBuffer(
    buffer: Buffer,
    baseId: string
  ): Promise<StoredFileInfo> {
    await this.ensureReady();
    const safeBase = baseId.replace(/[^a-zA-Z0-9_-]/g, "");
    const storedFilename = `${safeBase}_${crypto.randomUUID().slice(0, 8)}_prepared.wav`;
    const storageKey = `${PREPARED_SUBDIR}/${storedFilename}`;
    const targetPath = this.resolveSafePath(storageKey);

    await fsp.writeFile(targetPath, buffer);
    return {
      storageKey,
      storedFilename,
      size: buffer.length,
    };
  }

  async getFileStat(storageKey: string): Promise<fs.Stats | null> {
    try {
      const targetPath = this.resolveSafePath(storageKey);
      return await fsp.stat(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  createReadStream(
    storageKey: string,
    options?: { start?: number; end?: number }
  ): fs.ReadStream {
    const targetPath = this.resolveSafePath(storageKey);
    return fs.createReadStream(targetPath, options);
  }

  async deleteFile(storageKey: string): Promise<boolean> {
    try {
      const targetPath = this.resolveSafePath(storageKey);
      await fsp.unlink(targetPath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  }

  async removeTempFile(tempPath: string | undefined): Promise<void> {
    if (!tempPath) return;
    try {
      await fsp.unlink(tempPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn("[storage] Failed to clean temp file:", (error as Error).message);
      }
    }
  }
}

export const storageService: AudioStorageProvider = new LocalAudioStorageProvider(
  env.storageBaseDir
);
