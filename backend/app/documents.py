from __future__ import annotations

from io import BytesIO
from typing import Any

from .extraction import extract_facts


def extract_document(filename: str, content: bytes, language: str) -> dict[str, Any]:
    """Extract text from a PDF/image in memory; never stores the uploaded file."""
    suffix = filename.rsplit(".", 1)[-1].casefold() if "." in filename else ""
    if suffix not in {"pdf", "png", "jpg", "jpeg", "tif", "tiff", "webp"}:
        return {"status": "unsupported", "text": "", "candidates": {}, "manual_entry_required": True, "message": "Upload a PDF or image; manual entry is available."}

    extracted_text = ""
    messages: list[str] = []
    if suffix == "pdf":
        try:
            import pdfplumber
            with pdfplumber.open(BytesIO(content)) as pdf:
                extracted_text = "\n".join(page.extract_text() or "" for page in pdf.pages)
        except Exception as error:
            messages.append(f"PDF text extraction was unavailable: {type(error).__name__}.")

    if not extracted_text.strip():
        try:
            import pytesseract
            from PIL import Image
            try:
                pytesseract.get_tesseract_version()
            except Exception:
                return {"status": "manual_entry", "text": "", "candidates": {}, "manual_entry_required": True, "message": "Tesseract is not installed or is not on PATH. Enter the details manually."}
            if suffix == "pdf":
                import pdfplumber
                with pdfplumber.open(BytesIO(content)) as pdf:
                    extracted_text = "\n".join(pytesseract.image_to_string(page.to_image(resolution=200).original, lang="eng+hin+tam") for page in pdf.pages[:8])
            else:
                extracted_text = pytesseract.image_to_string(Image.open(BytesIO(content)), lang="eng+hin+tam")
        except Exception as error:
            messages.append(f"OCR is unavailable: {type(error).__name__}.")

    candidates = extract_facts(extracted_text, language) if extracted_text.strip() else {}
    manual = not bool(extracted_text.strip())
    return {
        "status": "extracted" if not manual else "manual_entry",
        "text": extracted_text[:12000],
        "candidates": candidates,
        "manual_entry_required": manual,
        "message": "Review and confirm every extracted value before it changes the case." if not manual else "No text could be extracted. Enter details manually. " + " ".join(messages),
    }