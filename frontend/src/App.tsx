import React, { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowDownToLine, AudioLines, BarChart3, BookOpen, Check, ChevronDown, CircleAlert,
  ClipboardCheck, FileCheck2, FileText, Headphones, History, Info, Mic, MicOff,
  RotateCcw, ShieldCheck, Upload, Volume2, X,
} from 'lucide-react'
import { api, downloadFile, type CaseRecord, type Evaluation, type Facts, type Language, type Origin, type Requirement } from './api'

type View = 'case' | 'checklist' | 'pack' | 'drafts' | 'audit' | 'sources' | 'evaluation'
type RecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionConstructor = new () => RecognitionLike
declare global {
  interface Window {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
}

const languageNames: Record<Language, string> = { 'en-IN': 'English · India', 'hi-IN': 'हिन्दी · भारत', 'ta-IN': 'தமிழ் · இந்தியா' }
const ACTIVE_CASE_KEY = 'payvaani.activeCaseId'
const LANGUAGE_KEY = 'payvaani.language'

function getSavedLanguage(): Language {
  if (typeof window === 'undefined') return 'en-IN'
  const saved = window.localStorage.getItem(LANGUAGE_KEY)
  return saved === 'hi-IN' || saved === 'ta-IN' ? saved : 'en-IN'
}
type LocaleText = {
  language: string; nav: Record<View, string>; titles: Record<View, string>; brandContext: string;
  fictionalProfile: string; readAloud: string; reevaluate: string; currentPath: string; dueDate: string;
  interest: string; readiness: string; nextQuestion: string; reviewFacts: string; speakPlaceholder: string;
  send: string; addDocument: string; confirmExtracted: string; reviewBeforeApply: string; documentValues: string;
  valuesHeard: string; discard: string; confirmSelected: string; caseProfile: string; factsHeading: string;
  saveFacts: string; privacy: string; rules: string; why: string; unverified: string; amendment: string;
  noValues: string; proposalNotice: string; confirmedNotice: string; languageSaved: string;
  whatChanged: string; factsChanged: string; pathLabel: string; unresolved: string;
  fields: Record<string, string>; questions: Record<string, string>; options: Record<string, string>;
  paths: { prepare: string; unresolved: string; notApplicable: string; conditional: string };
  requirements: Record<string, { summary: string; explanation: string }>;
  statuses: Record<Requirement['label'], string>;
}

const localeText: Record<Language, LocaleText> = {
  'en-IN': {
    language: 'Language', brandContext: 'MSME ODR · delayed payment', fictionalProfile: 'Fictional case profile', readAloud: 'Read aloud', reevaluate: 'Re-evaluate', currentPath: 'CURRENT PATH', dueDate: 'DUE DATE', interest: 'INTEREST ESTIMATE', readiness: 'Readiness only · no outcome prediction', nextQuestion: 'NEXT QUESTION', reviewFacts: 'Review the recorded facts and evidence.', speakPlaceholder: 'Speak or type a fact...', send: 'Send', addDocument: 'Add PDF / image', confirmExtracted: 'Extracted values need your confirmation', reviewBeforeApply: 'REVIEW BEFORE APPLYING', documentValues: 'Document values found', valuesHeard: 'Values heard', discard: 'Discard', confirmSelected: 'Confirm selected values', caseProfile: 'CASE PROFILE', factsHeading: 'Business and transaction facts', saveFacts: 'Save confirmed facts', privacy: 'Only the fields above are collected. Never enter Aadhaar, PAN or bank details.', rules: 'RULES ENGINE · v1.0.0', why: 'Why this result?', unverified: 'SOURCE TEXT UNVERIFIED', amendment: 'Check whether the 2026 amendment changes any cited requirement before relying on this prototype.', noValues: 'No values were confidently extracted. Enter them in the form below.', proposalNotice: 'Review each proposed value. Nothing has been changed yet.', confirmedNotice: 'Confirmed values saved. The case was re-evaluated.', languageSaved: 'Language preference saved for this case.', whatChanged: 'What changed?', factsChanged: 'Facts', pathLabel: 'Path', unresolved: 'Unresolved',
    nav: { case: 'Case facts', checklist: 'Evidence checklist', pack: 'Decision pack', drafts: 'Mock drafts', audit: 'Audit history', sources: 'Official sources', evaluation: 'Evaluation' },
    titles: { case: 'Delayed-payment case', checklist: 'Evidence map', pack: 'Readiness decision pack', drafts: 'Drafts for review', audit: 'Change history', sources: 'Official sources', evaluation: 'Evaluation dashboard' },
    fields: { supplier_name: 'Supplier name · fictional', enterprise_size: 'Enterprise size', activity: 'Business activity', udyam_registered: 'Udyam registered', udyam_registration_date: 'Udyam registration date', buyer_name: 'Buyer name · fictional', supply_date: 'Supply date', acceptance_date: 'Acceptance date', invoice_number: 'Invoice number', invoice_date: 'Invoice date', invoice_amount: 'Invoice amount · ₹', written_agreement: 'Written payment agreement', agreed_days: 'Agreed days', amount_paid: 'Amount paid · ₹', proof_of_delivery: 'Proof of delivery', buyer_dispute: 'Buyer dispute stated' },
    questions: { supplier_name: 'What fictional name should be used for the supplier?', buyer_name: 'What fictional name should be used for the buyer?', enterprise_size: 'Is the enterprise micro, small or medium?', activity: 'Is the supplier a manufacturer, service provider or trader?', udyam_registered: 'Does the supplier have Udyam registration?', udyam_registration_date: 'What is the Udyam registration date?', supply_date: 'When were the goods or services supplied?', acceptance_date: 'When did the buyer accept the goods or services?', written_agreement: 'Was there a written payment agreement?', agreed_days: 'How many days does the written payment term allow?', invoice: 'What are the invoice number, date and amount?', proof_of_delivery: 'Do you have proof of delivery?', human_review: 'This case needs human or official clarification before a route can be assessed.' },
    options: { micro: 'Micro', small: 'Small', medium: 'Medium', manufacturer: 'Manufacturer', service: 'Service provider', trader: 'Trader', yes: 'Yes', no: 'No', unconfirmed: 'Not confirmed', choose: 'Choose...' },
    paths: { prepare: 'Prepare a delayed-payment reference pack for MSME ODR / MSEFC review', unresolved: 'Human or official clarification required', notApplicable: 'This route is not applicable based on the stated facts', conditional: 'Conditional: complete prerequisites before pathway assessment' },
    requirements: {},
    statuses: { applicable: 'Applicable', conditional: 'Conditional', not_applicable: 'Not applicable', unresolved: 'Unresolved' },
  },
  'hi-IN': {
    language: 'भाषा', brandContext: 'एमएसएमई ओडीआर · विलंबित भुगतान', fictionalProfile: 'काल्पनिक केस प्रोफ़ाइल', readAloud: 'ज़ोर से सुनें', reevaluate: 'फिर से जाँचें', currentPath: 'वर्तमान मार्ग', dueDate: 'देय तिथि', interest: 'ब्याज अनुमान', readiness: 'केवल तैयारी जाँच · परिणाम की भविष्यवाणी नहीं', nextQuestion: 'अगला प्रश्न', reviewFacts: 'दर्ज तथ्यों और साक्ष्यों की समीक्षा करें।', speakPlaceholder: 'तथ्य बोलें या लिखें...', send: 'भेजें', addDocument: 'PDF / छवि जोड़ें', confirmExtracted: 'निकाले गए मानों की पुष्टि करें', reviewBeforeApply: 'लागू करने से पहले समीक्षा करें', documentValues: 'दस्तावेज़ से मिले मान', valuesHeard: 'सुने गए मान', discard: 'हटाएँ', confirmSelected: 'चुने गए मानों की पुष्टि करें', caseProfile: 'केस प्रोफ़ाइल', factsHeading: 'व्यवसाय और लेन-देन के तथ्य', saveFacts: 'पुष्ट तथ्य सहेजें', privacy: 'केवल ऊपर दिए गए तथ्य लें। आधार, पैन या बैंक विवरण न डालें।', rules: 'नियम इंजन · v1.0.0', why: 'यह परिणाम क्यों?', unverified: 'स्रोत पाठ अप्रमाणित', amendment: 'इस प्रोटोटाइप पर भरोसा करने से पहले जाँचें कि 2026 का संशोधन नियम बदलता है या नहीं।', noValues: 'कोई मान भरोसे के साथ नहीं निकला। नीचे फ़ॉर्म में दर्ज करें।', proposalNotice: 'हर सुझाए गए मान की समीक्षा करें। अभी केस में कुछ नहीं बदला है।', confirmedNotice: 'पुष्ट मान सहेजे गए। केस का फिर से मूल्यांकन हुआ।', languageSaved: 'इस केस की भाषा सहेजी गई।', whatChanged: 'क्या बदला?', factsChanged: 'तथ्य', pathLabel: 'मार्ग', unresolved: 'अनिर्णीत',
    nav: { case: 'केस के तथ्य', checklist: 'साक्ष्य सूची', pack: 'निर्णय पैक', drafts: 'मॉक ड्राफ़्ट', audit: 'ऑडिट इतिहास', sources: 'आधिकारिक स्रोत', evaluation: 'मूल्यांकन' },
    titles: { case: 'विलंबित भुगतान केस', checklist: 'साक्ष्य मानचित्र', pack: 'तैयारी निर्णय पैक', drafts: 'समीक्षा के लिए ड्राफ़्ट', audit: 'बदलाव इतिहास', sources: 'आधिकारिक स्रोत', evaluation: 'मूल्यांकन डैशबोर्ड' },
    fields: { supplier_name: 'आपूर्तिकर्ता का नाम · काल्पनिक', enterprise_size: 'उद्यम का आकार', activity: 'व्यवसाय गतिविधि', udyam_registered: 'उद्यम पंजीकृत', udyam_registration_date: 'उद्यम पंजीकरण तिथि', buyer_name: 'खरीदार का नाम · काल्पनिक', supply_date: 'आपूर्ति तिथि', acceptance_date: 'स्वीकृति तिथि', invoice_number: 'इनवॉइस नंबर', invoice_date: 'इनवॉइस तिथि', invoice_amount: 'इनवॉइस राशि · ₹', written_agreement: 'लिखित भुगतान समझौता', agreed_days: 'सहमत दिन', amount_paid: 'भुगतान की गई राशि · ₹', proof_of_delivery: 'डिलीवरी का प्रमाण', buyer_dispute: 'खरीदार का विवाद' },
    questions: { supplier_name: 'आपूर्तिकर्ता के लिए कौन-सा काल्पनिक नाम रखें?', buyer_name: 'खरीदार के लिए कौन-सा काल्पनिक नाम रखें?', enterprise_size: 'उद्यम सूक्ष्म, लघु या मध्यम है?', activity: 'आपूर्तिकर्ता निर्माता, सेवा प्रदाता या व्यापारी है?', udyam_registered: 'क्या आपूर्तिकर्ता का उद्यम पंजीकरण है?', udyam_registration_date: 'उद्यम पंजीकरण की तारीख क्या है?', supply_date: 'माल या सेवा कब दी गई?', acceptance_date: 'खरीदार ने माल या सेवा कब स्वीकार की?', written_agreement: 'क्या भुगतान का लिखित समझौता था?', agreed_days: 'लिखित भुगतान अवधि कितने दिनों की है?', invoice: 'इनवॉइस नंबर, तारीख और राशि क्या है?', proof_of_delivery: 'क्या डिलीवरी का प्रमाण उपलब्ध है?', human_review: 'मार्ग तय करने से पहले इस केस में मानवीय या आधिकारिक स्पष्टीकरण चाहिए।' },
    options: { micro: 'सूक्ष्म', small: 'लघु', medium: 'मध्यम', manufacturer: 'निर्माता', service: 'सेवा प्रदाता', trader: 'व्यापारी', yes: 'हाँ', no: 'नहीं', unconfirmed: 'पुष्टि नहीं', choose: 'चुनें...' },
    paths: { prepare: 'MSME ODR / MSEFC समीक्षा के लिए विलंबित भुगतान संदर्भ पैक तैयार करें', unresolved: 'मानवीय या आधिकारिक स्पष्टीकरण आवश्यक है', notApplicable: 'दिए गए तथ्यों के आधार पर यह मार्ग लागू नहीं है', conditional: 'सशर्त: मार्ग तय करने से पहले आवश्यक तथ्य पूरे करें' },
    requirements: {
      'supplier-size': { summary: 'इस मार्ग के लिए आपूर्तिकर्ता सूक्ष्म या लघु उद्यम होना चाहिए।', explanation: 'दर्ज उद्यम आकार की आधिकारिक प्रमाण से पुष्टि करें।' },
      'trader-exclusion': { summary: 'खुदरा और थोक व्यापारी इस विलंबित भुगतान मार्ग में शामिल नहीं हैं।', explanation: 'व्यापार गतिविधि होने पर यह मार्ग लागू नहीं होता।' },
      'udyam-prerequisite': { summary: 'उद्यम पंजीकरण इस मार्ग की पूर्वशर्त है।', explanation: 'पंजीकरण की स्थिति और तारीख की पुष्टि करें।' },
      'registration-after-supply': { summary: 'आपूर्ति के बाद पंजीकरण की तारीख पर आधिकारिक स्पष्टीकरण चाहिए।', explanation: 'इस अस्पष्टता का स्वचालित निर्णय नहीं किया जाता।' },
      'payment-period': { summary: 'लिखित अवधि लागू होगी, अधिकतम 45 दिन; लिखित समझौता न हो तो स्वीकृति से 15 दिन।', explanation: 'देय तिथि स्वीकृति और पुष्ट भुगतान शर्तों से तय होती है।' },
      interest: { summary: 'ब्याज मासिक चक्रवृद्धि आधार पर RBI बैंक दर के तीन गुना से जुड़ा है।', explanation: 'दिनांकित और स्रोत-सहित RBI दर न होने पर अनुमान नहीं दिखाया जाता।' },
      dispute: { summary: 'विवादित माल, तारीख या राशि का स्वतः निर्णय नहीं किया जाता।', explanation: 'विवाद को मानवीय या आधिकारिक समीक्षा के लिए आगे भेजें।' },
      evidence: { summary: 'मॉक ड्राफ्ट के लिए इनवॉइस और डिलीवरी प्रमाण आवश्यक हैं।', explanation: 'इनवॉइस या डिलीवरी प्रमाण अधूरा हो तो ड्राफ्ट अधूरा रहेगा।' },
    },
    statuses: { applicable: 'लागू', conditional: 'सशर्त', not_applicable: 'लागू नहीं', unresolved: 'अनिर्णीत' },
  },
  'ta-IN': {
    language: 'மொழி', brandContext: 'எம்எஸ்எம்இ ஓடிஆர் · தாமதமான பணம்', fictionalProfile: 'கற்பனை வழக்கு விவரம்', readAloud: 'வாசித்துக் கேளுங்கள்', reevaluate: 'மீண்டும் மதிப்பிடு', currentPath: 'தற்போதைய வழி', dueDate: 'செலுத்த வேண்டிய தேதி', interest: 'வட்டி மதிப்பீடு', readiness: 'தயார்நிலை மட்டும் · முடிவு கணிப்பு இல்லை', nextQuestion: 'அடுத்த கேள்வி', reviewFacts: 'பதிவு செய்யப்பட்ட விவரங்களையும் சான்றுகளையும் சரிபார்க்கவும்.', speakPlaceholder: 'விவரத்தைப் பேசவும் அல்லது எழுதவும்...', send: 'அனுப்பு', addDocument: 'PDF / படத்தைச் சேர்', confirmExtracted: 'பிரித்தெடுத்த விவரங்களை உறுதிப்படுத்தவும்', reviewBeforeApply: 'பயன்படுத்தும் முன் சரிபார்க்கவும்', documentValues: 'ஆவணத்தில் கிடைத்த விவரங்கள்', valuesHeard: 'கேட்டறிந்த விவரங்கள்', discard: 'நீக்கு', confirmSelected: 'தேர்ந்த விவரங்களை உறுதிப்படுத்து', caseProfile: 'வழக்கு விவரம்', factsHeading: 'நிறுவனம் மற்றும் பரிவர்த்தனை விவரங்கள்', saveFacts: 'உறுதிப்படுத்திய விவரங்களைச் சேமி', privacy: 'மேலே உள்ள விவரங்களை மட்டும் சேகரிக்கிறோம். ஆதார், PAN அல்லது வங்கி விவரங்களை உள்ளிட வேண்டாம்.', rules: 'விதி இயந்திரம் · v1.0.0', why: 'இந்த முடிவு ஏன்?', unverified: 'ஆதார உரை சரிபார்க்கப்படவில்லை', amendment: 'இந்த முன்மாதிரியை நம்புவதற்கு முன் 2026 திருத்தம் விதிகளை மாற்றுகிறதா எனச் சரிபார்க்கவும்.', noValues: 'நம்பகமாக எந்த விவரமும் பிரித்தெடுக்கப்படவில்லை. கீழே உள்ள படிவத்தில் உள்ளிடவும்.', proposalNotice: 'ஒவ்வொரு பரிந்துரைக்கப்பட்ட விவரத்தையும் சரிபார்க்கவும். இன்னும் வழக்கில் எதுவும் மாற்றப்படவில்லை.', confirmedNotice: 'உறுதிப்படுத்திய விவரங்கள் சேமிக்கப்பட்டன. வழக்கு மீண்டும் மதிப்பிடப்பட்டது.', languageSaved: 'இந்த வழக்கிற்கான மொழி விருப்பம் சேமிக்கப்பட்டது.', whatChanged: 'என்ன மாறியது?', factsChanged: 'விவரங்கள்', pathLabel: 'வழி', unresolved: 'தீர்மானிக்கப்படவில்லை',
    nav: { case: 'வழக்கு விவரங்கள்', checklist: 'சான்றுப் பட்டியல்', pack: 'முடிவு தொகுப்பு', drafts: 'மாதிரி வரைவுகள்', audit: 'தணிக்கை வரலாறு', sources: 'அதிகாரப்பூர்வ ஆதாரங்கள்', evaluation: 'மதிப்பீடு' },
    titles: { case: 'தாமதமான பண வழக்கு', checklist: 'சான்று வரைபடம்', pack: 'தயார்நிலை முடிவு தொகுப்பு', drafts: 'சரிபார்க்க வேண்டிய வரைவுகள்', audit: 'மாற்ற வரலாறு', sources: 'அதிகாரப்பூர்வ ஆதாரங்கள்', evaluation: 'மதிப்பீட்டு பலகை' },
    fields: { supplier_name: 'வழங்குநர் பெயர் · கற்பனை', enterprise_size: 'நிறுவன அளவு', activity: 'வணிகச் செயல்பாடு', udyam_registered: 'உதயம் பதிவு உள்ளது', udyam_registration_date: 'உதயம் பதிவு தேதி', buyer_name: 'வாங்குபவர் பெயர் · கற்பனை', supply_date: 'வழங்கிய தேதி', acceptance_date: 'ஏற்றுக்கொண்ட தேதி', invoice_number: 'விலைப்பட்டியல் எண்', invoice_date: 'விலைப்பட்டியல் தேதி', invoice_amount: 'விலைப்பட்டியல் தொகை · ₹', written_agreement: 'எழுத்துப்பூர்வ கட்டண ஒப்பந்தம்', agreed_days: 'ஒப்புக்கொண்ட நாட்கள்', amount_paid: 'செலுத்திய தொகை · ₹', proof_of_delivery: 'விநியோகச் சான்று', buyer_dispute: 'வாங்குபவர் தெரிவித்த தகராறு' },
    questions: { supplier_name: 'வழங்குநருக்கான கற்பனைப் பெயர் என்ன?', buyer_name: 'வாங்குபவருக்கான கற்பனைப் பெயர் என்ன?', enterprise_size: 'நிறுவனம் குறு, சிறு அல்லது நடுத்தரமா?', activity: 'வழங்குநர் உற்பத்தியாளரா, சேவை வழங்குநரா அல்லது வணிகரா?', udyam_registered: 'வழங்குநருக்கு உதயம் பதிவு உள்ளதா?', udyam_registration_date: 'உதயம் பதிவு தேதி என்ன?', supply_date: 'பொருள் அல்லது சேவை எப்போது வழங்கப்பட்டது?', acceptance_date: 'வாங்குபவர் எப்போது ஏற்றுக்கொண்டார்?', written_agreement: 'எழுத்துப்பூர்வ கட்டண ஒப்பந்தம் இருந்ததா?', agreed_days: 'எத்தனை நாட்கள் கட்டண அவகாசம் ஒப்புக்கொள்ளப்பட்டது?', invoice: 'விலைப்பட்டியல் எண், தேதி மற்றும் தொகை என்ன?', proof_of_delivery: 'விநியோகச் சான்று உள்ளதா?', human_review: 'வழியை மதிப்பிடுவதற்கு முன் மனிதர் அல்லது அதிகாரப்பூர்வ விளக்கம் தேவை.' },
    options: { micro: 'குறு', small: 'சிறு', medium: 'நடுத்தர', manufacturer: 'உற்பத்தியாளர்', service: 'சேவை வழங்குநர்', trader: 'வணிகர்', yes: 'ஆம்', no: 'இல்லை', unconfirmed: 'உறுதிப்படுத்தப்படவில்லை', choose: 'தேர்வு செய்க...' },
    paths: { prepare: 'MSME ODR / MSEFC மதிப்பாய்வுக்கான தாமதப் பணக் குறிப்புத் தொகுப்பைத் தயாரிக்கவும்', unresolved: 'மனிதர் அல்லது அதிகாரப்பூர்வ விளக்கம் தேவை', notApplicable: 'கொடுக்கப்பட்ட விவரங்களின் அடிப்படையில் இந்த வழி பொருந்தாது', conditional: 'நிபந்தனை: வழியை மதிப்பிட முன் தேவையான விவரங்களை நிறைவு செய்யவும்' },
    requirements: {
      'supplier-size': { summary: 'இந்த வழிக்கு வழங்குநர் குறு அல்லது சிறு நிறுவனமாக இருக்க வேண்டும்.', explanation: 'பதிவு செய்த நிறுவன அளவை அதிகாரப்பூர்வ ஆவணத்துடன் உறுதிப்படுத்தவும்.' },
      'trader-exclusion': { summary: 'சில்லறை மற்றும் மொத்த வணிகர்கள் இந்த தாமதப் பண வழியில் சேரமாட்டார்கள்.', explanation: 'வணிகச் செயல்பாடு இருந்தால் இந்த வழி பொருந்தாது.' },
      'udyam-prerequisite': { summary: 'இந்த வழிக்கு உதயம் பதிவு முன்நிபந்தனை.', explanation: 'பதிவு நிலை மற்றும் தேதியை உறுதிப்படுத்தவும்.' },
      'registration-after-supply': { summary: 'வழங்கிய பின் செய்யப்பட்ட பதிவுக்கு அதிகாரப்பூர்வ விளக்கம் தேவை.', explanation: 'இந்தத் தெளிவின்மையை தானாக முடிவு செய்யமாட்டோம்.' },
      'payment-period': { summary: 'எழுத்துப்பூர்வ காலம் அதிகபட்சம் 45 நாட்கள்; ஒப்பந்தம் இல்லையெனில் ஏற்றுக்கொண்டதிலிருந்து 15 நாட்கள்.', explanation: 'செலுத்த வேண்டிய தேதி ஏற்றுக்கொண்ட நாள் மற்றும் உறுதிப்படுத்திய கட்டண நிபந்தனைகளின் அடிப்படையில் கணக்கிடப்படும்.' },
      interest: { summary: 'வட்டி மாதாந்திர கூட்டு கணக்கில் RBI வங்கி விகிதத்தின் மூன்று மடங்குடன் தொடர்புடையது.', explanation: 'தேதியிட்ட அதிகாரப்பூர்வ RBI விகிதம் இல்லாமல் மதிப்பீடு காட்டப்படாது.' },
      dispute: { summary: 'சரக்கு, தேதி அல்லது தொகை தொடர்பான தகராறை தானாக முடிவு செய்யமாட்டோம்.', explanation: 'தகராறை மனிதர் அல்லது அதிகாரப்பூர்வ மதிப்பாய்வுக்கு அனுப்பவும்.' },
      evidence: { summary: 'மாதிரி வரைவுக்கு விலைப்பட்டியல் மற்றும் விநியோகச் சான்று தேவை.', explanation: 'விலைப்பட்டியல் அல்லது விநியோகச் சான்று இல்லையெனில் வரைவு முழுமையற்றதாக இருக்கும்.' },
    },
    statuses: { applicable: 'பொருந்தும்', conditional: 'நிபந்தனை', not_applicable: 'பொருந்தாது', unresolved: 'தீர்மானிக்கப்படவில்லை' },
  },
}

const demos: { name: string; subtitle: string; facts: Facts }[] = [
  { name: '30-day written term', subtitle: 'Due date changes with the term', facts: { supplier_name: 'Kaveri Components (fictional)', enterprise_size: 'small', activity: 'manufacturer', udyam_registered: true, udyam_registration_date: '2022-01-01', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1001', invoice_date: '2024-01-06', invoice_amount: '100000', written_agreement: true, agreed_days: 30, amount_paid: '0', proof_of_delivery: true, buyer_dispute: '' } },
  { name: 'No delivery proof', subtitle: 'Draft stays incomplete', facts: { supplier_name: 'Kaveri Components (fictional)', enterprise_size: 'small', activity: 'manufacturer', udyam_registered: true, udyam_registration_date: '2022-01-01', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1002', invoice_date: '2024-01-06', invoice_amount: '82000', written_agreement: false, agreed_days: null, amount_paid: '0', proof_of_delivery: false, buyer_dispute: '' } },
  { name: 'Defective goods dispute', subtitle: 'Escalation required', facts: { supplier_name: 'Kaveri Components (fictional)', enterprise_size: 'small', activity: 'manufacturer', udyam_registered: true, udyam_registration_date: '2022-01-01', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1003', invoice_date: '2024-01-06', invoice_amount: '125000', written_agreement: false, agreed_days: null, amount_paid: '0', proof_of_delivery: true, buyer_dispute: 'Buyer says goods were defective' } },
  { name: 'Medium enterprise', subtitle: 'Route not applicable', facts: { supplier_name: 'Tamarind Tools (fictional)', enterprise_size: 'medium', activity: 'manufacturer', udyam_registered: true, udyam_registration_date: '2020-02-10', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1004', invoice_date: '2024-01-06', invoice_amount: '92000', written_agreement: false, agreed_days: null, amount_paid: '0', proof_of_delivery: true, buyer_dispute: '' } },
  { name: 'Retail trader', subtitle: 'Trader order exclusion', facts: { supplier_name: 'Tamarind Traders (fictional)', enterprise_size: 'micro', activity: 'trader', udyam_registered: true, udyam_registration_date: '2020-02-10', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1005', invoice_date: '2024-01-06', invoice_amount: '45000', written_agreement: false, agreed_days: null, amount_paid: '0', proof_of_delivery: true, buyer_dispute: '' } },
  { name: 'Udyam after supply', subtitle: 'Official clarification needed', facts: { supplier_name: 'Riverstone Fabrication (fictional)', enterprise_size: 'small', activity: 'manufacturer', udyam_registered: true, udyam_registration_date: '2024-03-01', buyer_name: 'Marigold Motors (fictional)', supply_date: '2024-01-01', acceptance_date: '2024-01-05', invoice_number: 'DEMO-1006', invoice_date: '2024-01-06', invoice_amount: '67000', written_agreement: false, agreed_days: null, amount_paid: '0', proof_of_delivery: true, buyer_dispute: '' } },
]

const fields: { key: string; label: string; kind: 'text' | 'date' | 'money' | 'number' | 'select' | 'boolean'; options?: string[] }[] = [
  { key: 'supplier_name', label: 'Supplier name · fictional', kind: 'text' },
  { key: 'enterprise_size', label: 'Enterprise size', kind: 'select', options: ['micro', 'small', 'medium'] },
  { key: 'activity', label: 'Business activity', kind: 'select', options: ['manufacturer', 'service', 'trader'] },
  { key: 'udyam_registered', label: 'Udyam registered', kind: 'boolean' },
  { key: 'udyam_registration_date', label: 'Udyam registration date', kind: 'date' },
  { key: 'buyer_name', label: 'Buyer name · fictional', kind: 'text' },
  { key: 'supply_date', label: 'Supply date', kind: 'date' },
  { key: 'acceptance_date', label: 'Acceptance date', kind: 'date' },
  { key: 'invoice_number', label: 'Invoice number', kind: 'text' },
  { key: 'invoice_date', label: 'Invoice date', kind: 'date' },
  { key: 'invoice_amount', label: 'Invoice amount · ₹', kind: 'money' },
  { key: 'written_agreement', label: 'Written payment agreement', kind: 'boolean' },
  { key: 'agreed_days', label: 'Agreed days', kind: 'number' },
  { key: 'amount_paid', label: 'Amount paid · ₹', kind: 'money' },
  { key: 'proof_of_delivery', label: 'Proof of delivery', kind: 'boolean' },
  { key: 'buyer_dispute', label: 'Buyer dispute stated', kind: 'text' },
]

function displayValue(value: unknown, language: Language = 'en-IN') {
  const options = localeText[language].options
  if (value === true) return options.yes
  if (value === false) return options.no
  if (value === null || value === undefined || value === '') return language === 'hi-IN' ? 'उपलब्ध नहीं' : language === 'ta-IN' ? 'வழங்கப்படவில்லை' : 'Not provided'
  if (typeof value === 'string' && options[value]) return options[value]
  return String(value)
}

function App() {
  const [language, setLanguage] = useState<Language>(getSavedLanguage)
  const copy = localeText[language]
  const [activeView, setActiveView] = useState<View>('case')
  const [caseRecord, setCaseRecord] = useState<CaseRecord | null>(null)
  const [facts, setFacts] = useState<Facts>({})
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [pack, setPack] = useState<any>(null)
  const [claim, setClaim] = useState<any>(null)
  const [escalation, setEscalation] = useState<any>(null)
  const [audit, setAudit] = useState<any[]>([])
  const [nextQuestion, setNextQuestion] = useState<string>('')
  const [utterance, setUtterance] = useState('')
  const [proposal, setProposal] = useState<{ candidates: Facts; origin: Origin; conflicts: Record<string, unknown> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState('')
  const [comparison, setComparison] = useState<any>(null)
  const [showBrief, setShowBrief] = useState(false)
  const [evaluationReport, setEvaluationReport] = useState<any>(null)
  const [evaluationLoading, setEvaluationLoading] = useState(false)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    const savedCaseId = window.localStorage.getItem(ACTIVE_CASE_KEY)
    const loadExisting = savedCaseId ? api.getCase(savedCaseId).catch(() => api.createCase(language)) : api.createCase(language)
    loadExisting.then(loadCase).catch((error: Error) => setNotice(error.message))
  }, [])

  async function loadCase(record: CaseRecord) {
    setCaseRecord(record)
    setFacts(record.facts)
    setLanguage(record.language)
    window.localStorage.setItem(ACTIVE_CASE_KEY, record.id)
    window.localStorage.setItem(LANGUAGE_KEY, record.language)
    await refresh(record.id)
  }

  async function changeLanguage(nextLanguage: Language) {
    setLanguage(nextLanguage)
    window.localStorage.setItem(LANGUAGE_KEY, nextLanguage)
    if (!caseRecord) return
    try {
      const updatedCase = await api.updateLanguage(caseRecord.id, nextLanguage)
      setCaseRecord(updatedCase)
      setNotice(localeText[nextLanguage].languageSaved)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save the language preference.')
    }
  }

  async function refresh(id = caseRecord?.id) {
    if (!id) return
    try {
      const [nextEvaluation, nextPack, nextClaim, nextEscalation, nextAudit, question] = await Promise.all([
        api.evaluate(id), api.decisionPack(id), api.mockClaim(id), api.escalationNote(id), api.audit(id), api.nextQuestion(id),
      ])
      setEvaluation(nextEvaluation)
      setPack(nextPack)
      setClaim(nextClaim)
      setEscalation(nextEscalation)
      setAudit(nextAudit.events)
      setNextQuestion(question.next_question?.field || '')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not refresh this case.')
    }
  }

  async function startDemo(demo: typeof demos[number]) {
    setBusy(true)
    setNotice('')
    try {
      const record = await api.createCase(language)
      const updated = await api.confirmFacts(record.id, demo.facts, 'typed')
      setComparison(updated.what_changed)
      await loadCase(updated.case)
      setActiveView('case')
      setNotice(`Loaded fictional scenario: ${demo.name}`)
      setProposal(null)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load the demo scenario.')
    } finally {
      setBusy(false)
    }
  }

  async function saveFacts() {
    if (!caseRecord) return
    setBusy(true)
    try {
      const updates: Facts = {}
      for (const field of fields) {
        let value = facts[field.key]
        if (field.kind === 'number' && value !== '' && value !== null) value = Number(value)
        if (field.kind === 'boolean' && value === '') value = null
        updates[field.key] = value ?? null
      }
      const response = await api.updateFacts(caseRecord.id, updates, 'typed')
      setCaseRecord(response.case)
      setFacts(response.case.facts)
      setComparison(response.what_changed)
      setNotice('Confirmed facts saved to the audit history.')
      await refresh(response.case.id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save facts.')
    } finally {
      setBusy(false)
    }
  }

  async function sendUtterance(text = utterance, origin: Origin = 'typed') {
    if (!caseRecord || !text.trim()) return
    setBusy(true)
    try {
      const response = await api.utterance(caseRecord.id, text.trim(), language, origin)
      setProposal({ candidates: response.candidates, origin, conflicts: response.conflicts })
      setUtterance(text)
      setNotice(localeText[language].proposalNotice)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not process that input.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmProposal() {
    if (!caseRecord || !proposal) return
    setBusy(true)
    try {
      const response = await api.confirmFacts(caseRecord.id, proposal.candidates, proposal.origin)
      setCaseRecord(response.case)
      setFacts(response.case.facts)
      setComparison(response.what_changed)
      setProposal(null)
      setNotice(localeText[language].confirmedNotice)
      await refresh(response.case.id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not confirm extracted values.')
    } finally {
      setBusy(false)
    }
  }

  async function uploadDocument(file?: File) {
    if (!caseRecord || !file) return
    setBusy(true)
    try {
      const response = await api.upload(caseRecord.id, file, language)
      if (Object.keys(response.candidates || {}).length) setProposal({ candidates: response.candidates, origin: 'document', conflicts: response.conflicts || {} })
      setNotice(response.message)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not read the document.')
    } finally {
      setBusy(false)
    }
  }

  function toggleMicrophone() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setNotice('Speech recognition is unavailable in this browser. Type your answer instead.')
      return
    }
    if (listening) {
      recognitionRef.current?.stop()
      return
    }
    const recognition = new Recognition()
    recognition.lang = language
    recognition.continuous = false
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((item) => item[0].transcript).join(' ')
      setUtterance(transcript)
      void sendUtterance(transcript, 'voice')
    }
    recognition.onerror = () => setNotice('Microphone input stopped. You can type the answer instead.')
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    setListening(true)
    setNotice(`Listening in ${languageNames[language]}.`)
    recognition.start()
  }

  function readAloud() {
    if (!evaluation || !('speechSynthesis' in window)) {
      setNotice('Speech playback is unavailable in this browser.')
      return
    }
    const message = `${evaluation.path}. ${copy.dueDate}: ${evaluation.due_date || 'not determined'}. ${copy.questions[nextQuestion] || copy.reviewFacts}`
    const speech = new SpeechSynthesisUtterance(message)
    speech.lang = language
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(speech)
  }

  async function downloadPack() {
    if (!caseRecord) return
    const fullPack = await api.decisionPack(caseRecord.id)
    downloadFile('payvaani-decision-pack-mock.json', JSON.stringify(fullPack, null, 2))
  }

  async function openEvaluation() {
    setActiveView('evaluation')
    setEvaluationLoading(true)
    try {
      setEvaluationReport(await api.evaluation())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load the evaluation report.')
    } finally {
      setEvaluationLoading(false)
    }
  }

  function downloadDraft(value: unknown, filename: string) {
    downloadFile(filename, JSON.stringify(value, null, 2), 'application/json')
  }

  const missingCount = evaluation?.missing.length || 0

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#case" onClick={() => setActiveView('case')} aria-label="PayVaani home">
          <span className="brand-mark"><AudioLines size={19} strokeWidth={2.4} /></span>
          <span>PayVaani</span>
          <span className="brand-divider" />
          <span className="brand-context">{copy.brandContext}</span>
        </a>
        <div className="topbar-actions">
          <button className="brief-button" onClick={() => setShowBrief(true)}><Info size={15} /> Challenge brief</button>
          <span className="offline-tag"><span /> Offline rules</span>
          <label className="language-select" aria-label={copy.language}>
            <span>{copy.language}</span>
            <select value={language} onChange={(event) => void changeLanguage(event.target.value as Language)}>
              {Object.entries(languageNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </header>

      <div className="workspace">
        <aside className="rail">
          <div className="rail-label">WORKSPACE</div>
          <nav className="nav-list" aria-label="Case views">
            <NavButton active={activeView === 'case'} icon={<Activity size={17} />} label={copy.nav.case} onClick={() => setActiveView('case')} />
            <NavButton active={activeView === 'checklist'} icon={<ClipboardCheck size={17} />} label={copy.nav.checklist} count={missingCount || undefined} onClick={() => setActiveView('checklist')} />
            <NavButton active={activeView === 'pack'} icon={<ShieldCheck size={17} />} label={copy.nav.pack} onClick={() => setActiveView('pack')} />
            <NavButton active={activeView === 'drafts'} icon={<FileText size={17} />} label={copy.nav.drafts} onClick={() => setActiveView('drafts')} />
            <NavButton active={activeView === 'audit'} icon={<History size={17} />} label={copy.nav.audit} onClick={() => setActiveView('audit')} />
            <NavButton active={activeView === 'sources'} icon={<BookOpen size={17} />} label={copy.nav.sources} onClick={() => setActiveView('sources')} />
            <NavButton active={activeView === 'evaluation'} icon={<BarChart3 size={17} />} label={copy.nav.evaluation} onClick={() => void openEvaluation()} />
          </nav>
          <div className="rail-divider" />
          <div className="rail-label demo-label">DEMO SCENARIOS <span>6</span></div>
          <div className="demo-list">
            {demos.map((demo, index) => <button className="demo-button" key={demo.name} onClick={() => void startDemo(demo)} disabled={busy}>
              <span className="demo-number">{String(index + 1).padStart(2, '0')}</span>
              <span className="demo-text"><strong>{demo.name}</strong><small>{demo.subtitle}</small></span>
            </button>)}
          </div>
          <div className="rail-footnote"><ShieldCheck size={15} /> Fictional data only</div>
        </aside>

        <main className="main-area">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> {language === 'en-IN' ? 'SINGLE JOURNEY' : language === 'hi-IN' ? 'एक नियामक प्रक्रिया' : 'ஒரே ஒழுங்குமுறைப் பயணம்'} <span className="eyebrow-slash">/</span> MSMED ACT, 2006</div>
              <h1>{viewTitle(activeView, language)}</h1>
              <p className="case-meta">{caseRecord ? `${language === 'hi-IN' ? 'केस' : language === 'ta-IN' ? 'வழக்கு' : 'Case'} ${caseRecord.id.slice(0, 8).toUpperCase()}` : copy.fictionalProfile} <span>·</span> {copy.fictionalProfile}</p>
            </div>
            <div className="heading-actions">
              <button className="quiet-button" onClick={readAloud} title={copy.readAloud}><Volume2 size={16} /> {copy.readAloud}</button>
              <button className="primary-button" onClick={() => void refresh()} disabled={!caseRecord || busy}><RotateCcw size={15} /> {copy.reevaluate}</button>
            </div>
          </div>

          {notice && <div className="notice-line" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={15} /></button></div>}
          {comparison && (comparison.changed_fields?.length || comparison.previous_due_date !== comparison.current_due_date || comparison.previous_path !== comparison.current_path) && <div className="change-banner"><span className="change-icon"><Activity size={16} /></span><div><strong>{copy.whatChanged}</strong><span>{comparison.changed_fields?.length ? `${copy.factsChanged}: ${comparison.changed_fields.map((field: string) => labelFor(field, language)).join(', ')} · ` : ''}{copy.pathLabel}: {comparison.previous_path ? localizedPath(comparison.previous_path, language) : copy.unresolved} <b>→</b> {localizedPath(comparison.current_path || '', language) || copy.unresolved} &nbsp;·&nbsp; {copy.dueDate}: {comparison.previous_due_date || copy.unresolved} <b>→</b> {comparison.current_due_date || copy.unresolved}</span></div><button onClick={() => setComparison(null)} aria-label={copy.discard}><X size={15} /></button></div>}

          {evaluation && <div className="result-strip">
            <div className="result-main"><span className="result-kicker">{copy.currentPath}</span><strong>{localizedPath(evaluation.path, language)}</strong><span className="result-disclaimer">{copy.readiness}</span></div>
            <div className="result-metric"><span>{copy.dueDate}</span><strong>{evaluation.due_date || 'Unresolved'}</strong><small>{evaluation.interest_start_date ? `${copy.interest}: ${evaluation.interest_start_date}` : copy.questions.acceptance_date}</small></div>
            <div className="result-metric interest-metric"><span>{copy.interest}</span><strong>{evaluation.interest_estimate ? `₹${evaluation.interest_estimate}` : 'Not available'}</strong><small>{evaluation.interest_estimate ? copy.readiness : copy.unverified}</small></div>
          </div>}

          {activeView === 'case' && <CaseView
            language={language} facts={facts} setFacts={setFacts} saveFacts={saveFacts} busy={busy} nextQuestion={nextQuestion}
            utterance={utterance} setUtterance={setUtterance} sendUtterance={sendUtterance}
            listening={listening} toggleMicrophone={toggleMicrophone} uploadDocument={uploadDocument}
            proposal={proposal} setProposal={setProposal} confirmProposal={confirmProposal} evaluation={evaluation}
          />}
          {activeView === 'checklist' && <ChecklistView pack={pack} />}
          {activeView === 'pack' && <PackView pack={pack} language={language} onDownload={() => void downloadPack()} />}
          {activeView === 'drafts' && <DraftsView claim={claim} escalation={escalation} onDownload={downloadDraft} />}
          {activeView === 'audit' && <AuditView audit={audit} />}
          {activeView === 'sources' && <SourcesView />}
          {activeView === 'evaluation' && <EvaluationView report={evaluationReport} loading={evaluationLoading} />}

          <footer className="global-caveat"><CircleAlert size={15} /><span>Prototype only. No buyer contact, payment, legal advice or government submission. Check official sources and the 2026 amendment.</span></footer>
        </main>
      </div>
      {showBrief && <ChallengeBriefModal onClose={() => setShowBrief(false)} />}
    </div>
  )
}

function viewTitle(view: View, language: Language) {
  return localeText[language].titles[view]
}

function NavButton({ active, icon, label, count, onClick }: { active: boolean; icon: React.ReactNode; label: string; count?: number; onClick: () => void }) {
  return <button className={`nav-button ${active ? 'active' : ''}`} onClick={onClick}>{icon}<span>{label}</span>{count ? <b>{count}</b> : null}</button>
}

function CaseView(props: {
  language: Language;
  facts: Facts; setFacts: React.Dispatch<React.SetStateAction<Facts>>; saveFacts: () => void; busy: boolean;
  nextQuestion: string; utterance: string; setUtterance: (value: string) => void;
  sendUtterance: (text?: string, origin?: Origin) => void; listening: boolean; toggleMicrophone: () => void;
  uploadDocument: (file?: File) => void; proposal: { candidates: Facts; origin: Origin; conflicts: Record<string, unknown> } | null;
  setProposal: (value: null) => void; confirmProposal: () => void; evaluation: Evaluation | null;
}) {
  const { language, facts, setFacts, saveFacts, busy, nextQuestion, utterance, setUtterance, sendUtterance, listening, toggleMicrophone, uploadDocument, proposal, setProposal, confirmProposal, evaluation } = props
  const copy = localeText[language]
  return <>
    <section className="intake-bar">
      <div className="intake-prompt"><div className="prompt-icon"><AudioLines size={18} /></div><div><span className="section-kicker">{copy.nextQuestion}</span><strong>{copy.questions[nextQuestion] || copy.reviewFacts}</strong></div></div>
      <div className="intake-controls">
        <button className={`mic-button ${listening ? 'listening' : ''}`} onClick={toggleMicrophone} aria-label={listening ? 'Stop microphone' : copy.speakPlaceholder} title={listening ? 'Stop microphone' : copy.speakPlaceholder}>{listening ? <MicOff size={18} /> : <Mic size={18} />}</button>
        <div className="utterance-entry"><input value={utterance} onChange={(event) => setUtterance(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendUtterance(utterance, 'typed') }} placeholder={copy.speakPlaceholder} aria-label={copy.speakPlaceholder} /><button onClick={() => sendUtterance(utterance, 'typed')} disabled={busy || !utterance.trim()}>{copy.send}</button></div>
      </div>
      <div className="intake-upload"><label className="upload-control"><Upload size={15} /> {copy.addDocument}<input type="file" accept="application/pdf,image/*" onChange={(event) => { uploadDocument(event.target.files?.[0]); event.currentTarget.value = '' }} /></label><small>{copy.confirmExtracted}</small></div>
    </section>

    {proposal && <section className="proposal-panel"><div className="proposal-title"><div><span className="section-kicker">{copy.reviewBeforeApply}</span><h2>{proposal.origin === 'document' ? copy.documentValues : copy.valuesHeard}</h2></div><button className="icon-button" onClick={() => setProposal(null)} aria-label={copy.discard}><X size={17} /></button></div>
      {Object.keys(proposal.candidates).length ? <div className="proposal-values">{Object.entries(proposal.candidates).map(([key, value]) => <div className="proposal-value" key={key}><span>{labelFor(key, language)}</span><strong>{displayValue(value, language)}</strong>{proposal.conflicts[key] ? <em>{language === 'hi-IN' ? 'मौजूदा मान से टकराव' : language === 'ta-IN' ? 'தற்போதைய விவரத்துடன் முரண்பாடு' : 'Conflicts with current value'}</em> : null}</div>)}</div> : <p className="empty-note">{copy.noValues}</p>}
      <div className="proposal-actions"><button className="quiet-button" onClick={() => setProposal(null)}><X size={15} /> {copy.discard}</button><button className="primary-button" onClick={confirmProposal} disabled={busy || !Object.keys(proposal.candidates).length}><Check size={15} /> {copy.confirmSelected}</button></div>
    </section>}

    <section className="facts-section">
      <div className="section-head"><div><span className="section-kicker">{copy.caseProfile}</span><h2>{copy.factsHeading}</h2></div><button className="primary-button" onClick={saveFacts} disabled={busy}><Check size={15} /> {copy.saveFacts}</button></div>
      <div className="facts-grid">
        {fields.map((field) => <label className={`fact-field ${field.kind === 'boolean' ? 'fact-toggle' : ''}`} key={field.key}>
          <span>{copy.fields[field.key]}</span>
          {field.kind === 'select' ? <select value={String(facts[field.key] ?? '')} onChange={(event) => setFacts((current) => ({ ...current, [field.key]: event.target.value || null }))}><option value="">{copy.options.choose}</option>{field.options?.map((option) => <option key={option} value={option}>{copy.options[option] || option}</option>)}</select>
            : field.kind === 'boolean' ? <select value={facts[field.key] === null || facts[field.key] === undefined ? '' : String(facts[field.key])} onChange={(event) => setFacts((current) => ({ ...current, [field.key]: event.target.value === '' ? null : event.target.value === 'true' }))}><option value="">{copy.options.unconfirmed}</option><option value="true">{copy.options.yes}</option><option value="false">{copy.options.no}</option></select>
              : <input type={field.kind === 'money' ? 'number' : field.kind === 'number' ? 'number' : field.kind} min={field.kind === 'number' || field.kind === 'money' ? '0' : undefined} step={field.kind === 'money' ? '0.01' : undefined} value={String(facts[field.key] ?? '')} onChange={(event) => setFacts((current) => ({ ...current, [field.key]: event.target.value || null }))} placeholder={field.kind === 'money' ? '0.00' : 'Enter value'} />}
        </label>)}
      </div>
      <div className="facts-foot"><ShieldCheck size={15} /><span>{copy.privacy}</span></div>
    </section>

    <section className="why-section"><div className="section-head compact"><div><span className="section-kicker">{copy.rules}</span><h2>{copy.why}</h2></div><span className="unverified-chip"><CircleAlert size={13} /> {copy.unverified}</span></div>
      <div className="requirements-list">{evaluation?.requirements.map((requirement, index) => { const localized = localizedRequirement(requirement, language); return <article className="requirement-row" key={`${requirement.id}-${index}`}><LabelPill label={requirement.label} language={language} /><div className="requirement-copy"><strong>{localized.summary}</strong><p>{localized.explanation}</p><a href={requirement.source_url} target="_blank" rel="noreferrer">{requirement.section} <span>↗</span></a></div><span className="source-flag">UNVERIFIED</span></article> })}</div>
      <p className="amendment-note"><CircleAlert size={14} /> {copy.amendment}</p>
    </section>
  </>
}

function ChecklistView({ pack }: { pack: any }) {
  if (!pack) return <LoadingBlock />
  return <div className="content-view"><section className="surface-section"><div className="section-head"><div><span className="section-kicker">READINESS</span><h2>Journey checklist</h2></div><span className="readiness-chip">Readiness only</span></div><div className="checklist-list">{pack.checklist.map((item: any, index: number) => <div className="checklist-row" key={item.item}><span className={`checklist-index ${item.status.includes('confirmed') ? 'done' : ''}`}>{item.status.includes('confirmed') ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span><div><strong>{item.item}</strong><small>{item.status}</small></div><FileCheck2 size={17} /></div>)}</div></section>
    <section className="surface-section"><div className="section-head compact"><div><span className="section-kicker">EVIDENCE MAP</span><h2>Fact source and status</h2></div><div className="legend"><span><i className="legend-document" /> Document</span><span><i className="legend-stated" /> Stated only</span><span><i className="legend-conflict" /> Conflicting</span></div></div><div className="evidence-table">{pack.evidence_map.map((item: any) => <div className="evidence-row" key={item.field}><strong>{labelFor(item.field)}</strong><span>{displayValue(item.value)}</span><span className={`evidence-status ${item.status.replace(' ', '-')}`}>{item.status}</span></div>)}</div></section>
    <p className="unverified-note"><CircleAlert size={15} /> Documents uploaded for extraction are not stored. Only values you confirm are added to the case.</p></div>
}

function SourcesView() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    setLoading(true)
    api.searchSources(query).then((response) => {
      if (current) setResults(response.results)
    }).catch((reason: Error) => {
      if (current) setError(reason.message)
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [query])

  return <div className="content-view">
    <section className="surface-section source-search-section"><div className="section-head"><div><span className="section-kicker">GROUNDED RULES · MSME ODR</span><h2>Search source records</h2></div><span className="unverified-chip"><CircleAlert size={13} /> PASSAGES UNVERIFIED</span></div><label className="source-search"><BookOpen size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sections, rules or source terms" aria-label="Search official sources" /></label><p className="source-integrity-note">Links point to the official government documents. No quotation is shown as verified unless its passage is present and checked.</p></section>
    {error && <p className="notice-line" role="status">{error}</p>}
    {loading ? <LoadingBlock /> : <div className="source-results">{results.map((source, index) => <article className="source-record" key={`${source.url}-${source.section}-${index}`}><div className="source-record-head"><div><span className="section-kicker">{source.section}</span><h2>{source.title}</h2></div><span className="unverified-chip">{source.verification_status}</span></div><p>{source.text || source.note || 'No verified excerpt is stored for this section.'}</p><a href={source.url} target="_blank" rel="noreferrer">Open official document <span>↗</span></a></article>)}</div>}
    <p className="amendment-note"><CircleAlert size={14} /> Check the MSMED Act 2026 amendment and current official guidance before relying on this prototype.</p>
  </div>
}

function EvaluationView({ report, loading }: { report: any; loading: boolean }) {
  if (loading || !report) return <LoadingBlock />
  return <div className="content-view">
    <section className="surface-section"><div className="section-head"><div><span className="section-kicker">OFFLINE DETERMINISTIC RULES · {report.cases} LABELLED CASES</span><h2>Readiness evaluation</h2></div><span className="readiness-chip">No paid API cost</span></div><div className="evaluation-metrics"><Metric label="Path accuracy" value={`${(report.path_accuracy * 100).toFixed(0)}%`} detail="Synthetic labelled set" /><Metric label="Escalation accuracy" value={`${(report.escalation_accuracy * 100).toFixed(0)}%`} detail="Synthetic labelled set" /><Metric label="Mean response" value={`${report.response_time_ms.mean} ms`} detail={`P95 ${report.response_time_ms.p95} ms`} /><Metric label="Failures" value={String(report.failure_count)} detail={`$${report.offline_api_cost_per_case_usd} API cost per case`} /></div></section>
    <section className="surface-section"><div className="section-head compact"><div><span className="section-kicker">COMPARISON</span><h2>Simple baseline</h2></div></div><div className="baseline-compare"><div><span>Baseline path accuracy</span><strong>{(report.baseline.path_accuracy * 100).toFixed(1)}%</strong></div><div><span>Baseline escalation accuracy</span><strong>{(report.baseline.escalation_accuracy * 100).toFixed(1)}%</strong></div></div><p className="source-integrity-note">{report.baseline.limitations.join(' ')}</p><p className="formula-note">Paid service estimate: {report.paid_service_cost_formula}</p></section>
    <section className="surface-section"><div className="section-head compact"><div><span className="section-kicker">FAILURE DISCLOSURE</span><h2>Observed failures</h2></div></div>{report.failures.length ? <div className="failure-list">{report.failures.map((failure: any, index: number) => <div className="failure-row" key={`${failure.case}-${index}`}><strong>{failure.case}</strong><span>{failure.kind}</span><small>{failure.actual}</small></div>)}</div> : <p className="empty-note">No failures in this synthetic labelled run. This does not establish real-world accuracy.</p>}</section>
    <p className="unverified-note"><CircleAlert size={15} /> Offline synthetic evaluation only. Unseen languages, accents, noise and official-source accuracy require separate human review.</p>
  </div>
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="evaluation-metric"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>
}

function ChallengeBriefModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="challenge-modal" role="dialog" aria-modal="true" aria-labelledby="brief-title"><header className="modal-header"><div><span className="section-kicker">EY TECHATHON 7.0 · PROBLEM STATEMENT 3</span><h2 id="brief-title">Challenge III · AI for every business</h2></div><button className="icon-button" onClick={onClose} aria-label="Close challenge brief"><X size={18} /></button></header><div className="modal-body">
    <section className="brief-lead"><strong>One defined journey, from business facts to a decision-ready delayed-payment pack.</strong><p>PayVaani guides a fictional Indian micro or small enterprise preparing a claim under the MSMED Act, 2006 for MSME ODR / MSEFC review.</p></section>
    <div className="brief-grid"><section><h3>Expected workflow</h3><ul><li>Interpret Indian-language or code-mixed speech and supporting documents.</li><li>Determine one pathway using official government material and deterministic rules.</li><li>Ask for missing facts, confirm extracted values, and surface ambiguity or conflict.</li><li>Explain conditions in simple language and build a business-specific evidence checklist.</li><li>Prepare a structured readiness pack and mock claim or human escalation note.</li></ul></section><section><h3>Demonstration cases</h3><ul><li>Changed facts alter the due date or pathway.</li><li>Missing information or delivery evidence keeps a draft incomplete.</li><li>Medium enterprise or trader does not fit this route.</li><li>Disputed goods, conflicting facts, or post-supply registration are escalated.</li></ul></section></div>
    <section className="criteria-section"><h3>Common judging criteria</h3><div className="criteria-grid"><div><strong>25%</strong><span>Outcome quality</span></div><div><strong>20%</strong><span>Indian speech performance</span></div><div><strong>15%</strong><span>Reliability and safe failure</span></div><div><strong>15%</strong><span>Technical execution</span></div><div><strong>10%</strong><span>Evidence and evaluation</span></div><div><strong>10%</strong><span>Latency and cost</span></div><div><strong>5%</strong><span>Billion voices reality test</span></div></div></section>
    <section className="brief-boundary"><h3>Authority boundary</h3><p>No real submission, buyer contact, payment, legal advice, approval claim, general MSME chatbot, sales bot, or link-only government search wrapper. Rules decide; any optional language model may only extract facts or explain them. Unverified source passages remain marked, and the 2026 amendment must be checked.</p></section>
    </div><footer className="modal-footer"><span>Fictional data only. No information is sent to the portal.</span><button className="primary-button" onClick={onClose}>Return to case</button></footer></section></div>
}

function PackView({ pack, language, onDownload }: { pack: any; language: Language; onDownload: () => void }) {
  if (!pack) return <LoadingBlock />
  return <div className="content-view"><section className="surface-section"><div className="section-head"><div><span className="section-kicker">STRUCTURED OUTPUT</span><h2>Decision-ready, not outcome-ready</h2></div><button className="quiet-button" onClick={onDownload}><ArrowDownToLine size={16} /> Download JSON</button></div><div className="pack-path"><span className="section-kicker">PATHWAY</span><strong>{localizedPath(pack.decision.path, language)}</strong><span className="readiness-chip">{localeText[language].readiness}</span></div><div className="pack-stats"><div><small>{localeText[language].dueDate}</small><strong>{pack.decision.due_date || 'Unresolved'}</strong></div><div><small>{localeText[language].interest}</small><strong>{pack.decision.interest_start_date || 'Unresolved'}</strong></div><div><small>{localeText[language].interest}</small><strong>{pack.decision.interest_estimate ? `₹${pack.decision.interest_estimate}` : 'Not available'}</strong></div><div><small>Draft completeness</small><strong>{pack.decision.draft_status}</strong></div></div><div className="explanation-copy"><span className="section-kicker">PLAIN-LANGUAGE EXPLANATION · {pack.explanation.mode}</span><p>{pack.explanation.text}</p><small>Rules engine owns every outcome. Explanation text cannot change requirements or pathway.</small></div></section>
    <section className="surface-section"><div className="section-head compact"><div><span className="section-kicker">REQUIREMENTS</span><h2>Rule outcomes and sources</h2></div><span className="unverified-chip"><CircleAlert size={13} /> UNVERIFIED</span></div><div className="requirements-list">{pack.decision.requirements.map((requirement: Requirement, index: number) => { const localized = localizedRequirement(requirement, language); return <article className="requirement-row" key={`${requirement.id}-${index}`}><LabelPill label={requirement.label} language={language} /><div className="requirement-copy"><strong>{localized.summary}</strong><p>{localized.explanation}</p><a href={requirement.source_url} target="_blank" rel="noreferrer">{requirement.section} ↗</a></div></article> })}</div><p className="amendment-note">{localeText[language].amendment}</p></section></div>
}

function DraftsView({ claim, escalation, onDownload }: { claim: any; escalation: any; onDownload: (value: unknown, filename: string) => void }) {
  if (!claim || !escalation) return <LoadingBlock />
  return <div className="draft-grid"><DraftPanel title="Mock claim" subtitle={claim.draft_status} value={claim} onDownload={() => onDownload(claim, 'payvaani-mock-claim.json')} /><DraftPanel title="Escalation note" subtitle={`${escalation.reasons.length} reason(s) noted`} value={escalation} onDownload={() => onDownload(escalation, 'payvaani-escalation-note.json')} /><p className="draft-warning"><ShieldCheck size={16} /> These are fictional drafts for user review. Nothing is sent to a government portal, buyer or other party.</p></div>
}

function DraftPanel({ title, subtitle, value, onDownload }: { title: string; subtitle: string; value: any; onDownload: () => void }) {
  return <section className="draft-panel"><div className="draft-head"><div><span className="mock-pill">MOCK - NOT SUBMITTED</span><h2>{title}</h2><small>{subtitle}</small></div><button className="icon-button" onClick={onDownload} title={`Download ${title}`}><ArrowDownToLine size={17} /></button></div><pre>{JSON.stringify(value, null, 2)}</pre></section>
}

function AuditView({ audit }: { audit: any[] }) {
  return <section className="surface-section audit-section"><div className="section-head"><div><span className="section-kicker">APPEND-ONLY EVENT LOG</span><h2>Fact changes and input origins</h2></div><span className="event-count">{audit.length} events</span></div>{audit.length ? <div className="audit-list">{[...audit].reverse().map((event) => <article className="audit-row" key={event.id}><span className={`origin-dot ${event.origin}`} /><div className="audit-main"><strong>{event.field.replaceAll('_', ' ')}</strong><small>{event.origin} · {new Date(event.at).toLocaleString()}</small></div><span className="audit-value">{event.old_value === null ? '—' : displayValue(event.old_value)} <b>→</b> {displayValue(event.new_value)}</span></article>)}</div> : <p className="empty-note">No changes recorded for this case.</p>}</section>
}

function LabelPill({ label, language = 'en-IN' }: { label: Requirement['label']; language?: Language }) {
  return <span className={`label-pill label-${label.replaceAll('_', '-')}`}>{localeText[language].statuses[label]}</span>
}

function LoadingBlock() {
  return <div className="loading-block"><Headphones size={18} /><span>Preparing this case view…</span></div>
}

function labelFor(key: string, language: Language = 'en-IN') {
  return localeText[language].fields[key] || fields.find((field) => field.key === key)?.label || key.replaceAll('_', ' ')
}

function localizedPath(path: string, language: Language) {
  const copy = localeText[language]
  if (path.startsWith('Prepare a delayed-payment reference pack')) return copy.paths.prepare
  if (path.startsWith('Human or official')) return copy.paths.unresolved
  if (path.startsWith('This route is not applicable')) return copy.paths.notApplicable
  if (path.startsWith('Conditional:')) return copy.paths.conditional
  return path
}

function localizedRequirement(requirement: Requirement, language: Language) {
  return localeText[language].requirements[requirement.id] || requirement
}

export default App
