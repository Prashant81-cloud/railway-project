"""Separate role identification layer.

Role assignment is strictly evidence-based and confidence-tiered:
1. EXPLICIT_SELF_IDENTIFICATION (confidence 0.95):
   Direct self-identification in speech (e.g., 'Station Master speaking', 'GK bol raha').
2. CONVERSATIONAL_EVIDENCE (confidence 0.60-0.85, provisional / reviewable):
   Multiple or strong role-specific railway communication cues aligned to a speaker
   (e.g., Master PN / closure instruction / open permission vs. Gate PN / closure confirmation).
   Always clearly labeled as CONVERSATIONAL_EVIDENCE (never claimed as verified fact).
3. INSUFFICIENT_EVIDENCE (role UNKNOWN):
   Returned when no reliable cues exist or when SM and GK cues conflict/tie.
"""

import re
from typing import Optional

from app.schemas.diarization import DiarizedSpeaker

_SM_SELF_ID_PATTERNS = [
    re.compile(r"\b(i am|this is|main)\s+(the\s+)?station\s+master\b", re.IGNORECASE),
    re.compile(r"\bstation\s+master\s+bol\s+raha\b", re.IGNORECASE),
    re.compile(r"\bsm\s+speaking\b", re.IGNORECASE),
    re.compile(r"स्टेशन\s*मास्टर\s*बोल\s*रहा", re.IGNORECASE),
]

_GK_SELF_ID_PATTERNS = [
    re.compile(r"\b(i am|this is|main)\s+(the\s+)?gate\s*keeper\b", re.IGNORECASE),
    re.compile(r"\bgate\s*keeper\s+bol\s+raha\b", re.IGNORECASE),
    re.compile(r"\bgateman\s+bol\s+raha\b", re.IGNORECASE),
    re.compile(r"\bgk\s+speaking\b", re.IGNORECASE),
    re.compile(r"गेट\s*कीपर\s*बोल\s*रहा|गेटमैन\s*बोल\s*रहा", re.IGNORECASE),
]

# Weighted conversational role cues: (label, regex, weight)
_SM_CONVERSATIONAL_CUES: list[tuple[str, re.Pattern[str], int]] = [
    ("Master PN communicated", re.compile(r"\bmaster\s*(?:pn|p\.n\.|private\s+number)\b|मास्टर\s*(?:पीएन|पी\.एन\.)", re.IGNORECASE), 3),
    ("Gate closure instruction", re.compile(r"\b(close\s+the\s+gate|please\s+close\s+(the\s+)?gate|gate(?:\s+(?:number|no\.?))?\s*\d*\s*band\s+kar\s+(do|dijiye|kijiye)|band\s+kar\s+(do|dijiye|kijiye)|re-?close\s+(the\s+)?gate|dobara\s+band\s+kar)\b|गेट\s*बंद\s*कर\s*(दो|दीजिए|कीजिए)", re.IGNORECASE), 2),
    ("Gate opening permission", re.compile(r"\b(permission\s+to\s+open|you\s+may\s+open|can\s+open\s+(the\s+)?gate|gate(?:\s+(?:number|no\.?))?\s*\d*\s*khol\s+(sakte|do|dijiye)|kholne\s+ki\s+permission)\b|खोलने\s*की\s*अनुमति|गेट\s*खोल\s*सकते", re.IGNORECASE), 2),
    ("Train cancellation notice", re.compile(r"\b(is\s+cancelled|has\s+been\s+cancelled|cancel\s+ho\s+gayi|train\s+cancel)\b|रद्द\s*हो\s*गई", re.IGNORECASE), 2),
    ("Train departure/approach notice", re.compile(r"\b(has\s+departed|departed\s+from|left\s+the\s+station|passed\s+the\s+station|aa\s+rahi\s+hai|is\s+approaching|is\s+coming)\b|छूट\s*गई|आ\s*रही\s*है|निकल\s*चुकी", re.IGNORECASE), 1),
]

