# PayVaani

A voice-first, offline prototype for one journey: preparing a fictional micro or small enterprise's delayed-payment readiness pack for MSME ODR / MSEFC review. This is not legal advice and does not submit anything, contact a buyer, take payment or predict an outcome. Every generated draft is labelled **MOCK - NOT SUBMITTED**.

## Project Tree

```text
PayVaani/
├── backend/
│   ├── app/
│   │   ├── documents.py
│   │   ├── explanations.py
│   │   ├── extraction.py
│   │   ├── main.py
│   │   ├── rules.py
│   │   └── storage.py
│   ├── data/
│   │   ├── rules.json
│   │   ├── bank_rate.example.json
│   │   ├── sources/
│   │   └── payvaani.sqlite3   (created at runtime)
│   ├── tests/
│   ├── evaluate.py
│   └── requirements.txt
└── frontend/
    ├── src/
    ├── index.html
    ├── package.json
    ├── tsconfig*.json
    └── vite.config.ts
```

## Requirements

- Python 3.11
- Node.js 20 or newer and npm
- Tesseract OCR is optional. If it is missing or lacks language data, PDF/image intake reports that and offers manual entry.

## Run on Windows

Open two PowerShell terminals from the project root.

Backend terminal:

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL printed by npm, normally `http://localhost:5173`. The API health check is `http://localhost:8000/api/health` and the interactive API schema is `http://localhost:8000/docs`.

## Run on macOS

Backend terminal:

```bash
cd backend
python3.11 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
./.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal:

```bash
cd frontend
npm install
npm run dev
```

## Run on Linux

Backend terminal:

```bash
cd backend
python3.11 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
./.venv/bin/python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend terminal:

```bash
cd frontend
npm install
npm run dev
```

## Tests and Evaluation

From `backend/`:

```bash
python -m pytest -q
python evaluate.py
```

The evaluation runner executes 30 labelled offline cases. It reports path and escalation accuracy, mean/p95 evaluation time, failures, offline API cost, a paid-service cost formula, and a simple baseline. Its labels are a small synthetic test set, not evidence of production or real-world accuracy. The keyword baseline is English-only, source-unaware, and does not model document confirmation or audit workflow.

## Speech and Documents

The browser Web Speech API handles speech input and speech playback in `en-IN`, `hi-IN` and `ta-IN` where the browser supports those voices. Speech recognition availability varies by browser; typed input remains available. Pattern extraction is offline and conservative. It proposes facts but does not apply them until the user confirms.

PDF text is read with `pdfplumber`. Scanned PDF pages and image files use `pytesseract`. On Windows, install Tesseract OCR and add its installation directory (commonly `C:\Program Files\Tesseract-OCR`) to PATH. On macOS use `brew install tesseract tesseract-lang`. On Debian/Ubuntu use `sudo apt install tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-tam`. The application never stores uploaded file bytes.

## Safety, Sources and Configuration

- Use fictional values only. The UI and API do not request Aadhaar, PAN or bank details; API fact fields are allow-listed.
- The deterministic rules engine owns all pathway decisions. `PAYVAANI_LLM_ADAPTER=module:function` may opt into wording-only explanations; the adapter cannot set labels or select a route. No LLM adapter or paid key is included.
- The RBI bank rate is intentionally unset. Do not configure it from memory. Only set `PAYVAANI_BANK_RATE_CONFIG` to a JSON file containing a verified `annual_rate_percent`, `as_of` date and `source_url`; otherwise the app shows no interest estimate.
- CORS permits `http://localhost:5173` and `http://127.0.0.1:5173` by default. Override with comma-separated `PAYVAANI_CORS_ORIGINS` values if needed.
- Source records in `backend/data/sources/` link to the specified official PDFs and include retrieval dates. The PDF content could not be extracted during this build, so no passage is represented as verified; the interface marks these records **UNVERIFIED**. Verify and add exact short excerpts from the official documents before relying on any rule.
- Check the 2026 amendment to the MSMED Act before relying on this prototype.
- The app prepares a mock readiness pack only. It never submits to the MSME ODR portal, contacts a buyer or claims that an approval has been granted.
