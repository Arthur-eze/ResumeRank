import base64
import io
import json
import re
import sys
import zipfile
import zlib
import xml.etree.ElementTree as ET
from datetime import datetime


# Common action verbs and skill vocabulary for general resume evaluation
ACTION_VERBS = {
    "achieved", "architected", "automated", "built", "collaborated", "created",
    "decreased", "delivered", "designed", "developed", "directed", "drove",
    "engineered", "established", "expanded", "founded", "generated", "grew",
    "implemented", "improved", "increased", "initiated", "launched", "led",
    "managed", "mentored", "migrated", "negotiated", "optimized", "orchestrated",
    "organized", "oversaw", "pioneered", "planned", "produced", "reduced",
    "redesigned", "resolved", "scaled", "shipped", "spearheaded", "streamlined",
    "supervised", "tested", "trained", "transformed", "upgraded",
}

COMMON_SKILLS = [
    "python", "javascript", "typescript", "react", "node.js", "nodejs", "sql",
    "postgresql", "mysql", "mongodb", "aws", "azure", "gcp", "docker",
    "kubernetes", "git", "ci/cd", "html", "css", "tailwind", "java", "c++",
    "c#", "go", "rust", "php", "ruby", "flask", "django", "fastapi", "express",
    "next.js", "vue", "angular", "pandas", "numpy", "scikit-learn", "tensorflow",
    "pytorch", "machine learning", "data analysis", "excel", "tableau",
    "power bi", "figma", "ui/ux", "product management", "agile", "scrum",
    "jira", "project management", "leadership", "communication", "marketing",
    "seo", "salesforce", "hubspot", "accounting", "financial modeling",
    "rest api", "graphql", "linux", "bash", "testing", "cypress", "playwright",
]

SECTION_PATTERNS = {
    "experience": r"\b(experience|employment|work history|career history|professional background)\b",
    "education": r"\b(education|academic|university|college|bachelor|master|b\.s\.|m\.s\.|ph\.d)\b",
    "skills": r"\b(skills|technologies|technical stack|competencies|tools|proficiencies)\b",
    "summary_or_projects": r"\b(summary|profile|objective|about me|projects|portfolio|certifications)\b",
}


def extract_text_from_docx(raw_bytes: bytes) -> str:
    """Extract plain text from a .docx Word file using Python's built-in zipfile and XML parser."""
    paragraphs = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as archive:
        if "word/document.xml" not in archive.namelist():
            return ""
        xml_data = archive.read("word/document.xml")
    root = ET.fromstring(xml_data)
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    for para in root.findall(".//w:p", ns):
        texts = [node.text for node in para.findall(".//w:t", ns) if node.text]
        if texts:
            paragraphs.append("".join(texts))
    return "\n".join(paragraphs)


def _decode_pdf_literal(raw_str: str) -> str:
    """Unescape basic PDF literal string escapes."""
    out = []
    i = 0
    while i < len(raw_str):
        ch = raw_str[i]
        if ch == "\\" and i + 1 < len(raw_str):
            nxt = raw_str[i + 1]
            if nxt in ("n", "r", "t"):
                out.append("\n" if nxt == "n" else (" " if nxt == "t" else ""))
                i += 2
                continue
            if nxt in ("\\", "(", ")"):
                out.append(nxt)
                i += 2
                continue
            if nxt.isdigit():
                octal = raw_str[i + 1 : i + 4]
                try:
                    out.append(chr(int(octal, 8)))
                    i += 1 + len(octal)
                    continue
                except ValueError:
                    pass
        out.append(ch)
        i += 1
    return "".join(out)


