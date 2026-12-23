import fs from "fs/promises";
import path from "path";

export const ALLOWED_AUDIO_EXTENSIONS = [
  ".wav",
  ".mp3",
  ".m4a",
  ".flac",
  ".ogg",
] as const;

export type AllowedAudioExtension = (typeof ALLOWED_AUDIO_EXTENSIONS)[number];

const CANONICAL_MIME_BY_EXT: Record<AllowedAudioExtension, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
};

export interface AudioValidationResult {
  valid: boolean;
  extension?: AllowedAudioExtension;
  canonicalMimeType?: string;
  error?: string;
}

export function getCanonicalMimeType(ext: AllowedAudioExtension): string {
  return CANONICAL_MIME_BY_EXT[ext];
}

function matchesSignature(header: Buffer, ext: AllowedAudioExtension): boolean {
  if (header.length < 4) {
    return false;
  }

  switch (ext) {
    case ".wav":
      return (
        header.length >= 12 &&
        header.toString("ascii", 0, 4) === "RIFF" &&
        header.toString("ascii", 8, 12) === "WAVE"
      );
    case ".mp3": {
      const hasId3 = header.toString("ascii", 0, 3) === "ID3";
      const hasFrameSync = header[0] === 0xff && (header[1] & 0xe0) === 0xe0;
      return hasId3 || hasFrameSync;
    }
    case ".flac":
      return header.toString("ascii", 0, 4) === "fLaC";
    case ".ogg":
      return header.toString("ascii", 0, 4) === "OggS";
    case ".m4a":
      return header.length >= 8 && header.toString("ascii", 4, 8) === "ftyp";
    default:
      return false;
  }
}

export async function validateAudioFile(
  filePath: string,
  originalFilename: string
): Promise<AudioValidationResult> {
  const rawExt = path.extname(originalFilename).toLowerCase();

  if (!ALLOWED_AUDIO_EXTENSIONS.includes(rawExt as AllowedAudioExtension)) {
    return {
      valid: false,
      error: `Unsupported audio format '${rawExt || "unknown"}'. Supported formats: ${ALLOWED_AUDIO_EXTENSIONS.join(", ")}.`,
    };
  }

  const extension = rawExt as AllowedAudioExtension;
  let handle: fs.FileHandle | undefined;

  try {
    handle = await fs.open(filePath, "r");
    const stat = await handle.stat();
    if (stat.size === 0) {
      return { valid: false, error: "Uploaded audio file is empty." };
    }

    const header = Buffer.alloc(16);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const slice = header.subarray(0, bytesRead);

    if (!matchesSignature(slice, extension)) {
      return {
        valid: false,
        error: `File content does not match the declared '${extension}' audio format.`,
      };
    }

    return {
      valid: true,
      extension,
      canonicalMimeType: CANONICAL_MIME_BY_EXT[extension],
    };
  } catch {
    return {
      valid: false,
      error: "Unable to read uploaded audio file for validation.",
    };
  } finally {
    await handle?.close();
  }
}
