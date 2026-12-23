"""Multilingual operational information & event extraction for SM-GK transcripts.

Design rules:
- Consumes original transcript segments + optional Phase 4 speaker info.
- NEVER modifies original transcript/evidence text.
- Normalisation happens on a separate working string only.
- Does NOT invent missing values or fake ML confidence scores (confidence=None).
- Does NOT infer SM/GK role solely from sentence phrasing.
- Does NOT perform transaction reconstruction, scenario classification, or compliance evaluation.
"""

import re
from typing import Optional

from app.schemas.extraction import (
    EventCategory,
    EventEntities,
    EventTimestamp,
    ExtractedEvent,
    ExtractedField,
    ExtractionInputSegment,
    ExtractionRequest,
    ExtractionResponse,
    ExtractionStatus,
    FieldEvidence,
)

EXTRACTOR_NAME = "deterministic-multilingual-v1"

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

_NUMBER_WORDS: dict[str, str] = {
    "zero": "0", "oh": "0", "shunya": "0", "शून्य": "0",
    "one": "1", "ek": "1", "एक": "1",
    "two": "2", "do": "2", "दो": "2",
    "three": "3", "teen": "3", "तीन": "3",
    "four": "4", "char": "4", "चार": "4",
    "five": "5", "paanch": "5", "panch": "5", "पांच": "5", "पाँच": "5",
    "six": "6", "chhe": "6", "che": "6", "छह": "6", "छे": "6",
    "seven": "7", "saat": "7", "सात": "7",
    "eight": "8", "aath": "8", "आठ": "8",
    "nine": "9", "nau": "9", "नौ": "9",
    "ten": "10", "das": "10", "दस": "10",
    "eleven": "11", "gyarah": "11", "ग्यारह": "11",
    "twelve": "12", "barah": "12", "बारह": "12",
    "thirteen": "13", "terah": "13", "तेरह": "13",
    "fourteen": "14", "chaudah": "14", "चौदह": "14",
    "fifteen": "15", "pandrah": "15", "पंद्रह": "15",
    "sixteen": "16", "solah": "16", "सोलह": "16",
    "seventeen": "17", "satrah": "17", "सत्रह": "17",
    "eighteen": "18", "atharah": "18", "अठारह": "18",
    "nineteen": "19", "unnis": "19", "उन्नीस": "19",
    "twenty": "20", "bees": "20", "बीस": "20",
    "thirty": "30", "tees": "30", "तीस": "30",
    "forty": "40", "chalis": "40", "चालीस": "40",
    "fifty": "50", "pachas": "50", "पचास": "50",
    "sixty": "60", "saath": "60", "साठ": "60",
    "seventy": "70", "sattar": "70", "सत्तर": "70",
    "eighty": "80", "assi": "80", "अस्सी": "80",
    "ninety": "90", "nabbe": "90", "नब्बे": "90",
}

_MASTER_PN_RE = re.compile(
    r"(?:\bmaster\s+(?:private\s+number|p\.?\s*n\.?|pn)|मास्टर\s*(?:पी\.?\s*एन\.?|पीएन)|\bsm\s+pn)\b",
    re.IGNORECASE,
)
_GATE_PN_RE = re.compile(
    r"(?:\bgate\s+(?:private\s+number|p\.?\s*n\.?|pn)|गेट\s*(?:पी\.?\s*एन\.?|पीएन)|\bgk\s+pn)\b",
    re.IGNORECASE,
)
_TRAIN_KEY_RE = re.compile(
    r"(?:\btrain\s+(?:number|no\.?)|\bgaadi\s+(?:number|no\.?)|\bgadi\s+(?:number|no\.?)|\btrain|\bgaadi|\bgadi|ट्रेन\s*(?:नंबर|नम्बर|नं\.?)?|गाड़ी\s*(?:नंबर|नम्बर|नं\.?)?)\b",
    re.IGNORECASE,
)
_GATE_KEY_RE = re.compile(
    r"(?:\blevel\s+crossing\s+(?:gate\s*)?(?:number|no\.?)?|\blc\s+gate\s*(?:number|no\.?)?|\bgate\s+(?:number|no\.?)|\bphatak\s+(?:number|no\.?)|\bfatak\s+(?:number|no\.?)|गेट\s*(?:नंबर|नम्बर|नं\.?)|फाटक\s*(?:नंबर|नम्बर|नं\.?)|\blc(?=\s*[-]?\s*\d))\b",
    re.IGNORECASE,
)
_STATION_CODE_RE = re.compile(
    r"\bstation\s+(?:code\s+)?([A-Z]{2,5})\b",
)
_STATION_NAME_RE = re.compile(
    r"\b(?:at|from|to)\s+([A-Za-z][A-Za-z\s]{1,25}?)\s+station\b",
    re.IGNORECASE,
)
_DIRECTION_UP_RE = re.compile(r"(?:\bup\b|अप)", re.IGNORECASE)
_DIRECTION_DN_RE = re.compile(r"(?:\bdn\b|\bdown\b|डाउन)", re.IGNORECASE)


