"""Reads an uploaded evidence file into text. Pure apart from the optional AI call.

Supported: PDF (text layer read with pypdf; scanned PDFs read by Claude when AI mode is on),
photos and scans (PNG, JPEG, WEBP: read by Claude when AI mode is on), and text / CSV files.
The file type is decided from the file's first bytes, not from its name.
"""
import hashlib
from io import BytesIO

MAX_BYTES = 5_000_000
MIN_PDF_TEXT = 30  # fewer readable characters than this means a scanned PDF


class UnsupportedFile(ValueError):
    pass


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def sniff(raw: bytes) -> str:
    """The real content type of the file, from its first bytes."""
    if raw.startswith(b"%PDF"):
        return "application/pdf"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    try:
        raw.decode("utf-8")
        return "text/plain"
    except UnicodeDecodeError:
        raise UnsupportedFile("Use a PDF, a photo (PNG, JPEG, WEBP) or a text / CSV file.") from None


def pdf_text(raw: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(raw))
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        txt = (page.extract_text() or "").strip()
        if txt:
            pages.append(f"[Page {i}]\n{txt}")
    return "\n\n".join(pages)


def read(raw: bytes, ai_on: bool, transcribe=None) -> dict:
    """Returns {content_type, text, text_source, needs_ai}. `transcribe(raw, media_type)` reads scans."""
    if not raw:
        raise UnsupportedFile("The file is empty.")
    if len(raw) > MAX_BYTES:
        raise UnsupportedFile("File too large (max 5 MB). Split it or reduce the scan resolution.")
    ctype = sniff(raw)
    if ctype == "text/plain":
        return {"content_type": ctype, "text": raw.decode("utf-8"), "text_source": "plain", "needs_ai": False}
    if ctype == "application/pdf":
        try:
            text = pdf_text(raw)
        except Exception:  # damaged or encrypted PDF: treat like a scan
            text = ""
        if len(text.strip()) >= MIN_PDF_TEXT:
            return {"content_type": ctype, "text": text, "text_source": "pdf_text", "needs_ai": False}
    # Scanned PDF or photo: only the AI can read it
    if ai_on and transcribe is not None:
        return {"content_type": ctype, "text": transcribe(raw, ctype), "text_source": "ai_ocr", "needs_ai": False}
    return {"content_type": ctype, "text": "", "text_source": "none", "needs_ai": True}