def extract_text_from_pdf(raw_bytes: bytes) -> str:
    """Simple pure-Python PDF text extractor for standard text-based PDFs."""
    chunks = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw_bytes, re.DOTALL):
        stream_data = match.group(1)
        decoded = None
        for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):
            try:
                decoded = zlib.decompress(stream_data, wbits)
                break
            except zlib.error:
                continue
        if decoded is None:
            decoded = stream_data

        text_content = decoded.decode("latin-1", errors="ignore")
        # Extract text inside Tj and TJ operators
        for block in re.findall(r"\[(.*?)\]\s*TJ|\((.*?)\)\s*Tj", text_content, re.DOTALL):
            tj_array, tj_single = block
            if tj_single:
                cleaned = _decode_pdf_literal(tj_single)
                if cleaned.strip():
                    chunks.append(cleaned)
            elif tj_array:
                parts = re.findall(r"\((.*?)\)", tj_array, re.DOTALL)
                joined = "".join(_decode_pdf_literal(p) for p in parts)
                if joined.strip():
                    chunks.append(joined)

    # Fallback: scan readable ASCII lines if stream operators yielded almost nothing
    result = "\n".join(chunks)
    if len(result.strip()) < 40:
        ascii_runs = re.findall(rb"[A-Za-z0-9@.,;:!?/+\-() ]{15,}", raw_bytes)
        filtered = [
            r.decode("latin-1", errors="ignore")
            for r in ascii_runs
            if not any(tag in r for tag in (b"FlateDecode", b"FontDescriptor", b"Type /", b"MediaBox"))
        ]
        if len(" ".join(filtered)) > len(result):
            result = "\n".join(filtered)
    return result.strip()


def extract_resume_text(filename: str, content_base64: str = "", raw_text: str = "") -> str:
    """Decode uploaded file bytes or return pasted text."""
    if raw_text and raw_text.strip():
        return raw_text.strip()

    if not content_base64:
        return ""

    raw_bytes = base64.b64decode(content_base64)
    lower_name = filename.lower()

    if lower_name.endswith(".docx"):
        return extract_text_from_docx(raw_bytes)
    if lower_name.endswith(".pdf"):
        return extract_text_from_pdf(raw_bytes)

    # Default for .txt, .md, .csv, etc.
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            return raw_bytes.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="ignore").strip()