_GK_CONVERSATIONAL_CUES: list[tuple[str, re.Pattern[str], int]] = [
    ("Gate PN communicated", re.compile(r"\bgate\s*(?:pn|p\.n\.|private\s+number)\b|गेट\s*(?:पीएन|पी\.एन\.)", re.IGNORECASE), 3),
    ("Gate closed confirmation", re.compile(r"\b(gate(?:\s+(?:number|no\.?))?\s*\d*\s*(is\s+|has\s+been\s+)?closed|closed\s+the\s+gate|gate(?:\s+(?:number|no\.?))?\s*\d*\s*band\s+kar\s+diya(\s+gaya)?(\s+hai)?|band\s+kar\s+diya(\s+gaya)?(\s+hai)?|gate(?:\s+(?:number|no\.?))?\s*\d*\s*band\s+hai|is\s+already\s+closed|normally\s+closed)\b|गेट\s*बंद\s*कर\s*दिया|गेट\s*बंद\s*है", re.IGNORECASE), 2),
    ("Gate opened confirmation", re.compile(r"\b(gate(?:\s+(?:number|no\.?))?\s*\d*\s*(is\s+|has\s+been\s+)?opened|opened\s+the\s+gate|gate(?:\s+(?:number|no\.?))?\s*\d*\s*khol\s+diya(\s+gaya)?(\s+hai)?)\b|गेट\s*खोल\s*दिया", re.IGNORECASE), 2),
    ("Previous train not passed report", re.compile(r"\b(previous\s+train\s+(has\s+)?not\s+(yet\s+)?passed|pichh?li\s+train\s+abhi\s+pass\s+nahi|not\s+yet\s+passed)\b|पिछली\s*ट्रेन\s*अभी\s*पास\s*नहीं", re.IGNORECASE), 2),
]


def _score_cues(
    text: str, cues: list[tuple[str, re.Pattern[str], int]]
) -> tuple[int, list[str]]:
    score = 0
    matched: list[str] = []
    for label, pattern, weight in cues:
        if pattern.search(text):
            score += weight
            matched.append(label)
    return score, matched


def identify_speaker_roles(
    speaker_ids: list[str],
    speaker_texts: Optional[dict[str, list[str]]] = None,
) -> list[DiarizedSpeaker]:
    results: list[DiarizedSpeaker] = []

    for speaker_id in speaker_ids:
        texts = (speaker_texts or {}).get(speaker_id, [])
        joined = " ".join(texts).strip()

        if not joined:
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="UNKNOWN",
                    role_confidence=None,
                    role_assignment_method="INSUFFICIENT_EVIDENCE",
                    role_evidence="No aligned transcript text available for role identification.",
                )
            )
            continue

        # Tier 1: Explicit self-identification
        sm_match = next((p.search(joined) for p in _SM_SELF_ID_PATTERNS if p.search(joined)), None)
        gk_match = next((p.search(joined) for p in _GK_SELF_ID_PATTERNS if p.search(joined)), None)

        if sm_match and not gk_match:
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="SM",
                    role_confidence=0.95,
                    role_assignment_method="EXPLICIT_SELF_IDENTIFICATION",
                    role_evidence=f'Matched explicit self-identification: "{sm_match.group(0)}"',
                )
            )
            continue

        if gk_match and not sm_match:
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="GK",
                    role_confidence=0.95,
                    role_assignment_method="EXPLICIT_SELF_IDENTIFICATION",
                    role_evidence=f'Matched explicit self-identification: "{gk_match.group(0)}"',
                )
            )
            continue

        if sm_match and gk_match:
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="UNKNOWN",
                    role_confidence=None,
                    role_assignment_method="INSUFFICIENT_EVIDENCE",
                    role_evidence="Conflicting explicit self-identification found.",
                )
            )
            continue

        # Tier 2: Provisional conversational evidence cues (subject to human review)
        sm_score, sm_labels = _score_cues(joined, _SM_CONVERSATIONAL_CUES)
        gk_score, gk_labels = _score_cues(joined, _GK_CONVERSATIONAL_CUES)

        if sm_score > 0 and sm_score >= gk_score + 1:
            margin = sm_score - gk_score
            confidence = round(min(0.85, 0.55 + 0.08 * margin), 2)
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="SM",
                    role_confidence=confidence,
                    role_assignment_method="CONVERSATIONAL_EVIDENCE",
                    role_evidence=(
                        f"Provisional SM match (score {sm_score} vs {gk_score}): "
                        f"{', '.join(sm_labels)}. Verify via human review if uncertain."
                    ),
                )
            )
        elif gk_score > 0 and gk_score >= sm_score + 1:
            margin = gk_score - sm_score
            confidence = round(min(0.85, 0.55 + 0.08 * margin), 2)
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="GK",
                    role_confidence=confidence,
                    role_assignment_method="CONVERSATIONAL_EVIDENCE",
                    role_evidence=(
                        f"Provisional GK match (score {gk_score} vs {sm_score}): "
                        f"{', '.join(gk_labels)}. Verify via human review if uncertain."
                    ),
                )
            )
        else:
            conflict_note = (
                f"Conflicting/tied conversational cues (SM score {sm_score}: {', '.join(sm_labels)}; "
                f"GK score {gk_score}: {', '.join(gk_labels)})."
                if (sm_score > 0 and gk_score > 0)
                else "No verified explicit role identification or strong conversational cues available."
            )
            results.append(
                DiarizedSpeaker(
                    speaker_id=speaker_id,
                    role="UNKNOWN",
                    role_confidence=None,
                    role_assignment_method="INSUFFICIENT_EVIDENCE",
                    role_evidence=conflict_note,
                )
            )

    return results