def _normalise_text(raw: str) -> str:
    """Create a normalised working string for pattern matching without touching evidence text."""
    text = raw.translate(_DEVANAGARI_DIGITS)
    text = re.sub(r"(\d)[-\s]+(\d)", r"\1\2", text)
    # Collapse consecutive single-digit tokens after conversion
    tokens = text.split()
    converted: list[str] = []
    digit_buf: list[str] = []

    def flush_digits() -> None:
        if digit_buf:
            converted.append("".join(digit_buf))
            digit_buf.clear()

    for tok in tokens:
        stripped = tok.strip(".,!?;:\"'()")
        lower = stripped.lower()
        if lower in _NUMBER_WORDS:
            val = _NUMBER_WORDS[lower]
            # Handle compound numbers like "eighteen eighty three" -> "1883"
            digit_buf.append(val)
            if tok != stripped:
                suffix = tok[len(tok.rstrip(".,!?;:\"'()")):]
                flush_digits()
                if suffix:
                    converted[-1] = converted[-1] + suffix
        elif stripped.isdigit():
            digit_buf.append(stripped)
            if tok != stripped:
                suffix = tok[len(tok.rstrip(".,!?;:\"'()")):]
                flush_digits()
                if suffix:
                    converted[-1] = converted[-1] + suffix
        else:
            flush_digits()
            converted.append(tok)
    flush_digits()

    return " ".join(converted)


def _extract_number_after_match(
    norm_text: str,
    match_end: int,
    max_chars: int = 24,
) -> Optional[str]:
    window = norm_text[match_end : match_end + max_chars]
    # Stop if another keyword immediately starts before a number
    num_match = re.match(r"[\s:=#-]*([0-9]{1,6}[A-Za-z]?)\b", window)
    if num_match:
        return num_match.group(1)
    return None


def _extract_all_keyed_numbers(
    norm_text: str,
    key_pattern: re.Pattern[str],
    exclude_spans: Optional[list[tuple[int, int]]] = None,
) -> tuple[list[str], bool]:
    """Return (extracted_values, saw_keyword_without_value)."""
    values: list[str] = []
    missing = False
    excludes = exclude_spans or []

    for m in key_pattern.finditer(norm_text):
        span_start, span_end = m.span()
        if any(es <= span_start < ee or es < span_end <= ee for es, ee in excludes):
            continue
        val = _extract_number_after_match(norm_text, span_end)
        if val:
            if val not in values:
                values.append(val)
        else:
            # Avoid marking 'train aa rahi hai' as missing when no 'number' word was uttered
            key_str = m.group(0).lower()
            if any(k in key_str for k in ("number", "no", "pn", "p.n", "private", "नंबर", "नम्बर", "नं", "पीएन")):
                missing = True

    return values, missing


