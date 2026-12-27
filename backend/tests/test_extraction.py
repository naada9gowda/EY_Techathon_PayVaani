from app.extraction import extract_facts


def test_extracts_english_written_days_without_deciding():
    assert extract_facts("We have a written agreement for 30 days") == {"written_agreement": True, "agreed_days": 30}


def test_extracts_hindi_trader_and_dispute():
    result = extract_facts("हम छोटे व्यापारी हैं, माल खराब था")
    assert result["enterprise_size"] == "small"
    assert result["activity"] == "trader"
    assert result["buyer_dispute"]


def test_extracts_tamil_service_and_no_written_agreement():
    result = extract_facts("நாங்கள் சேவை நிறுவனம், எழுத்துப்பூர்வ ஒப்பந்தம் இல்லை")
    assert result["activity"] == "service"
    assert result["written_agreement"] is False


def test_extracts_labelled_invoice_values_and_multiple_contextual_dates():
    result = extract_facts("Invoice no: PV-17 amount ₹12,500 invoice date 2024-01-10; acceptance date 2024-01-15")
    assert result["invoice_number"] == "PV-17"
    assert result["invoice_amount"] == "12500"
    assert result["invoice_date"] == "2024-01-10"
    assert result["acceptance_date"] == "2024-01-15"


def test_ignores_impossible_date_but_extracts_other_facts():
    result = extract_facts("Written agreement for 30 days, acceptance date 2024-02-31")
    assert result["written_agreement"] is True
    assert result["agreed_days"] == 30
    assert "acceptance_date" not in result


def test_extracts_hinglish_supplier_and_buyer_facts():
    result = extract_facts("मैं छोटा manufacturer हूं, Udyam registration है, लिखित agreement 30 days का है")
    assert result["enterprise_size"] == "small"
    assert result["activity"] == "manufacturer"
    assert result["udyam_registered"] is True
    assert result["written_agreement"] is True
    assert result["agreed_days"] == 30


def test_extracts_tamil_negative_and_indian_day_first_date():
    result = extract_facts("எங்களிடம் எழுத்துப்பூர்வ ஒப்பந்தம் இல்லை; ஏற்றுக்கொள்ளப்பட்ட தேதி 05/01/2024")
    assert result["written_agreement"] is False
    assert result["acceptance_date"] == "2024-01-05"


def test_extracts_hindi_labeled_parties_and_registration_status():
    result = extract_facts("आपूर्तिकर्ता का नाम: कावेरी वर्क्स, खरीदार का नाम: सूर्या ट्रेडर्स, उद्यम पंजीकृत")
    assert result["supplier_name"] == "कावेरी वर्क्स"
    assert result["buyer_name"] == "सूर्या ट्रेडर्स"
    assert result["udyam_registered"] is True