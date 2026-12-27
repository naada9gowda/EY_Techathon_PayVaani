from __future__ import annotations

import re
from datetime import date
from typing import Any


DATE_PATTERN = re.compile(r"\b(?:(?P<year>20\d{2})[-/](?P<month>0?[1-9]|1[0-2])[-/](?P<day>[0-2]?\d|3[01])|(?P<day_first>0?[1-9]|[12]\d|3[01])[-/](?P<month_first>0?[1-9]|1[0-2])[-/](?P<year_last>20\d{2}))\b")
DAY_PATTERN = re.compile(r"\b(\d{1,3})\s*(?:days?|दिन|दिनों|நாட்கள்?)\b", re.IGNORECASE)
INVOICE_NUMBER_PATTERN = re.compile(r"\binvoice(?:\s+(?:number|no\.?))?\s*[:#-]\s*([A-Za-z0-9/-]+)", re.IGNORECASE)
INVOICE_AMOUNT_PATTERN = re.compile(r"(?:invoice\s+(?:amount|value)|invoice total|total amount|₹|rs\.?)\s*(?:is|of|:|=)?\s*₹?\s*([0-9][0-9,]*(?:\.\d{1,2})?)", re.IGNORECASE)
PAID_AMOUNT_PATTERN = re.compile(r"(?:amount paid|paid so far|payment received|paid)\s*(?:is|of|:|=)?\s*₹?\s*([0-9][0-9,]*(?:\.\d{1,2})?)", re.IGNORECASE)


def extract_facts(text: str, language: str = "en-IN") -> dict[str, Any]:
    """Conservative pattern/keyword extraction; returned values require confirmation."""
    normalized = text.casefold()
    candidates: dict[str, Any] = {}

    if re.search(r"\b(micro|small)\b|सूक्ष्म|लघु|छोटा|छोटे|छोटी|சிறு|குறு", normalized):
        candidates["enterprise_size"] = "small" if re.search(r"\bsmall\b|लघु|छोटा|छोटे|छोटी|சிறு", normalized) else "micro"
    elif re.search(r"\bmedium\b|मध्यम|நடுத்தர", normalized):
        candidates["enterprise_size"] = "medium"

    activity_terms = {
        "manufacturer": r"manufactur\w*|निर्माता|उत्पादन|உற்பத்தியாளர்|தயாரிப்பாளர்",
        "service": r"service provider|services?|सेवा|சேவை",
        "trader": r"trader|trading|retail|wholesale|व्यापारी|व्यापार|வணிகர்|வியாபாரி|சில்லறை|மொத்தம்",
    }
    for activity, pattern in activity_terms.items():
        if re.search(pattern, normalized):
            candidates["activity"] = activity
            break

    if re.search(r"not registered|no udyam|udyam.*\bno\b|पंजीकरण नहीं|पंजीकृत नहीं|udyam.*nahi|udhyam.*nahi|பதிவு இல்லை|பதிவு செய்யவில்லை|udyam.*இல்லை", normalized):
        candidates["udyam_registered"] = False
    elif re.search(r"udyam.*(registered|yes|hai|registration.*है)|registered.*udyam|उद्यम.*(पंजीकृत|पंजीकरण हो गया|पंजीकरण है)|உதயம்.*பதிவு|உதயம்.*பதிவு செய்யப்பட்டது", normalized):
        candidates["udyam_registered"] = True

    if re.search(r"no written agreement|without (?:a )?written|written agreement.*nahi|likhit samjhauta.*nahi|कोई लिखित समझौता नहीं|लिखित समझौता नहीं|எழுத்துப்பூர்வ ஒப்பந்தம் இல்லை|எழுத்துப்பூர்வ ஒப்பந்தம்.*இல்லை|agreement.*இல்லை", normalized):
        candidates["written_agreement"] = False
    elif re.search(r"written agreement|written term|agreement.*hai|लिखित समझौता|लिखित.*agreement|agreement.*लिखित|எழுத்துப்பூர்வ ஒப்பந்தம்", normalized):
        candidates["written_agreement"] = True
        day_match = DAY_PATTERN.search(normalized)
        if day_match:
            candidates["agreed_days"] = int(day_match.group(1))

    if re.search(r"defective|damaged|quality dispute|दोषपूर्ण|खराब माल|माल खराब|குறைபாட|சேதமடைந்த", normalized):
        candidates["buyer_dispute"] = text.strip()[:300]
    if re.search(r"delivery proof|proof of delivery|डिलीवरी प्रमाण|விநியோகச் சான்று", normalized):
        candidates["proof_of_delivery"] = not bool(re.search(r"no |missing|नहीं|இல்லை", normalized))

    invoice_number = INVOICE_NUMBER_PATTERN.search(text)
    if invoice_number:
        candidates["invoice_number"] = invoice_number.group(1)
    invoice_amount = INVOICE_AMOUNT_PATTERN.search(normalized)
    if invoice_amount:
        candidates["invoice_amount"] = invoice_amount.group(1).replace(",", "")
    paid_amount = PAID_AMOUNT_PATTERN.search(normalized)
    if paid_amount:
        candidates["amount_paid"] = paid_amount.group(1).replace(",", "")

    explicit_names = {
        "supplier_name": r"(?:\bsupplier name\b|आपूर्तिकर्ता का नाम|வழங்குநர் பெயர்)\s*[:：]?\s*([^,;\n.]+)",
        "buyer_name": r"(?:\bbuyer name\b|खरीदार का नाम|வாங்குபவர் பெயர்)\s*[:：]?\s*([^,;\n.]+)",
    }
    for field, pattern in explicit_names.items():
        name = re.search(pattern, text, re.IGNORECASE)
        if name:
            candidates[field] = name.group(1).strip()[:160]

    dates_by_field: dict[str, set[str]] = {}
    for date_match in DATE_PATTERN.finditer(normalized):
        try:
            year = date_match.group("year") or date_match.group("year_last")
            month = date_match.group("month") or date_match.group("month_first")
            day = date_match.group("day") or date_match.group("day_first")
            matched = date(int(year), int(month), int(day)).isoformat()
        except ValueError:
            continue
        context = normalized[max(0, date_match.start() - 48):date_match.end() + 4]
        if re.search(r"acceptance|accepted|accept(?:ed)? date|स्वीकृति|स्वीकार|accept.*किया|ஏற்றுக்கொள்ள|ஏற்றுக் கொண்ட", context):
            field = "acceptance_date"
        elif re.search(r"supply|supplied|delivery|आपूर्ति|வழங்கிய|விநியோக", context):
            field = "supply_date"
        elif re.search(r"udyam|registration|registered|पंजीकरण|पंजीकृत|பதிவு|உதயம்", context):
            field = "udyam_registration_date"
        elif re.search(r"invoice|बिल|விலைப்பட்டியல்", context):
            field = "invoice_date"
        else:
            continue
        dates_by_field.setdefault(field, set()).add(matched)

    for field, values in dates_by_field.items():
        if len(values) == 1:
            candidates[field] = next(iter(values))

    return candidates