def _classify_event(
    raw_text: str,
    entities: EventEntities,
    has_uncertain_entity: bool,
) -> tuple[EventCategory, Optional[str]]:
    lower = raw_text.lower()

    # 1. Previous train not passed
    if re.search(
        r"(previous\s+train\s+(has\s+)?not\s+passed|earlier\s+train\s+(has\s+)?not\s+passed|"
        r"pichl[iy]\s+(train|gaadi|gadi)\s+(abhi\s+)?(nahi|nhi)\s+(gayi|guzri|nikli|pass)|"
        r"पिछली\s*(ट्रेन|गाड़ी)\s*(अभी\s*)?(नहीं\s*)?(गई|गुजरी|निकली|पास)|not\s+yet\s+passed)",
        lower,
    ):
        return (
            "PREVIOUS_TRAIN_NOT_PASSED_STATEMENT",
            "Communicated statement only; does not independently confirm physical train passage.",
        )

    # 2. Train cancellation statement
    if re.search(r"(cancel+|cancelled|canceled|radd|रद्द|कैंसिल)", lower):
        return (
            "TRAIN_CANCELLATION_STATEMENT",
            "Communicated cancellation only; official cancellation requires external railway records.",
        )

    # 3. Re-closure after opening
    is_reclose = bool(
        re.search(r"(re[-\s]?clos|phir\s+se\s+band|dobara\s+band|again\s+clos|फिर\s+से\s+बंद|दोबारा\s+बंद)", lower)
    )
    if is_reclose:
        if re.search(r"(band\s+kar\s+diya|band\s+ho\s+gaya|band\s+hai|closed|re[-\s]?closed|बंद\s+कर\s+दिया|बंद\s+है)", lower):
            return "GATE_RE_CLOSED_CONFIRMATION", None
        return "GATE_RE_CLOSURE_INSTRUCTION", None

    # 4. Opening permission
    if re.search(
        r"(permission\s+to\s+open|you\s+can\s+open|may\s+open|kholne\s+ki\s+anumati|"
        r"khol\s+sakte|khol\s+do|khol\s+dijiye|open\s+the\s+gate|खोलने\s+की\s+अनुमति|खोल\s+सकते|खोल\s+दो|खोल\s+दीजिए)",
        lower,
    ):
        return "GATE_OPENING_PERMISSION", None

    # 5. Gate opened confirmation
    if re.search(r"(gate\s+(is\s+)?opened|khol\s+diya|khul\s+gaya|खोल\s+दिया|खुल\s+गया)", lower):
        return "GATE_OPENED_CONFIRMATION", None

    # 6. Gate closed confirmation
    if re.search(
        r"(band\s+kar\s+diya|band\s+ho\s+gaya|band\s+hai|gate\s+(is\s+)?closed|gate\s+locked|बंद\s+कर\s+दिया|बंद\s+हो\s+गया|बंद\s+है)",
        lower,
    ):
        return (
            "GATE_CLOSED_CONFIRMATION",
            "Communicated confirmation only; not independent proof of physical gate state.",
        )

    # 7. Gate closure instruction
    if re.search(
        r"(close\s+(the\s+)?gate|band\s+kar\s+do|band\s+kar\s+dijiye|band\s+karo|band\s+kijiye|"
        r"please\s+close|बंद\s+कर\s+दो|बंद\s+कर\s+दीजिए|बंद\s+करो|बंद\s+कीजिए)",
        lower,
    ):
        return "GATE_CLOSURE_INSTRUCTION", None

    # 8a. SM Train Departure / Passage Notification from station (Section G)
    if re.search(
        r"(departed\s+from\s+(the\s+)?station|has\s+departed|train\s+departed|left\s+(the\s+)?station|"
        r"passed\s+(the\s+)?station|station\s+se\s+(chhoot|chut|nikal|rawana|ravana)|"
        r"gaadi\s+rawana|gadi\s+rawana|रवाना\s+हो\s+गई|स्टेशन\s+से\s+(छूट|निकल|रवाना))",
        lower,
    ):
        return (
            "TRAIN_DEPARTURE_PASSAGE_NOTIFICATION",
            "SM train departure/passage notification from station (additional assurance event; not an automatic compliance violation).",
        )

    # 8b. Train passage statement (at gate)
    if re.search(
        r"(train\s+(has\s+)?passed|guzar\s+gayi|nikal\s+gayi|cross\s+kar\s+gayi|"
        r"pass\s+ho\s+gayi|passed\s+the\s+gate|गुजर\s+गई|निकल\s+गई|पास\s+हो\s+गई)",
        lower,
    ):
        return (
            "TRAIN_PASSAGE_STATEMENT",
            "Communicated passage statement only; not verified against external operational logs.",
        )

    # 9. Standalone PN communication
    if entities.master_pn or entities.gate_pn or re.search(r"\b(master|gate)\s*(p\.?n\.?|private\s+number)\b", lower):
        return (
            "PN_COMMUNICATED",
            "Communicated Private Number only; validity is not checked in Phase 5.",
        )

    # 10. Other operational communication
    if any(
        [
            entities.train_number,
            entities.gate_number,
            entities.direction,
            entities.station_name,
            entities.station_code,
            has_uncertain_entity,
            re.search(r"\b(train|gate|lc|station|signal|aa\s+rahi|departure|arrival)\b", lower),
        ]
    ):
        return "OTHER_OPERATIONAL_COMMUNICATION", None

    return "UNKNOWN", None


