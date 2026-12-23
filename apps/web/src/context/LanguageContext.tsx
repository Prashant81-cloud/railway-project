import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type AppLanguage = "en" | "hi";

const STORAGE_KEY = "rcm:lang";

const TRANSLATIONS: Record<string, { en: string; hi: string }> = {
  // Brand & Shell
  "brand.short": { en: "Railway Monitor", hi: "रेलवे मॉनिटर" },
  "brand.sub": { en: "LC Gate Compliance", hi: "एलसी गेट अनुपालन" },
  "brand.title": { en: "Railway Compliance Monitor", hi: "रेलवे अनुपालन मॉनिटर" },
  "brand.subtitle": {
    en: "Non-Interlocked Level Crossing Gate Communication Monitoring",
    hi: "नॉन-इंटरलॉक्ड समपार फाटक संचार निगरानी प्रणाली",
  },
  "brand.disclaimer": {
    en: "Decision-support system for authorised SM–GK voice logger analysis. Does not replace official railway procedures.",
    hi: "अधिकृत SM–GK वॉयस लॉगर विश्लेषण के लिए निर्णय-सहायता प्रणाली। आधिकारिक रेलवे प्रक्रियाओं का विकल्प नहीं है।",
  },

  // Navigation
  "nav.dashboard": { en: "Dashboard", hi: "डैशबोर्ड" },
  "nav.recordings": { en: "Recordings", hi: "रिकॉर्डिंग्स" },
  "nav.transactions": { en: "Transactions", hi: "लेन-देन (ट्रांज़ैक्शन)" },
  "nav.rules": { en: "Railway Rules", hi: "रेलवे नियम" },
  "nav.reports": { en: "Compliance Reports", hi: "अनुपालन रिपोर्ट" },
  "nav.reviewQueue": { en: "Review Queue", hi: "समीक्षा कतार" },
  "nav.settings": { en: "Settings", hi: "सेटिंग्स" },

  // Header
  "header.notifications": { en: "Notifications", hi: "सूचनाएँ" },
  "header.markAllRead": { en: "Mark all read", hi: "सभी पढ़ा हुआ मानें" },
  "header.noNotifications": { en: "No notifications yet.", hi: "अभी कोई सूचना नहीं है।" },
  "header.signOut": { en: "Sign out", hi: "लॉग आउट" },
  "header.changeStation": { en: "Change default station", hi: "डिफ़ॉल्ट स्टेशन बदलें" },

  // Dashboard
  "dash.title": { en: "Dashboard", hi: "डैशबोर्ड" },
  "dash.subtitle": {
    en: "Real-time database-backed monitoring across recordings, transactions, scenarios, and compliance evaluations.",
    hi: "रिकॉर्डिंग्स, ट्रांज़ैक्शन, परिदृश्यों और अनुपालन मूल्यांकन की रियल-टाइम निगरानी।",
  },
  "dash.refresh": { en: "Refresh", hi: "रिफ्रेश" },
  "dash.kpi.totalRecordings": { en: "Total Recordings", hi: "कुल रिकॉर्डिंग्स" },
  "dash.kpi.processedRecordings": { en: "Processed Recordings", hi: "प्रोसेस की गई रिकॉर्डिंग्स" },
  "dash.kpi.awaitingProcessing": { en: "Awaiting Processing", hi: "प्रोसेसिंग लंबित" },
  "dash.kpi.failedRecordings": { en: "Failed Recordings", hi: "विफल रिकॉर्डिंग्स" },
  "dash.kpi.reconstructedTx": { en: "Reconstructed Tx", hi: "पुनर्निर्मित ट्रांज़ैक्शन" },
  "dash.kpi.classifiedTx": { en: "Classified Tx", hi: "वर्गीकृत ट्रांज़ैक्शन" },
  "dash.kpi.awaitingReview": { en: "Awaiting Review", hi: "समीक्षा लंबित" },
  "dash.kpi.compliant": { en: "Compliant", hi: "अनुपालक" },
  "dash.kpi.potentialDeviations": { en: "Potential Deviations", hi: "संभावित विचलन" },
  "dash.kpi.insufficientEvidence": { en: "Insufficient Evidence", hi: "अपर्याप्त साक्ष्य" },
  "dash.kpi.notEvaluated": { en: "Not Evaluated", hi: "मूल्यांकित नहीं" },
  "dash.chart.recordingOverview": { en: "Recording Processing Overview", hi: "रिकॉर्डिंग प्रोसेसिंग अवलोकन" },
  "dash.chart.scenarioDist": { en: "Scenario Distribution (6 Scenarios)", hi: "परिदृश्य वितरण (6 परिदृश्य)" },
  "dash.chart.complianceDist": { en: "Compliance Distribution", hi: "अनुपालन वितरण" },
  "dash.chart.reviewQueue": { en: "Review Queue Overview", hi: "समीक्षा कतार अवलोकन" },
  "dash.health.api": { en: "Backend API", hi: "बैकएंड API" },
  "dash.health.db": { en: "MongoDB Database", hi: "MongoDB डेटाबेस" },
  "dash.health.ai": { en: "AI Processing Service", hi: "AI प्रोसेसिंग सेवा" },
  "dash.health.checking": { en: "Checking", hi: "जाँच जारी" },
  "dash.health.connected": { en: "Connected", hi: "कनेक्टेड" },
  "dash.health.unavailable": { en: "Unavailable", hi: "अनुपलब्ध" },

  // Recordings
  "rec.title": { en: "Voice Logger Recordings", hi: "वॉयस लॉगर रिकॉर्डिंग्स" },
  "rec.subtitle": {
    en: "Upload, inspect, play, prepare, and manage authorised SM–GK recordings.",
    hi: "अधिकृत SM–GK रिकॉर्डिंग्स अपलोड करें, सुनें, जांचें और प्रबंधित करें।",
  },
  "rec.uploadBtn": { en: "Upload Recording", hi: "रिकॉर्डिंग अपलोड करें" },
  "rec.resetFilters": { en: "Reset Filters", hi: "फ़िल्टर रीसेट करें" },
  "rec.searchPlaceholder": { en: "Search title, file, station, gate...", hi: "शीर्षक, फ़ाइल, स्टेशन, गेट खोजें..." },
  "rec.col.title": { en: "Title", hi: "शीर्षक" },
  "rec.col.filename": { en: "File", hi: "फ़ाइल" },
  "rec.col.station": { en: "Station", hi: "स्टेशन" },
  "rec.col.gate": { en: "Gate", hi: "गेट" },
  "rec.col.date": { en: "Date", hi: "तारीख" },
  "rec.col.size": { en: "Size", hi: "आकार" },
  "rec.col.duration": { en: "Duration", hi: "अवधि" },
  "rec.col.status": { en: "Status", hi: "स्थिति" },
  "rec.col.actions": { en: "Actions", hi: "कार्रवाई" },
  "rec.processing": { en: "Processing", hi: "प्रोसेसिंग जारी" },

  // Transactions
  "tx.title": { en: "Transactions", hi: "लेन-देन (ट्रांज़ैक्शन)" },
  "tx.subtitle": {
    en: "Reconstructed SM–GK communication transactions across uploaded voice logger recordings.",
    hi: "अपलोड की गई वॉयस लॉगर रिकॉर्डिंग्स से पुनर्निर्मित SM–GK संचार ट्रांज़ैक्शन।",
  },
  "tx.loading": { en: "Loading transactions...", hi: "ट्रांज़ैक्शन लोड हो रहे हैं..." },
  "tx.empty": {
    en: "No reconstructed transactions yet. Open a recording to run the pipeline.",
    hi: "अभी कोई पुनर्निर्मित ट्रांज़ैक्शन नहीं है। पाइपलाइन चलाने के लिए कोई रिकॉर्डिंग खोलें।",
  },
  "tx.col.id": { en: "Transaction ID", hi: "ट्रांज़ैक्शन ID" },
  "tx.col.recording": { en: "Recording", hi: "रिकॉर्डिंग" },
  "tx.col.train": { en: "Train", hi: "ट्रेन" },
  "tx.col.gate": { en: "Gate", hi: "गेट" },
  "tx.col.direction": { en: "Direction", hi: "दिशा" },
  "tx.col.timeRange": { en: "Time Range", hi: "समय सीमा" },
  "tx.col.events": { en: "Events", hi: "घटनाएँ" },
  "tx.col.status": { en: "Status", hi: "स्थिति" },
  "tx.col.review": { en: "Review", hi: "समीक्षा" },

  // Railway Rules
  "rules.title": { en: "Railway Rules", hi: "रेलवे नियम" },
  "rules.subtitle": {
    en: "Manage versioned, source-backed compliance rules. New rules default to PROVISIONAL until verified against approved G&SR / SWR / local instructions.",
    hi: "संस्करणित, स्रोत-आधारित अनुपालन नियमों का प्रबंधन करें। सत्यापित होने तक नए नियम PROVISIONAL (अस्थायी) रहते हैं।",
  },

  // Reports
  "rep.title": { en: "Compliance Reports & Intelligence", hi: "अनुपालन रिपोर्ट एवं विश्लेषण" },
  "rep.col.date": { en: "Date", hi: "तारीख" },
  "rep.col.gates": { en: "Gates", hi: "गेट" },
  "rep.col.recordings": { en: "Recordings", hi: "रिकॉर्डिंग्स" },
  "rep.col.transactions": { en: "Transactions", hi: "ट्रांज़ैक्शन" },
  "rep.col.compliant": { en: "Compliant", hi: "अनुपालक" },
  "rep.col.protocolDev": { en: "Protocol Dev", hi: "प्रोटोकॉल विचलन" },
  "rep.col.timingDev": { en: "Timing Dev", hi: "समय विचलन" },
  "rep.col.pnDev": { en: "PN Dev", hi: "PN विचलन" },
  "rep.col.seqDev": { en: "Seq Dev", hi: "क्रम विचलन" },
  "rep.col.manualReviews": { en: "Manual Reviews", hi: "मानव समीक्षाएँ" },
  "rep.col.station": { en: "Station", hi: "स्टेशन" },
  "rep.col.lcGate": { en: "LC Gate", hi: "एलसी गेट" },
  "rep.col.potentialDev": { en: "Potential Deviations", hi: "संभावित विचलन" },
  "rep.col.reviewReq": { en: "Review Required", hi: "समीक्षा आवश्यक" },
  "rep.col.notEval": { en: "Not Evaluated", hi: "मूल्यांकित नहीं" },
  "rep.col.txGateTrain": { en: "Tx / Gate / Train", hi: "ट्रांज़ैक्शन / गेट / ट्रेन" },
  "rep.col.scenarioType": { en: "Scenario & Type", hi: "परिदृश्य एवं प्रकार" },
  "rep.col.pn": { en: "Master / Gate PN", hi: "मास्टर / गेट PN" },
  "rep.col.interval": { en: "Interval (Obs / Exp)", hi: "अंतराल (प्रेक्षित / अपेक्षित)" },
  "rep.col.ruleEvidence": { en: "Rule & Evidence", hi: "नियम एवं साक्ष्य" },
  "rep.col.status": { en: "Status", hi: "स्थिति" },
  "rep.col.excerpt": { en: "Transcript Excerpt", hi: "ट्रांसक्रिप्ट अंश" },
  "rep.col.actions": { en: "Actions", hi: "कार्रवाई" },

  // Review Queue
  "rq.title": { en: "Human Review Queue", hi: "मानव समीक्षा कतार" },
  "rq.col.tx": { en: "Transaction", hi: "ट्रांज़ैक्शन" },
  "rq.col.recording": { en: "Recording", hi: "रिकॉर्डिंग" },
  "rq.col.reasons": { en: "Reasons", hi: "कारण" },
  "rq.col.compliance": { en: "Compliance", hi: "अनुपालन" },
  "rq.col.reviewStatus": { en: "Review Status", hi: "समीक्षा स्थिति" },
  "rq.col.action": { en: "Action", hi: "कार्रवाई" },

  // Settings
  "set.title": { en: "Settings, RBAC & Audit Logs", hi: "सेटिंग्स, RBAC एवं ऑडिट लॉग" },
  "set.signedInAs": { en: "Signed in as", hi: "लॉग इन खाता" },
  "set.tab.rbac": { en: "Role Permissions", hi: "भूमिका अनुमतियाँ" },
  "set.tab.users": { en: "Users", hi: "उपयोगकर्ता" },
  "set.tab.audit": { en: "Audit Logs", hi: "ऑडिट लॉग" },
  "set.col.name": { en: "Name", hi: "नाम" },
  "set.col.email": { en: "Email", hi: "ईमेल" },
  "set.col.role": { en: "Role", hi: "भूमिका" },
  "set.col.lastLogin": { en: "Last Login", hi: "अंतिम लॉगिन" },
  "set.col.timestamp": { en: "Timestamp", hi: "समय" },
  "set.col.actor": { en: "Actor", hi: "उपयोगकर्ता" },
  "set.col.action": { en: "Action", hi: "कार्रवाई" },
  "set.col.entity": { en: "Entity", hi: "इकाई" },
  "set.col.result": { en: "Result", hi: "परिणाम" },
  "set.col.reason": { en: "Reason", hi: "कारण" },

  // Recording Detail
  "rd.back": { en: "Back to Recordings", hi: "रिकॉर्डिंग्स पर वापस जाएँ" },
  "rd.prepare": { en: "Prepare Audio", hi: "ऑडियो तैयार करें" },
  "rd.preparing": { en: "Preparing Audio...", hi: "ऑडियो तैयार हो रहा है..." },
  "rd.transcribe": { en: "Transcribe Audio", hi: "ऑडियो ट्रांसक्राइब करें" },
  "rd.transcribing": { en: "Transcribing...", hi: "ट्रांसक्रिप्शन जारी..." },
  "rd.identify": { en: "Identify Speakers", hi: "स्पीकर पहचानें" },
  "rd.identifying": { en: "Identifying...", hi: "पहचान जारी..." },
  "rd.extract": { en: "Extract Operational Events", hi: "परिचालन घटनाएँ निकालें" },
  "rd.extracting": { en: "Extracting...", hi: "निष्कर्षण जारी..." },
  "rd.reconstruct": { en: "Reconstruct Transactions", hi: "ट्रांज़ैक्शन पुनर्निर्मित करें" },
  "rd.reconstructing": { en: "Reconstructing...", hi: "पुनर्निर्माण जारी..." },
  "rd.delete": { en: "Delete", hi: "हटाएँ" },
  "rd.audioTitle": { en: "Original Audio Playback", hi: "मूल ऑडियो प्लेबैक" },
  "rd.audioSub": {
    en: "Streamed securely from backend storage with HTTP byte-range seeking. Original recording is preserved unchanged.",
    hi: "बैकएंड स्टोरेज से सुरक्षित रूप से स्ट्रीम किया गया। मूल रिकॉर्डिंग अपरिवर्तित सुरक्षित है।",
  },
  "rd.transcriptTitle": { en: "Speech-to-Text Transcript (Raw ASR Output)", hi: "स्पीच-टू-टेक्स्ट ट्रांसक्रिप्ट (मूल ASR आउटपुट)" },
  "rd.rerun": { en: "Re-run Transcription", hi: "पुनः ट्रांसक्राइब करें" },
  "rd.completed": { en: "Completed", hi: "पूर्ण" },
  "rd.failed": { en: "Failed", hi: "विफल" },
};

interface LanguageContextValue {
  lang: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "hi" ? "hi" : "en";
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const setLanguage = useCallback((next: AppLanguage) => setLang(next), []);
  const toggleLanguage = useCallback(
    () => setLang((prev) => (prev === "en" ? "hi" : "en")),
    []
  );

  const t = useCallback(
    (key: string, fallback?: string) => {
      const entry = TRANSLATIONS[key];
      if (!entry) return fallback ?? key;
      return entry[lang];
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLanguage, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used inside LanguageProvider");
  return ctx;
}
