"""Text extraction and chunking for knowledge-base documents."""
from __future__ import annotations

import io
import re

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".csv"}


class ExtractionError(ValueError):
    pass


def extract_text(filename: str, data: bytes) -> str:
    ext = ("." + filename.rsplit(".", 1)[-1].lower()) if "." in filename else ""
    if ext not in SUPPORTED_EXTENSIONS:
        raise ExtractionError(f"Unsupported file type '{ext}'. Use PDF, DOCX, TXT, MD or CSV.")

    if ext == ".pdf":
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(data))
            pages = [(page.extract_text() or "") for page in reader.pages]
        except Exception as exc:  # noqa: BLE001
            raise ExtractionError(f"Could not read the PDF: {exc}") from exc
        text = "\n\n".join(f"[Page {i + 1}]\n{p}" for i, p in enumerate(pages) if p.strip())
    elif ext == ".docx":
        from docx import Document

        try:
            doc = Document(io.BytesIO(data))
        except Exception as exc:  # noqa: BLE001
            raise ExtractionError(f"Could not read the Word file: {exc}") from exc
        text = "\n".join(p.text for p in doc.paragraphs)
    else:
        text = data.decode("utf-8", errors="replace")

    text = text.replace("\x00", "")
    if not text.strip():
        raise ExtractionError("No text could be extracted (scanned PDFs need OCR first).")
    return text


def chunk_text(text: str, chunk_size: int = 1000, overlap: int = 150) -> list[str]:
    """Split text into ~chunk_size character chunks on paragraph/sentence boundaries, with overlap."""
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        return []

    # Break into sentence-ish units, keeping paragraph breaks.
    units: list[str] = []
    for para in text.split("\n\n"):
        para = para.strip()
        if not para:
            continue
        sentences = re.split(r"(?<=[.!?।])\s+", para)
        for s in sentences:
            while len(s) > chunk_size:  # very long sentence: hard split
                units.append(s[:chunk_size])
                s = s[chunk_size - overlap :]
            if s:
                units.append(s)
        units.append("\n")

    chunks: list[str] = []
    current = ""
    for unit in units:
        sep = "" if unit == "\n" or not current else " "
        if len(current) + len(sep) + len(unit) > chunk_size and current.strip():
            chunks.append(current.strip())
            tail = current[-overlap:] if overlap else ""
            # start the overlap on a word boundary
            tail = tail[tail.find(" ") + 1 :] if " " in tail else tail
            current = tail + " " + unit if unit != "\n" else tail
        else:
            current += sep + unit if unit != "\n" else "\n"
    if current.strip():
        chunks.append(current.strip())
    return chunks