def extract_operational_information(
    request: ExtractionRequest,
) -> ExtractionResponse:
    all_fields: list[ExtractedField] = []
    all_events: list[ExtractedEvent] = []

    for seg in request.segments:
        raw_text = (seg.text or "").strip()
        if not raw_text:
            continue

        norm_text = _normalise_text(raw_text)
        speaker_id = seg.speaker_id if request.speaker_attribution_available else None
        speaker_role = (
            seg.speaker_role
            if request.speaker_attribution_available and seg.speaker_role
            else "UNKNOWN"
        )
        evidence = FieldEvidence(
            text=raw_text,
            start=seg.start,
            end=seg.end,
            segment_indices=[seg.index],
        )

        # Record spans for PN keywords so LC gate / train matchers don't swallow PN numbers
        pn_spans: list[tuple[int, int]] = []
        for m in _MASTER_PN_RE.finditer(norm_text):
            pn_spans.append((m.start(), min(len(norm_text), m.end() + 24)))
        for m in _GATE_PN_RE.finditer(norm_text):
            pn_spans.append((m.start(), min(len(norm_text), m.end() + 24)))

        master_pns, master_pn_missing = _extract_all_keyed_numbers(norm_text, _MASTER_PN_RE)
        gate_pns, gate_pn_missing = _extract_all_keyed_numbers(norm_text, _GATE_PN_RE)
        gate_nums, gate_missing = _extract_all_keyed_numbers(norm_text, _GATE_KEY_RE, exclude_spans=pn_spans)
        train_nums, train_missing = _extract_all_keyed_numbers(norm_text, _TRAIN_KEY_RE, exclude_spans=pn_spans)

        has_up = bool(_DIRECTION_UP_RE.search(norm_text))
        has_dn = bool(_DIRECTION_DN_RE.search(norm_text))
        direction_val: Optional[str] = None
        direction_status: ExtractionStatus = "NOT_FOUND"
        if has_up and not has_dn:
            direction_val = "UP"
            direction_status = "EXTRACTED"
        elif has_dn and not has_up:
            direction_val = "DN"
            direction_status = "EXTRACTED"
        elif has_up and has_dn:
            direction_status = "AMBIGUOUS"

        # Station code / name (only from spoken text)
        st_code_match = _STATION_CODE_RE.search(raw_text)
        st_code = st_code_match.group(1) if st_code_match else None
        st_name_match = _STATION_NAME_RE.search(raw_text)
        st_name = st_name_match.group(1).strip() if st_name_match else None

        has_uncertain = False

        def add_field(
            field_type: str,
            value: Optional[str],
            status: ExtractionStatus,
        ) -> None:
            nonlocal has_uncertain
            if status in ("UNCERTAIN", "AMBIGUOUS"):
                has_uncertain = True
            all_fields.append(
                ExtractedField(
                    field_type=field_type,  # type: ignore[arg-type]
                    value=value,
                    confidence=None,
                    extraction_status=status,
                    evidence=evidence,
                    speaker_id=speaker_id,
                    speaker_role=speaker_role,
                )
            )

        for v in master_pns:
            add_field("MASTER_PN", v, "AMBIGUOUS" if len(master_pns) > 1 else "EXTRACTED")
        if not master_pns and master_pn_missing:
            add_field("MASTER_PN", None, "UNCERTAIN")

        for v in gate_pns:
            add_field("GATE_PN", v, "AMBIGUOUS" if len(gate_pns) > 1 else "EXTRACTED")
        if not gate_pns and gate_pn_missing:
            add_field("GATE_PN", None, "UNCERTAIN")

        for v in train_nums:
            add_field("TRAIN_NUMBER", v, "AMBIGUOUS" if len(train_nums) > 1 else "EXTRACTED")
        if not train_nums and train_missing:
            add_field("TRAIN_NUMBER", None, "UNCERTAIN")

        for v in gate_nums:
            add_field("LC_GATE_NUMBER", v, "AMBIGUOUS" if len(gate_nums) > 1 else "EXTRACTED")
        if not gate_nums and gate_missing:
            add_field("LC_GATE_NUMBER", None, "UNCERTAIN")

        if direction_status != "NOT_FOUND":
            add_field("DIRECTION", direction_val, direction_status)

        if st_code:
            add_field("STATION_CODE", st_code, "EXTRACTED")
        if st_name:
            add_field("STATION_NAME", st_name, "EXTRACTED")

        entities = EventEntities(
            train_number=train_nums[0] if len(train_nums) == 1 else None,
            gate_number=gate_nums[0] if len(gate_nums) == 1 else None,
            direction=direction_val if direction_status == "EXTRACTED" else None,  # type: ignore[arg-type]
            master_pn=master_pns[0] if len(master_pns) == 1 else None,
            gate_pn=gate_pns[0] if len(gate_pns) == 1 else None,
            station_name=st_name,
            station_code=st_code,
        )

        event_type, notes = _classify_event(raw_text, entities, has_uncertain)

        multi_note_parts: list[str] = []
        if notes:
            multi_note_parts.append(notes)
        if len(train_nums) > 1:
            multi_note_parts.append(f"Multiple train numbers detected: {', '.join(train_nums)}.")
        if len(gate_nums) > 1:
            multi_note_parts.append(f"Multiple gate numbers detected: {', '.join(gate_nums)}.")
        if direction_status == "AMBIGUOUS":
            multi_note_parts.append("Both UP and DN mentioned in the same segment.")

        status: ExtractionStatus = (
            "AMBIGUOUS"
            if (len(train_nums) > 1 or len(gate_nums) > 1 or direction_status == "AMBIGUOUS")
            else "UNCERTAIN"
            if (has_uncertain or event_type == "UNKNOWN")
            else "EXTRACTED"
        )

        all_events.append(
            ExtractedEvent(
                event_type=event_type,
                speaker_id=speaker_id,
                speaker_role=speaker_role,
                speaker_attribution_available=request.speaker_attribution_available,
                entities=entities,
                timestamp=EventTimestamp(start=seg.start, end=seg.end),
                evidence_text=raw_text,
                evidence_segment_indices=[seg.index],
                confidence=None,
                extraction_status=status,
                notes=" ".join(multi_note_parts) if multi_note_parts else None,
            )
        )

    return ExtractionResponse(
        success=True,
        model_name=EXTRACTOR_NAME,
        extraction_method="rule-based-nlp",
        speaker_attribution_available=request.speaker_attribution_available,
        entities=all_fields,
        events=all_events,
        status="COMPLETED",
    )
