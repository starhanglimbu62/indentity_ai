# Production Tesseract OCR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install and integrate real Tesseract OCR for identity document images while preserving safe mock and text fallbacks.

**Architecture:** Add Tesseract and Pillow as runtime dependencies, install the system OCR binary and Poppler utilities, then improve the existing OCR provider with dependency/configuration checks, timeout-bounded image/PDF processing, and field extraction confidence. Keep document_text and mock providers available and keep validation as the final fail-safe gate.

**Tech Stack:** Django, Python 3.12, Tesseract OCR, Pillow, pytesseract, Poppler/pdftotext, Django TestCase

**Spec:** User request dated 2026-12-10 and the existing V5 OCR implementation under apps/identity/services/ocr.py

## Global Constraints

- Never auto-pass unreadable scans; required name, NID, DOB, and confidence threshold remain mandatory.
- Preserve `mock` and `document_text` provider behavior.
- Unknown providers safely fall back to `mock`.
- Do not delete or revert unrelated workspace changes.
- Record provider/runtime failures through existing document failure and audit flows.

## Review Focus

- A missing Tesseract binary or Python package must return low confidence and never fake-verify.
- A corrupt image must fall back safely without crashing the request.
- Rotated or high-resolution images must be normalized before OCR.
- PDFs with embedded text and scanned PDFs must be handled correctly.
- OCR text with one or more missing fields must remain below validation threshold.

---

### Task 1: Add a real OCR integration test

**Files:**
- Modify: `apps/identity/tests.py`

- [x] **Step 1: Add a test that creates a real text image and expects Tesseract to extract Name, NID, DOB, and address.**
- [x] **Step 2: Run the single test and verify that it fails before implementation because the real OCR stack is unavailable.**
- [x] **Step 3: Implement no production code beyond the test setup.**

### Task 2: Install and pin the OCR runtime

**Files:**
- Modify: `requirements.txt`
- Modify: `.env.example`

- [x] **Step 1: Add `Pillow`, `pytesseract`, and `pdf2image` runtime dependencies with pinned compatible versions.**
- [x] **Step 2: Install the dependencies in `env/` and install `tesseract-ocr` plus Poppler system packages.**
- [x] **Step 3: Re-run the real OCR test and confirm Tesseract can extract the generated identity fields.**

### Task 3: Harden Tesseract and image/PDF processing

**Files:**
- Modify: `apps/identity/services/ocr.py`
- Modify: `apps/identity/services/preprocessing.py`
- Modify: `apps/identity/services/__init__.py`

- [x] **Step 1: Add provider readiness checks for required Python modules and the Tesseract binary.**
- [x] **Step 2: Preprocess images with bounded resize, EXIF correction, grayscale/contrast, and safe temporary output cleanup.**
- [x] **Step 3: Support embedded-text PDFs and scanned-PDF rastering with timeout and size limits.**
- [x] **Step 4: Verify real OCR, unreadable scans, PDF text, mock fallback, and unknown-provider fallback tests pass.**

### Task 4: Production verification

**Files:**
- Modify: `README.md` only if deployment setup needs documentation.

- [x] **Step 1: Run the complete identity test module.**
- [x] **Step 2: Run the complete Django test suite.**
- [x] **Step 3: Run Django deployment/system checks and report exact runtime dependencies installed.**
