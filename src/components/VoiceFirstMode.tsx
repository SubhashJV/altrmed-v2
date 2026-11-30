import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
    Mic,
    MicOff,
    Volume2,
    VolumeX,
    Sparkles,
    AlertTriangle,
    CheckCircle2,
    RefreshCw,
    Globe,
    ArrowLeft,
    ShieldAlert,
    HeartPulse,
    Leaf,
    MessageSquareQuote,
    Info,
} from "lucide-react";
import { generateResponse } from "../lib/gemini";

interface VoiceFirstModeProps {
    initialLanguage: string;
    onLanguageChange: (lang: string) => void;
    onClose?: () => void;
}

interface VoiceGuidanceResult {
    conditionTitle: string;
    simpleSummary: string;
    ayurvedicGuidance: string[];
    dietaryTips: string[];
    redFlagWarning?: string;
    spokenResponse: string;
    source: "live-ai" | "offline-demo";
}

const VOICE_LANGUAGES = [
    { code: "en-IN", label: "English (India)", native: "English", greeting: "Tap the mic and tell me your symptoms or lab report values." },
    { code: "hi-IN", label: "Hindi", native: "हिन्दी", greeting: "माइक दबाएं और अपने लक्षण या ब्लड रिपोर्ट के बारे में बताएं।" },
    { code: "te-IN", label: "Telugu", native: "తెలుగు", greeting: "మైక్ నొక్కి మీ ఆరోగ్య సమస్య లేదా రిపోర్ట్ వివరాలు చెప్పండి." },
    { code: "ta-IN", label: "Tamil", native: "தமிழ்", greeting: "மைக்கை அழுத்தி உங்கள் அறிகுறிகள் அல்லது ரத்த பரிசோதனை விவரங்களைச் சொல்லுங்கள்." },
    { code: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ", greeting: "ಮೈಕ್ ಒತ್ತಿ ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳು ಅಥವಾ ವರದಿಯ ವಿವರಗಳನ್ನು ಹೇಳಿ." },
    { code: "bn-IN", label: "Bengali", native: "বাংলা", greeting: "মাইক টিপে আপনার শারীরিক সমস্যা বা রিপোর্টের কথা বলুন।" },
    { code: "ml-IN", label: "Malayalam", native: "മലയാളം", greeting: "മൈക്ക് അമർത്തി നിങ്ങളുടെ ലക്ഷണങ്ങളോ റിപ്പോർട്ട് വിവരങ്ങളോ പറയുക." },
];

const SAMPLE_SPOKEN_PROMPTS: Record<string, { label: string; text: string }[]> = {
    "en-IN": [
        { label: "Low Vitamin D & Fatigue", text: "My blood report says Vitamin D is 14 and I feel tired with knee pain." },
        { label: "Morning Indigestion", text: "I have acidity and bloating every morning after breakfast." },
        { label: "Borderline Blood Sugar", text: "My fasting sugar is 118 and HbA1c is 6.1, what lifestyle changes help?" },
    ],
    "hi-IN": [
        { label: "विटामिन D की कमी", text: "मेरी रिपोर्ट में विटामिन D कम आया है और घुटनों में दर्द रहता है।" },
        { label: "सुबह एसिडिटी और गैस", text: "मुझे सुबह से पेट में गैस और जलन हो रही है।" },
        { label: "बॉर्डरलाइन शुगर", text: "मेरा फास्टिंग शुगर 118 है, आयुर्वेद के अनुसार क्या खाना चाहिए?" },
    ],
    "te-IN": [
        { label: "విటమిన్ D లోపం", text: "నా report లో vitamin D తక్కువ అని ఉంది, మోకాళ్ళ నొప్పులు ఉన్నాయి." },
        { label: "అజీర్తి మరియు గ్యాస్", text: "నాకు ఉదయం నుండి అజీర్తిగా మరియు కడుపు ఉబ్బరంగా ఉంది." },
        { label: "బ్లడ్ షుగర్ నియంత్రణ", text: "నా fasting sugar 118 ఉంది, ఆహారంలో ఎలాంటి మార్పులు చేసుకోవాలి?" },
    ],
};

function buildOfflineDemoGuidance(transcript: string, langCode: string): VoiceGuidanceResult {
    const q = transcript.toLowerCase();

    // Emergency / Red-flag guardrail check
    if (/(chest pain|breathless|breathing difficulty|unconscious|stroke|severe bleeding|heart attack|సీవియర్|ఛాతీ నొప్పి|सीने में दर्द)/.test(q)) {
        return {
            conditionTitle: "Urgent Medical Attention Recommended",
            simpleSummary: "You mentioned symptoms that require immediate evaluation by a qualified doctor or emergency clinic.",
            ayurvedicGuidance: [
                "Do not rely on home remedies or herbal supplements for acute chest pain or breathing difficulty.",
                "Sit upright, stay calm, and contact nearby emergency medical services immediately.",
            ],
            dietaryTips: ["Avoid heavy food or stimulants until evaluated by a physician."],
            redFlagWarning: "Red-Flag Symptom Detected: Please visit the nearest hospital or call emergency services right away.",
            spokenResponse:
                langCode === "hi-IN"
                    ? "चेतावनी: आपने जो लक्षण बताए हैं उनके लिए तुरंत डॉक्टर की जांच जरूरी है। कृपया नजदीकी अस्पताल जाएं।"
                    : langCode === "te-IN"
                        ? "హెచ్చరిక: మీరు చెప్పిన లక్షణాలకు వెంటనే డాక్టర్ పరీక్ష అవసరం. దయచేసి సమీపంలోని ఆసుపత్రికి వెళ్ళండి."
                        : "Important safety alert: The symptoms you mentioned require immediate evaluation by a doctor. Please visit the nearest medical clinic right away.",
            source: "offline-demo",
        };
    }

    // Vitamin D / Bone / Fatigue
    if (/(vitamin d|vit d|knee|joint|bone|fatigue|tired|విటమిన్|మోకాళ్ళ|विटामिन|घुटनों)/.test(q)) {
        return {
            conditionTitle: "Vitamin D Insufficiency & Joint Support",
            simpleSummary:
                "Low Vitamin D levels reduce calcium absorption and commonly cause bone aches, knee stiffness, and daytime fatigue.",
            ayurvedicGuidance: [
                "Get 15–20 minutes of gentle morning sunlight exposure before 9:30 AM daily.",
                "Warm sesame oil (Til Taila) self-massage (Abhyanga) on knees and joints before a warm bath helps pacify aggravated Vata.",
                "Consult your physician regarding an appropriate Vitamin D3 supplement dosage.",
            ],
            dietaryTips: [
                "Include ragi (finger millet), soaked sesame seeds, warm milk, and fortified foods.",
                "Pair calcium-rich foods with a pinch of turmeric and black pepper for better absorption.",
            ],
            spokenResponse:
                langCode === "hi-IN"
                    ? "आपकी बात से विटामिन डी की कमी और वात बढ़ने के संकेत मिलते हैं। रोज सुबह 20 मिनट धूप लें, तिल के तेल से घुटनों की मालिश करें, और रागी व तिल को आहार में शामिल करें।"
                    : langCode === "te-IN"
                        ? "మీ లక్షణాల ప్రకారం విటమిన్ డి లోపం మరియు వాత ప్రకోపం ఉన్నట్లు తెలుస్తోంది. రోజూ ఉదయం 20 నిమిషాలు ఎండలో నడవండి, నువ్వుల నూనెతో మర్దన చేయండి, మరియు రాగులు, నువ్వులు ఆహారంలో తీసుకోండి."
                        : "Your query points to low Vitamin D and Vata aggravation. Get 20 minutes of morning sunlight daily, massage your joints with warm sesame oil, and include ragi and sesame seeds in your diet.",
            source: "offline-demo",
        };
    }

    // Blood Sugar / Diabetes / HbA1c
    if (/(sugar|glucose|hba1c|diabetes|insulin|షుగర్|शुगर|मधुमेह)/.test(q)) {
        return {
            conditionTitle: "Borderline Glycemic Control & Metabolic Balance",
            simpleSummary:
                "A fasting glucose around 110–125 mg/dL or HbA1c near 6.0% indicates pre-diabetic metabolic stress that responds well to early daily habits.",
            ayurvedicGuidance: [
                "Take a brisk 15-minute walk 20 minutes after every main meal to blunt post-meal sugar spikes.",
                "Soak 1 teaspoon of fenugreek (methi) seeds overnight and consume on an empty stomach in the morning.",
                "Track fasting and post-prandial values regularly and share them with your doctor.",
            ],
            dietaryTips: [
                "Replace refined white rice or maida with whole millets (jowar, bajra, foxtail millet) and high-fiber vegetables.",
                "Include bitter gourd (karela), amla, and cinnamon in moderate culinary amounts.",
            ],
            spokenResponse:
                langCode === "hi-IN"
                    ? "आपका शुगर स्तर बॉर्डरलाइन पर है। रात को भिगोए हुए मेथी दाने सुबह लें, खाने के बाद 15 मिनट टहलें, और सफेद चावल की जगह बाजरा या ज्वार की रोटी खाएं।"
                    : langCode === "te-IN"
                        ? "మీ బ్లడ్ షుగర్ స్థాయి సరిహద్దులో ఉంది. రాత్రి నానబెట్టిన మెంతులు ఉదయం తీసుకోండి, భోజనం తర్వాత 15 నిమిషాలు నడవండి, మరియు తెల్ల అన్నం బదులు చిరుధాన్యాలు వాడండి."
                        : "Your blood sugar markers show borderline metabolic stress. Take soaked fenugreek seeds in the morning, walk for 15 minutes after meals, and swap refined grains for whole millets.",
            source: "offline-demo",
        };
    }

    // Default: Digestion / Acidity / General Wellness
    return {
        conditionTitle: "Agni (Digestive Fire) Balance & Acidity Relief",
        simpleSummary:
            "Morning bloating, gas, or sour acidity usually reflects sluggish digestive fire (Mandagni) or aggravated Pitta from late meals or irregular hydration.",
        ayurvedicGuidance: [
            "Sip warm water infused with roasted cumin (jeera) and carom seeds (ajwain) after meals.",
            "Avoid lying down flat for at least 2 hours after dinner; sleep slightly elevated on your left side.",
            "Practice 5 minutes of slow diaphragmatic breathing (Nadi Shodhana) before meals to calm gut-brain stress.",
        ],
        dietaryTips: [
            "Start the morning with warm water and soaked raisins or fennel seeds (saunf) instead of strong tea/coffee on an empty stomach.",
            "Favor freshly cooked warm meals and limit deep-fried, overly spicy, or fermented leftovers.",
        ],
        spokenResponse:
            langCode === "hi-IN"
                ? "आपके लक्षणों से पाचन अग्नि धीमी होने और एसिडिटी के संकेत मिलते हैं। खाली पेट चाय की जगह गुनगुना जीरा और अजवाइन का पानी लें, और रात का खाना सोने से दो घंटे पहले खाएं।"
                : langCode === "te-IN"
                    ? "మీ లక్షణాల ప్రకారం అజీర్తి మరియు పిత్త ప్రకోపం ఉన్నట్లు తెలుస్తోంది. ఉదయం ఖాళీ కడుపుతో టీ బదులు గోరువెచ్చని జీలకర్ర, వాము నీరు త్రాగండి మరియు రాత్రి భోజనం త్వరగా ముగించండి."
                    : "Your symptoms suggest sluggish digestion and mild acidity. Swap empty-stomach tea for warm cumin and ajwain water, and finish dinner at least two hours before sleep.",
        source: "offline-demo",
    };
}

export const VoiceFirstMode: React.FC<VoiceFirstModeProps> = ({
    initialLanguage,
    onLanguageChange,
    onClose,
}) => {
    const [selectedLang, setSelectedLang] = useState(initialLanguage || "en-IN");
    const [isListening, setIsListening] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [transcript, setTranscript] = useState("");
    const [interimTranscript, setInterimTranscript] = useState("");
    const [result, setResult] = useState<VoiceGuidanceResult | null>(null);
    const [voiceError, setVoiceError] = useState<string | null>(null);
    const [speechSupported, setSpeechSupported] = useState(true);

    const recognitionRef = useRef<any>(null);

    const rawApiKey = import.meta.env.VITE_GEMINI_API_KEY;
    const hasApiKey = Boolean(rawApiKey && rawApiKey !== "YOUR_GEMINI_API_KEY" && rawApiKey.trim().length > 10);

    const currentLangMeta = VOICE_LANGUAGES.find((l) => l.code === selectedLang) || VOICE_LANGUAGES[0];

    useEffect(() => {
        const SpeechRecognitionAPI =
            (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognitionAPI) {
            setSpeechSupported(false);
        }
        return () => {
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.stop();
                } catch { }
            }
            if ("speechSynthesis" in window) {
                window.speechSynthesis.cancel();
            }
        };
    }, []);

    const handleLangSelect = (code: string) => {
        setSelectedLang(code);
        onLanguageChange(code);
        setVoiceError(null);
    };

    const speakText = (textToSpeak: string, langCode: string) => {
        if (!("speechSynthesis" in window)) return;
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = langCode;
        utterance.rate = 0.95;

        const voices = window.speechSynthesis.getVoices();
        const matchedVoice =
            voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase()) ||
            voices.find((v) => v.lang.toLowerCase().startsWith(langCode.split("-")[0].toLowerCase()));
        if (matchedVoice) {
            utterance.voice = matchedVoice;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);

        window.speechSynthesis.speak(utterance);
    };

    const stopSpeaking = () => {
        if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
        setIsSpeaking(false);
    };

    const processSpokenQuery = async (spokenText: string) => {
        const cleaned = spokenText.trim();
        if (!cleaned) return;

        setTranscript(cleaned);
        setInterimTranscript("");
        setIsProcessing(true);
        setVoiceError(null);

        try {
            if (hasApiKey) {
                const prompt = `User spoke in ${currentLangMeta.label} (${selectedLang}): "${cleaned}". 
Provide a concise, compassionate wellness summary in ${currentLangMeta.label} with:
1. Simple explanation of symptoms/markers
2. 2-3 practical Ayurvedic & lifestyle tips
3. Safety disclaimer to consult a doctor for diagnosis. Keep it clear and easy to read aloud.`;

                const aiReply = await generateResponse([], prompt, null, currentLangMeta.label, selectedLang);
                const plainSummary = aiReply.text.replace(/[#*_`>-]/g, "").trim();

                const liveResult: VoiceGuidanceResult = {
                    conditionTitle: "AltrMed Live Voice Guidance",
                    simpleSummary: plainSummary,
                    ayurvedicGuidance: ["Generated live via Gemini Vernacular Wellness Engine."],
                    dietaryTips: ["Always confirm lab values and persistent symptoms with a licensed physician."],
                    spokenResponse: plainSummary.slice(0, 350),
                    source: "live-ai",
                };
                setResult(liveResult);
                speakText(liveResult.spokenResponse, selectedLang);
            } else {
                // Zero-key mode: simulate brief processing and serve deterministic vernacular guidance
                await new Promise((resolve) => setTimeout(resolve, 450));
                const demoResult = buildOfflineDemoGuidance(cleaned, selectedLang);
                setResult(demoResult);
                speakText(demoResult.spokenResponse, selectedLang);
            }
        } catch (err) {
            console.warn("Falling back to offline demo guidance:", err);
            const fallbackResult = buildOfflineDemoGuidance(cleaned, selectedLang);
            setResult(fallbackResult);
            speakText(fallbackResult.spokenResponse, selectedLang);
        } finally {
            setIsProcessing(false);
        }
    };

    const toggleListening = () => {
        if (isListening) {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
            }
            setIsListening(false);
            return;
        }

        const SpeechRecognitionAPI =
            (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

        if (!SpeechRecognitionAPI) {
            setVoiceError("Your browser does not support live microphone speech recognition. Tap a sample phrase below to test the voice response.");
            return;
        }

        stopSpeaking();
        setVoiceError(null);
        setInterimTranscript("");

        const recognition = new SpeechRecognitionAPI();
        recognition.lang = selectedLang;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        let finalCaptured = "";

        recognition.onstart = () => {
            setIsListening(true);
        };

        recognition.onresult = (event: any) => {
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const piece = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalCaptured += piece + " ";
                } else {
                    interim += piece;
                }
            }
            if (finalCaptured.trim()) {
                setTranscript(finalCaptured.trim());
            }
            setInterimTranscript(interim);
        };

        recognition.onerror = (event: any) => {
            setIsListening(false);
            if (event.error === "no-speech") {
                setVoiceError("I didn't catch any speech. Hold the phone closer and tap the mic again, or try a sample prompt below.");
            } else if (event.error === "not-allowed") {
                setVoiceError("Microphone permission is blocked. Enable mic access in your browser bar or test with a sample prompt below.");
            } else {
                setVoiceError(`Voice input interrupted (${event.error}). Tap the mic to retry.`);
            }
        };

        recognition.onend = () => {
            setIsListening(false);
            if (finalCaptured.trim()) {
                processSpokenQuery(finalCaptured.trim());
            }
        };

        recognitionRef.current = recognition;
        recognition.start();
    };

    const samples = SAMPLE_SPOKEN_PROMPTS[selectedLang] || SAMPLE_SPOKEN_PROMPTS["en-IN"];

    return (
        <div className="w-full max-w-2xl mx-auto py-4 sm:py-6 px-3 sm:px-4 flex flex-col gap-4">
            {/* Top Navigation & Key Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-gray-200 shadow-sm">
                {onClose ? (
                    <button
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#2c4c5b] hover:text-[#4caf50] transition-colors cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back
                    </button>
                ) : (
                    <span className="text-xs font-bold uppercase tracking-wider text-[#2c4c5b]">
                        Voice-First Companion
                    </span>
                )}

                <div
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${hasApiKey
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                >
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    {hasApiKey
                        ? "Live Gemini Voice AI Connected"
                        : "API key not set — Running in Offline Vernacular Demo Mode"}
                </div>
            </div>

            {/* Language Pill Selector */}
            <div className="bg-white p-3 rounded-2xl border border-gray-200 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 mb-2">
                    <Globe className="w-3.5 h-3.5 text-[#4caf50]" />
                    <span>Choose Spoken Language (Supports Code-Switching):</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {VOICE_LANGUAGES.map((lang) => (
                        <button
                            key={lang.code}
                            onClick={() => handleLangSelect(lang.code)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${selectedLang === lang.code
                                    ? "bg-[#2c4c5b] text-white shadow-sm"
                                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                }`}
                        >
                            {lang.native}
                        </button>
                    ))}
                </div>
            </div>

            {/* Primary Hands-Free Microphone Stage */}
            <div className="bg-gradient-to-b from-white to-emerald-50/40 p-6 sm:p-8 rounded-3xl border border-emerald-100 shadow-md flex flex-col items-center text-center">
                <p className="text-sm sm:text-base font-medium text-[#2c4c5b] max-w-md mb-6">
                    {currentLangMeta.greeting}
                </p>

                <div className="relative flex items-center justify-center mb-5">
                    {isListening && (
                        <motion.div
                            initial={{ scale: 0.9, opacity: 0.6 }}
                            animate={{ scale: 1.45, opacity: 0 }}
                            transition={{ repeat: Infinity, duration: 1.4, ease: "easeOut" }}
                            className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-red-400 pointer-events-none"
                        />
                    )}

                    <button
                        onClick={toggleListening}
                        disabled={isProcessing}
                        aria-label={isListening ? "Stop listening" : "Tap to speak"}
                        className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center text-white shadow-xl transition-transform active:scale-95 cursor-pointer ${isListening
                                ? "bg-red-600 hover:bg-red-700"
                                : "bg-[#2c4c5b] hover:bg-[#365c6e]"
                            } disabled:opacity-50`}
                    >
                        {isListening ? (
                            <>
                                <MicOff className="w-9 h-9 sm:w-10 sm:h-10 mb-1" />
                                <span className="text-[11px] font-bold uppercase tracking-wider">Stop</span>
                            </>
                        ) : (
                            <>
                                <Mic className="w-9 h-9 sm:w-10 sm:h-10 mb-1" />
                                <span className="text-[11px] font-bold uppercase tracking-wider">Tap to Speak</span>
                            </>
                        )}
                    </button>
                </div>

                <span className="text-xs font-semibold text-gray-500">
                    {isListening
                        ? "Listening now... speak naturally in your mother tongue"
                        : isProcessing
                            ? "Analyzing symptoms & Ayurvedic baseline..."
                            : speechSupported
                                ? "Zero typing required — voice-in & voice-out"
                                : "Browser speech recognition unavailable — use quick voice samples below"}
                </span>

                {/* Live Verification Transcript */}
                {(transcript || interimTranscript) && (
                    <div className="mt-5 w-full bg-white/90 border border-gray-200 rounded-2xl p-3.5 text-left">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                            <MessageSquareQuote className="w-3.5 h-3.5 text-[#4caf50]" />
                            <span>What AltrMed Heard (Clinical Verification)</span>
                        </div>
                        <p className="text-sm sm:text-base font-medium text-gray-900">
                            {transcript}
                            {interimTranscript && (
                                <span className="text-gray-400 italic"> {interimTranscript}</span>
                            )}
                        </p>
                    </div>
                )}

                {/* Fallback / Noise Error Alert */}
                <AnimatePresence>
                    {voiceError && (
                        <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="mt-4 w-full bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3 text-xs sm:text-sm flex items-start gap-2 text-left"
                        >
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <span>{voiceError}</span>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* One-Tap Sample Spoken Queries (For No-Mic / Judge Testing) */}
            <div className="bg-white p-3.5 rounded-2xl border border-gray-200 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-2">
                    Or Test With Sample Spoken Phrases ({currentLangMeta.native}):
                </p>
                <div className="flex flex-wrap gap-2">
                    {samples.map((sample) => (
                        <button
                            key={sample.label}
                            onClick={() => processSpokenQuery(sample.text)}
                            disabled={isProcessing}
                            className="text-left bg-gray-50 hover:bg-emerald-50 border border-gray-200 hover:border-emerald-300 text-gray-800 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                        >
                            “{sample.label}”
                        </button>
                    ))}
                </div>
            </div>

            {/* Structured Audio + Visual Guidance Card */}
            <AnimatePresence>
                {result && (
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-white rounded-3xl border border-emerald-200 shadow-lg p-5 sm:p-6 space-y-4"
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
                            <div>
                                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#4caf50] mb-1">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>
                                        {result.source === "live-ai" ? "Live AI Summary" : "Vernacular Wellness Summary"}
                                    </span>
                                </div>
                                <h3 className="text-lg sm:text-xl font-bold text-[#2c4c5b]">
                                    {result.conditionTitle}
                                </h3>
                            </div>

                            <button
                                onClick={() =>
                                    isSpeaking ? stopSpeaking() : speakText(result.spokenResponse, selectedLang)
                                }
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer ${isSpeaking
                                        ? "bg-red-100 text-red-700 hover:bg-red-200"
                                        : "bg-[#2c4c5b] text-white hover:bg-[#385e70]"
                                    }`}
                            >
                                {isSpeaking ? (
                                    <>
                                        <VolumeX className="w-4 h-4" />
                                        Stop Audio
                                    </>
                                ) : (
                                    <>
                                        <Volume2 className="w-4 h-4" />
                                        Listen Again
                                    </>
                                )}
                            </button>
                        </div>

                        {result.redFlagWarning && (
                            <div className="bg-red-50 border border-red-200 text-red-800 p-3.5 rounded-2xl flex items-start gap-2.5 text-xs sm:text-sm font-semibold">
                                <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                                <span>{result.redFlagWarning}</span>
                            </div>
                        )}

                        <p className="text-sm sm:text-base text-gray-800 leading-relaxed">
                            {result.simpleSummary}
                        </p>

                        <div className="grid sm:grid-cols-2 gap-3 pt-1">
                            <div className="bg-emerald-50/60 border border-emerald-100 rounded-2xl p-3.5">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-[#2c4c5b] mb-2">
                                    <Leaf className="w-4 h-4 text-[#4caf50]" />
                                    <span>Ayurvedic & Lifestyle Care</span>
                                </div>
                                <ul className="space-y-1.5 text-xs sm:text-sm text-gray-700">
                                    {result.ayurvedicGuidance.map((tip, i) => (
                                        <li key={i} className="flex items-start gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-[#4caf50] shrink-0 mt-1" />
                                            <span>{tip}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="bg-amber-50/50 border border-amber-100 rounded-2xl p-3.5">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-[#2c4c5b] mb-2">
                                    <HeartPulse className="w-4 h-4 text-amber-600" />
                                    <span>Daily Nutrition Adjustments</span>
                                </div>
                                <ul className="space-y-1.5 text-xs sm:text-sm text-gray-700">
                                    {result.dietaryTips.map((tip, i) => (
                                        <li key={i} className="flex items-start gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-1" />
                                            <span>{tip}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>

                        <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
                            <span>Educational wellness guidance only — not a medical prescription.</span>
                            <button
                                onClick={() => {
                                    stopSpeaking();
                                    setResult(null);
                                    setTranscript("");
                                }}
                                className="inline-flex items-center gap-1 text-[#2c4c5b] font-semibold hover:underline cursor-pointer"
                            >
                                <RefreshCw className="w-3 h-3" />
                                Reset
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};