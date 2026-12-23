import type { IAlignedTranscriptSegment, IDiarizationSegment } from "../models/Diarization";
import type { ITranscriptSegment } from "../models/Transcription";

/**
 * Aligns Phase 3 transcript segments with Phase 4 diarization turns
 * using exact timestamp overlap. Never guesses when multiple speakers
 * overlap ambiguously — marks UNCERTAIN instead.
 */
export function alignTranscriptWithDiarization(
  transcriptSegments: ITranscriptSegment[],
  diarizationSegments: IDiarizationSegment[]
): IAlignedTranscriptSegment[] {
  return transcriptSegments.map((tSeg) => {
    const duration = Math.max(0, tSeg.end - tSeg.start);
    if (duration === 0 || diarizationSegments.length === 0) {
      return {
        start: tSeg.start,
        end: tSeg.end,
        text: tSeg.text,
        speakerId: null,
        assignmentStatus: "UNASSIGNED",
        overlapRatio: 0,
        candidateSpeakers: [],
      };
    }

    const overlapBySpeaker = new Map<string, number>();

    for (const dSeg of diarizationSegments) {
      const overlapStart = Math.max(tSeg.start, dSeg.start);
      const overlapEnd = Math.min(tSeg.end, dSeg.end);
      const overlap = overlapEnd - overlapStart;
      if (overlap > 0) {
        overlapBySpeaker.set(
          dSeg.speakerId,
          (overlapBySpeaker.get(dSeg.speakerId) ?? 0) + overlap
        );
      }
    }

    if (overlapBySpeaker.size === 0) {
      return {
        start: tSeg.start,
        end: tSeg.end,
        text: tSeg.text,
        speakerId: null,
        assignmentStatus: "UNASSIGNED",
        overlapRatio: 0,
        candidateSpeakers: [],
      };
    }

    const ranked = [...overlapBySpeaker.entries()].sort((a, b) => b[1] - a[1]);
    const totalOverlap = ranked.reduce((sum, [, val]) => sum + val, 0);
    const [topSpeaker, topOverlap] = ranked[0];
    const secondOverlap = ranked[1]?.[1] ?? 0;

    const topShareOfOverlap = totalOverlap > 0 ? topOverlap / totalOverlap : 0;
    const topCoverageOfSegment = Math.min(1, topOverlap / duration);
    const margin =
      totalOverlap > 0 ? (topOverlap - secondOverlap) / totalOverlap : 0;

    const isClearMatch =
      topShareOfOverlap >= 0.6 &&
      topCoverageOfSegment >= 0.15 &&
      (ranked.length === 1 || margin >= 0.15);

    if (isClearMatch) {
      return {
        start: tSeg.start,
        end: tSeg.end,
        text: tSeg.text,
        speakerId: topSpeaker,
        assignmentStatus: "MATCHED",
        overlapRatio: Number(topCoverageOfSegment.toFixed(3)),
        candidateSpeakers: ranked.map(([sp]) => sp),
      };
    }

    return {
      start: tSeg.start,
      end: tSeg.end,
      text: tSeg.text,
      speakerId: null,
      assignmentStatus: "UNCERTAIN",
      overlapRatio: Number(topCoverageOfSegment.toFixed(3)),
      candidateSpeakers: ranked.map(([sp]) => sp),
    };
  });
}