def guess_candidate_name(text: str, filename: str) -> str:
    """Infer the candidate's name from the top of the resume or fall back to filename."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    for line in lines[:5]:
        # Skip lines that look like emails, URLs, phones, or section headings
        if "@" in line or "http" in line.lower() or re.search(r"\d{3}", line):
            continue
        lower = line.lower()
        if lower in ("resume", "curriculum vitae", "cv", "summary", "profile"):
            continue
        words = line.split()
        if 1 <= len(words) <= 4 and len(line) <= 45 and re.match(r"^[A-Za-z .'-]+$", line):
            return line

    clean_file = re.sub(r"\.(pdf|docx|txt|md)$", "", filename, flags=re.IGNORECASE)
    clean_file = re.sub(r"[_-]+", " ", clean_file).strip()
    return clean_file.title() if clean_file else "Unnamed Candidate"


def score_resume(
    resume_id: str,
    filename: str,
    text: str,
    job_keywords: str = "",
    candidate_name_override: str = "",
) -> dict:
    """Evaluate a resume out of 100 across 5 transparent categories."""
    cleaned_text = re.sub(r"\s+", " ", text).strip()
    lower_text = cleaned_text.lower()
    words = re.findall(r"[A-Za-z0-9+#./-]+", cleaned_text)
    word_count = len(words)

    candidate_name = candidate_name_override.strip() or guess_candidate_name(text, filename)

    # 1. Structure & Contact Info (15 pts)
    has_email = bool(re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text))
    has_phone = bool(re.search(r"(\+?\d[\d\s\-().]{7,}\d)", text))
    has_links = bool(re.search(r"(linkedin\.com|github\.com|portfolio|https?://)", lower_text))
    sections_found = [name for name, pat in SECTION_PATTERNS.items() if re.search(pat, lower_text)]

    structure_score = 0
    if has_email:
        structure_score += 4
    if has_phone or has_links:
        structure_score += 4
    structure_score += min(7, round(len(sections_found) * 1.75))

    # 2. Impact & Measurable Results (25 pts)
    metrics_matches = re.findall(
        r"(?:\$\s?\d[\d,.]*[kmbKMB]?|\d+(?:\.\d+)?%|\b\d+[xX]\b|\b\d{1,3}(?:,\d{3})+\+?|\b\d+\+)",
        text,
    )
    unique_metrics = len(metrics_matches)
    impact_metrics_pts = min(15, unique_metrics * 3)

    found_verbs = sorted({w.lower().strip(".,;:") for w in words if w.lower().strip(".,;:") in ACTION_VERBS})
    impact_verbs_pts = min(10, len(found_verbs) * 2)
    impact_score = impact_metrics_pts + impact_verbs_pts

    # 3. Skills & Keyword Alignment (30 pts)
    custom_keywords = [
        kw.strip().lower()
        for kw in re.split(r"[,;\n]+", job_keywords or "")
        if kw.strip()
    ]

    matched_skills = []
    if custom_keywords:
        for kw in custom_keywords:
            if kw in lower_text:
                matched_skills.append(kw)
        match_ratio = len(matched_skills) / len(custom_keywords)
        # 22 pts from target keyword match, 8 pts from broader skill vocabulary
        general_hits = [s for s in COMMON_SKILLS if re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", lower_text)]
        skills_score = min(30, round(match_ratio * 22) + min(8, len(general_hits)))
        for s in general_hits:
            if s not in matched_skills:
                matched_skills.append(s)
    else:
        for s in COMMON_SKILLS:
            if re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", lower_text):
                matched_skills.append(s)
        skills_score = min(30, len(matched_skills) * 4)

    # 4. Experience & Education Depth (20 pts)
    year_matches = re.findall(r"\b(19\d{2}|20\d{2})\b", text)
    date_ranges = re.findall(r"\b(19\d{2}|20\d{2})\s*[-–to]+\s*(19\d{2}|20\d{2}|present|current)\b", lower_text)
    exp_pts = min(8, len(date_ranges) * 3 + (2 if len(year_matches) >= 2 else 0))

    has_degree = bool(
        re.search(
            r"\b(bachelor|master|mba|ph\.?d|b\.?s\.?|m\.?s\.?|b\.?a\.?|associate|diploma|certified|certification)\b",
            lower_text,
        )
    )
    edu_pts = 6 if has_degree else (2 if "education" in sections_found else 0)

    bullet_lines = [
        line for line in text.splitlines()
        if re.match(r"^\s*([-*•●▪]|\d+\.)\s+", line)
    ]
    bullet_pts = min(6, len(bullet_lines) // 2 + (1 if bullet_lines else 0))
    experience_score = min(20, exp_pts + edu_pts + bullet_pts)

    # 5. Readability & Length Balance (10 pts)
    if 250 <= word_count <= 950:
        length_pts = 6
    elif 150 <= word_count < 250 or 950 < word_count <= 1300:
        length_pts = 4
    elif 70 <= word_count < 150 or 1300 < word_count <= 1800:
        length_pts = 2
    else:
        length_pts = 1 if word_count > 20 else 0

    avg_sentence_words = word_count / max(1, len(re.split(r"[.!?]+", cleaned_text)))
    clarity_pts = 4 if (word_count >= 80 and avg_sentence_words <= 35) else (2 if word_count >= 40 else 0)
    readability_score = min(10, length_pts + clarity_pts)

    total_score = max(0, min(100, structure_score + impact_score + skills_score + experience_score + readability_score))

    if total_score >= 80:
        rating = "Strong"
    elif total_score >= 65:
        rating = "Competitive"
    elif total_score >= 45:
        rating = "Fair"
    else:
        rating = "Needs Work"

    # Strengths & Actionable Improvements
    strengths = []
    improvements = []

    if has_email and (has_phone or has_links):
        strengths.append("Complete contact header makes follow-up effortless.")
    else:
        improvements.append("Add a clear email address, phone number, or LinkedIn link at the top.")

    if unique_metrics >= 3:
        strengths.append(f"Uses {unique_metrics} quantified metrics to prove measurable impact.")
    else:
        improvements.append("Add measurable results (percentages, revenue, time saved, or scale numbers).")

    if len(found_verbs) >= 5:
        strengths.append("Strong action verbs clearly frame ownership and execution.")
    else:
        improvements.append("Start bullet points with active verbs like Built, Led, Reduced, or Launched.")

    if custom_keywords:
        matched_custom = [kw for kw in custom_keywords if kw in lower_text]
        missing_custom = [kw for kw in custom_keywords if kw not in lower_text]
        if matched_custom:
            strengths.append(f"Matches {len(matched_custom)} of {len(custom_keywords)} target keywords.")
        if missing_custom:
            preview = ", ".join(missing_custom[:4])
            improvements.append(f"Consider addressing missing target keywords: {preview}.")
    elif len(matched_skills) >= 5:
        strengths.append(f"Broad skill coverage detected across {len(matched_skills)} recognized competencies.")
    else:
        improvements.append("Include a dedicated Skills section listing specific tools and domain competencies.")

    if len(sections_found) < 3:
        improvements.append("Organize content into clear headings: Experience, Skills, and Education.")
    if word_count < 200:
        improvements.append("Resume is quite brief; expand project outcomes and role responsibilities.")
    elif word_count > 1200:
        improvements.append("Consider tightening copy toward 400–850 words for faster recruiter scanning.")
    else:
        strengths.append("Well-balanced document length for quick executive review.")

    return {
        "id": resume_id,
        "candidateName": candidate_name,
        "filename": filename,
        "score": total_score,
        "rating": rating,
        "wordCount": word_count,
        "breakdown": {
            "structure": structure_score,
            "impact": impact_score,
            "skills": skills_score,
            "experience": experience_score,
            "readability": readability_score,
        },
        "matchedSkills": matched_skills[:12],
        "actionVerbsCount": len(found_verbs),
        "metricsCount": unique_metrics,
        "strengths": strengths[:4],
        "improvements": improvements[:4],
        "previewText": cleaned_text[:280] + ("..." if len(cleaned_text) > 280 else ""),
    }


def rank_resumes(items: list) -> list:
    """Sort resumes descending by total score, then impact score, then skills score."""
    sorted_items = sorted(
        items,
        key=lambda x: (
            x.get("score", 0),
            x.get("breakdown", {}).get("impact", 0),
            x.get("breakdown", {}).get("skills", 0),
        ),
        reverse=True,
    )
    for idx, item in enumerate(sorted_items, start=1):
        item["rank"] = idx
    return sorted_items


def _pdf_escape(text: str) -> str:
    """Escape text for PDF literal strings using Latin-1 safe characters."""
    safe = text.encode("latin-1", errors="replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _wrap_text(text: str, max_chars: int) -> list:
    """Simple word wrapper for clean PDF lines."""
    words = text.split()
    if not words:
        return [""]
    lines = []
    current = words[0]
    for w in words[1:]:
        if len(current) + 1 + len(w) <= max_chars:
            current += " " + w
        else:
            lines.append(current)
            current = w
    lines.append(current)
    return lines


def generate_pdf_report(resumes: list, job_keywords: str = "") -> bytes:
    """Build a clean, multi-page PDF 1.4 ranking report using pure Python."""
    ranked = rank_resumes([dict(r) for r in resumes])
    page_width = 612
    page_height = 792
    margin_x = 48
    pages_cmds = []
    current_cmds = []
    y = 742

    def new_page():
        nonlocal current_cmds, y
        if current_cmds:
            pages_cmds.append("\n".join(current_cmds))
        current_cmds = []
        y = 742

    def ensure_space(needed: int):
        if y - needed < 54:
            new_page()

    def draw_text(x: int, y_pos: int, text: str, font: str = "F1", size: int = 10, color=(0.12, 0.16, 0.23)):
        r, g, b = color
        current_cmds.append(
            f"BT /{font} {size} Tf {r:.2f} {g:.2f} {b:.2f} rg {x} {y_pos} Td ({_pdf_escape(text)}) Tj ET"
        )

    def draw_line(x1: int, y1: int, x2: int, y2: int, gray: float = 0.85, width: float = 0.7):
        current_cmds.append(f"{gray:.2f} G {width:.1f} w {x1} {y1} m {x2} {y2} l S")

    def draw_rect(x: int, y_bottom: int, w: int, h: int, fill=(0.96, 0.97, 0.99)):
        r, g, b = fill
        current_cmds.append(f"{r:.2f} {g:.2f} {b:.2f} rg {x} {y_bottom} {w} {h} re f")

    # Header block
    draw_text(margin_x, y, "ResumeRank - Candidate Evaluation Report", font="F2", size=18, color=(0.06, 0.09, 0.16))
    y -= 18
    timestamp = datetime.now().strftime("%B %d, %Y at %I:%M %p")
    draw_text(margin_x, y, f"Generated on {timestamp}", font="F1", size=9, color=(0.39, 0.45, 0.55))
    y -= 14
    if job_keywords.strip():
        for line in _wrap_text(f"Target Keywords: {job_keywords.strip()}", 92):
            draw_text(margin_x, y, line, font="F1", size=9, color=(0.25, 0.32, 0.45))
            y -= 12
    y -= 6
    draw_line(margin_x, y, page_width - margin_x, y, gray=0.82, width=1.0)
    y -= 22

    # Summary strip
    total_count = len(ranked)
    avg_score = round(sum(r["score"] for r in ranked) / total_count) if total_count else 0
    top_score = ranked[0]["score"] if total_count else 0
    draw_rect(margin_x, y - 8, page_width - (margin_x * 2), 28, fill=(0.93, 0.98, 1.00))
    draw_text(
        margin_x + 12,
        y + 2,
        f"Total Resumes: {total_count}    |    Top Score: {top_score}/100    |    Average Score: {avg_score}/100",
        font="F2",
        size=10,
        color=(0.05, 0.25, 0.45),
    )
    y -= 30

    # Ranked Summary Table
    draw_text(margin_x, y, "Ranked Leaderboard", font="F2", size=13, color=(0.05, 0.22, 0.42))
    y -= 18
    draw_rect(margin_x, y - 5, page_width - (margin_x * 2), 20, fill=(0.90, 0.96, 0.99))
    draw_text(margin_x + 8, y + 1, "Rank", font="F2", size=9)
    draw_text(margin_x + 52, y + 1, "Candidate", font="F2", size=9)
    draw_text(margin_x + 280, y + 1, "Score", font="F2", size=9)
    draw_text(margin_x + 350, y + 1, "Rating", font="F2", size=9)
    draw_text(margin_x + 440, y + 1, "Words", font="F2", size=9)
    y -= 20

    for item in ranked:
        ensure_space(24)
        name_short = item["candidateName"][:34]
        draw_text(margin_x + 8, y, f"#{item['rank']}", font="F2", size=9.5, color=(0.04, 0.42, 0.68))
        draw_text(margin_x + 52, y, name_short, font="F1", size=9.5)
        draw_text(margin_x + 280, y, f"{item['score']} / 100", font="F2", size=9.5, color=(0.03, 0.52, 0.72))
        draw_text(margin_x + 350, y, item["rating"], font="F1", size=9.5)
        draw_text(margin_x + 440, y, str(item["wordCount"]), font="F1", size=9.5)
        y -= 7
        draw_line(margin_x, y, page_width - margin_x, y, gray=0.88, width=0.5)
        y -= 13

    y -= 12
    draw_text(margin_x, y, "Detailed Candidate Breakdowns", font="F2", size=13, color=(0.05, 0.22, 0.42))
    y -= 20

    for item in ranked:
        ensure_space(135)
        bd = item["breakdown"]
        draw_rect(margin_x, y - 5, page_width - (margin_x * 2), 22, fill=(0.93, 0.98, 1.00))
        draw_text(
            margin_x + 10,
            y + 2,
            f"#{item['rank']}  {item['candidateName']}  -  {item['score']}/100 ({item['rating']})",
            font="F2",
            size=10.5,
            color=(0.05, 0.22, 0.42),
        )
        y -= 20

        sub_line = (
            f"Structure: {bd['structure']}/15   |   "
            f"Impact: {bd['impact']}/25   |   "
            f"Skills: {bd['skills']}/30   |   "
            f"Experience: {bd['experience']}/20   |   "
            f"Readability: {bd['readability']}/10"
        )
        draw_text(margin_x + 10, y, sub_line, font="F1", size=8.5, color=(0.30, 0.36, 0.45))
        y -= 14

        if item.get("matchedSkills"):
            skills_str = "Matched Skills: " + ", ".join(item["matchedSkills"][:10])
            for line in _wrap_text(skills_str, 88):
                ensure_space(14)
                draw_text(margin_x + 10, y, line, font="F1", size=8.5, color=(0.20, 0.25, 0.33))
                y -= 12

        for s in item.get("strengths", [])[:3]:
            for idx, line in enumerate(_wrap_text(s, 84)):
                ensure_space(14)
                prefix = "+ " if idx == 0 else "  "
                draw_text(margin_x + 10, y, prefix + line, font="F1", size=8.5, color=(0.09, 0.45, 0.22))
                y -= 12

        for imp in item.get("improvements", [])[:3]:
            for idx, line in enumerate(_wrap_text(imp, 84)):
                ensure_space(14)
                prefix = "- " if idx == 0 else "  "
                draw_text(margin_x + 10, y, prefix + line, font="F1", size=8.5, color=(0.65, 0.32, 0.05))
                y -= 12

        y -= 10

    if current_cmds:
        pages_cmds.append("\n".join(current_cmds))

    # Assemble raw PDF 1.4 objects
    objects = []
    # 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold)
    objects.append("<< /Type /Catalog /Pages 2 0 R >>")
    page_obj_nums = []
    content_obj_nums = []

    next_obj = 5
    for _ in pages_cmds:
        page_obj_nums.append(next_obj)
        content_obj_nums.append(next_obj + 1)
        next_obj += 2

    kids_str = " ".join(f"{num} 0 R" for num in page_obj_nums)
    objects.append(f"<< /Type /Pages /Kids [ {kids_str} ] /Count {len(page_obj_nums)} >>")
    objects.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    objects.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")

    for p_num, c_num, cmd_stream in zip(page_obj_nums, content_obj_nums, pages_cmds):
        stream_bytes = cmd_stream.encode("latin-1", errors="replace")
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_width} {page_height}] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {c_num} 0 R >>"
        )
        objects.append(f"<< /Length {len(stream_bytes)} >>\nstream\n{cmd_stream}\nendstream")

    pdf_parts = [b"%PDF-1.4\n"]
    offsets = [0]
    for idx, obj_body in enumerate(objects, start=1):
        offsets.append(sum(len(p) for p in pdf_parts))
        pdf_parts.append(f"{idx} 0 obj\n{obj_body}\nendobj\n".encode("latin-1", errors="replace"))

    xref_offset = sum(len(p) for p in pdf_parts)
    xref_lines = [f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"]
    for off in offsets[1:]:
        xref_lines.append(f"{off:010d} 00000 n \n")
    pdf_parts.append("".join(xref_lines).encode("latin-1"))
    pdf_parts.append(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode("latin-1")
    )
    return b"".join(pdf_parts)


def evaluate_submissions(submissions: list, existing_resumes: list, job_keywords: str = "") -> dict:
    """Evaluate a batch of submitted files or pasted resumes and rank them with existing ones."""
    newly_scored = []
    errors = []
    for idx, sub in enumerate(submissions):
        filename = sub.get("filename") or f"Resume_{idx + 1}.txt"
        text = extract_resume_text(
            filename=filename,
            content_base64=sub.get("contentBase64", ""),
            raw_text=sub.get("rawText", ""),
        )
        if len(text.strip()) < 15:
            errors.append(
                f"Could not read enough text from '{filename}'. If it is a scanned PDF image, try pasting the text or uploading a .docx/.txt file."
            )
            continue

        resume_id = sub.get("id") or f"res_{int(datetime.now().timestamp() * 1000)}_{idx}"
        scored = score_resume(
            resume_id=resume_id,
            filename=filename,
            text=text,
            job_keywords=job_keywords,
            candidate_name_override=sub.get("candidateName", ""),
        )
        newly_scored.append(scored)

    combined = rank_resumes(list(existing_resumes) + newly_scored)
    return {"resumes": combined, "addedCount": len(newly_scored), "errors": errors}


def handle_cli():
    """Read JSON payload from stdin, run requested action, and write JSON to stdout."""
    payload = json.loads(sys.stdin.read() or "{}")
    action = payload.get("action")

    if action == "evaluate":
        result = evaluate_submissions(
            submissions=payload.get("submissions", []),
            existing_resumes=payload.get("existingResumes", []),
            job_keywords=payload.get("jobKeywords", ""),
        )
        print(json.dumps(result))
        return

    if action == "rank":
        resumes = payload.get("resumes", [])
        print(json.dumps({"resumes": rank_resumes(resumes)}))
        return

    if action == "export_pdf":
        resumes = payload.get("resumes", [])
        job_keywords = payload.get("jobKeywords", "")
        pdf_bytes = generate_pdf_report(resumes, job_keywords)
        print(json.dumps({"pdfBase64": base64.b64encode(pdf_bytes).decode("ascii")}))
        return

    print(json.dumps({"error": f"Unknown action: {action}"}))


if __name__ == "__main__":
    handle_cli()
