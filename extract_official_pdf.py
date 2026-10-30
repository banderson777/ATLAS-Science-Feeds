"""Run with the bundled Windows Python to use its native PDF dependencies."""
import json,sys
from pypdf import PdfReader
print(json.dumps([p.extract_text(extraction_mode='layout') for p in PdfReader(sys.argv[1]).pages],ensure_ascii=True))
