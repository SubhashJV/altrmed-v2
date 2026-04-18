import { useState, useRef, useEffect, useMemo } from "react";
import { Disclaimer } from "./components/Disclaimer";
import { ChatMessage } from "./components/ChatMessage";
import { InputArea } from "./components/InputArea";
import { AdminPanel } from "./components/AdminPanel";
import { generateResponse } from "./lib/gemini";
import { Leaf, Download, Loader2, LogIn, LogOut, Navigation, Lock, Activity } from "lucide-react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import Markdown from "react-markdown";
import { auth, googleProvider, db } from "./firebase";
import { signInWithPopup, signOut, onAuthStateChanged, User } from "firebase/auth";
import { doc, onSnapshot, collection, setDoc, getDocs, query, where, getDoc, increment } from "firebase/firestore";
import { translations } from "./lib/translations";

export const LotusLogo = ({ className = "w-8 h-8" }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} style={{ filter: 'drop-shadow(0 4px 3px rgb(0 0 0 / 0.07)) drop-shadow(0 2px 2px rgb(0 0 0 / 0.06))' }}>
    <path d="M50 95 C 0 85, -10 45, 20 45 C 30 55, 40 75, 50 95 Z" fill="#2e7d32" />
    <path d="M50 95 C 100 85, 110 45, 80 45 C 70 55, 60 75, 50 95 Z" fill="#4caf50" />
    <path d="M50 95 C 10 85, 10 35, 35 30 C 40 55, 45 75, 50 95 Z" fill="#66bb6a" />
    <path d="M50 95 C 90 85, 90 35, 65 30 C 60 55, 55 75, 50 95 Z" fill="#81c784" />
    <path d="M50 95 C 25 85, 25 25, 50 15 C 75 25, 75 85, 50 95 Z" fill="#a5d6a7" />
  </svg>
);

const LANGUAGES = [
  { code: "en-IN", name: "English (India)" },
  { code: "hi-IN", name: "हिन्दी (Hindi)" },
  { code: "bn-IN", name: "বাংলা (Bengali)" },
  { code: "te-IN", name: "తెలుగు (Telugu)" },
  { code: "ta-IN", name: "தமிழ் (Tamil)" },
  { code: "kn-IN", name: "ಕನ್ನಡ (Kannada)" },
  { code: "ml-IN", name: "മലയാളം (Malayalam)" },
];

function categorizeIntent(text: string): string {
  const lowerText = text.toLowerCase();
  if (/(skin|acne|pimple|glow|face|rash|eczema|moisturizer|complexion)/.test(lowerText)) return "Skin Care";
  if (/(stress|anxiety|sleep|depression|mood|focus|calm|mental|panic)/.test(lowerText)) return "Mental Wellness";
  if (/(stomach|gut|digest|bloat|gas|acid|reflux|bowel|constipation|diarrhea)/.test(lowerText)) return "Digestion";
  if (/(hair|fall|dandruff|scalp|bald|growth)/.test(lowerText)) return "Hair Care";
  if (/(ayurveda|dosha|vata|pitta|kapha|ashwagandha|triphala|herb|natural remedy)/.test(lowerText)) return "Ayurveda";
  return "General Health";
}

export default function App() {
  const [isLoadingAds, setIsLoadingAds] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]); 
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [language, setLanguage] = useState(LANGUAGES[0].code);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [ads, setAds] = useState<any[]>([]);
  const [userPinCode, setUserPinCode] = useState("");
  const [loadedPins, setLoadedPins] = useState<Set<string>>(new Set());
  const [isLocating, setIsLocating] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const summaryContainerRef = useRef<HTMLDivElement>(null);

  const t = translations[language] || translations["en-IN"];

  const locateUser = (silent = false) => {
    if (!navigator.geolocation) {
      if (!silent) alert("Geolocation is not supported by your browser");
      return;
    }
    console.log("Starting geolocation request...");
    
    // Debug: Check if geolocation is actually allowed by policy
    if ((document as any).featurePolicy && !(document as any).featurePolicy.allowsFeature('geolocation')) {
      console.warn("Feature Policy: Geolocation is explicitly DISALLOWED in this document.");
    }

    setIsLocating(true);

    // Add timeout for the fetch request
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 second timeout for API

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`, {
            signal: controller.signal
          });
          clearTimeout(timeoutId);
          
          const data = await response.json();
          if (data && data.address && data.address.postcode) {
            setUserPinCode(data.address.postcode);
          } else {
            if (!silent) alert("Could not determine PIN code from your location.");
          }
        } catch (error: any) {
          clearTimeout(timeoutId);
          console.error("Error fetching location:", error);
          if (!silent) {
            if (error.name === 'AbortError') {
              alert("Location request timed out. Please try again or enter manually.");
            } else {
              alert("Failed to get location details.");
            }
          }
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        console.error("Geolocation error:", error);
        setIsLocating(false);
        if (!silent) {
          if (error.code === error.TIMEOUT) {
            alert("Getting your location took too long. Please try again or enter manually.");
          } else {
            alert("Could not get your location. Please ensure location permissions are granted.");
          }
        }
      },
      {
        enableHighAccuracy: false, // Don't wait for GPS lock, use faster cell/wifi location
        timeout: 10000, // 10 second timeout for getting coordinates
        maximumAge: 300000 // Accept cached locations up to 5 minutes old
      }
    );
  };

  const hasLocatedRef = useRef(false);

  const fetchAds = async (pin?: string) => {
    const targetPin = pin || "default";
    
    // Skip if already loaded in this session except for generic refresh
    if (pin && loadedPins.has(targetPin)) return;

    setIsLoadingAds(true);
    try {
      let adsList: any[] = [];
      
      if (pin) {
        // Fetch specific PIN prefix ads
        const q = query(collection(db, "ads"), where("pinCode", "==", targetPin));
        const adsSnap = await getDocs(q);
        adsList = adsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        setAds(prev => {
          const filtered = prev.filter(a => a.pinCode !== targetPin);
          return [...filtered, ...adsList];
        });
        
        setLoadedPins(prev => {
          const next = new Set(prev);
          next.add(targetPin);
          return next;
        });
      } else {
        // Generic refresh/admin view: fetch ALL ads
        const collectionRef = collection(db, "ads");
        const adsSnap = await getDocs(collectionRef);
        adsList = adsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setAds(adsList);
        
        // Mark all pins as loaded to prevent redundant fetches
        const pins = new Set(adsList.map(a => a.pinCode));
        setLoadedPins(pins);
      }
    } catch (error: any) {
      if (error?.message?.includes("Quota exceeded")) {
        console.warn("Firestore Quota reached for the day. Regional ads may not load.");
      } else {
        console.error("Error fetching ads:", error);
      }
    } finally {
      setIsLoadingAds(false);
    }
  };

  useEffect(() => {
    // Automatically try to locate the user on load silently
    if (!hasLocatedRef.current) {
      locateUser(true);
      hasLocatedRef.current = true;
    }
    fetchAds("default");
  }, []);

  // Fetch regional ads when PIN is determined
  useEffect(() => {
    if (userPinCode && userPinCode.length >= 4) {
      const pinPrefix = userPinCode.substring(0, 4).toLowerCase() + "xx";
      fetchAds(pinPrefix);
    }
  }, [userPinCode]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      
      if (!currentUser) {
        setIsAdmin(false);
        return;
      }

      if (currentUser.email === "jvsubhash@gmail.com") {
        setIsAdmin(true);
      } else if (currentUser.email && currentUser.emailVerified) {
        try {
          // Optimization: Check for admin status
          const adminDoc = await getDoc(doc(db, "admins", currentUser.email));
          setIsAdmin(adminDoc.exists());
        } catch (error) {
          console.error("Error checking admin status:", error);
          setIsAdmin(false);
        }
      }

      // Sync user profile once on login
      try {
        const userRef = doc(db, "users", currentUser.uid);
        
        // Fetch existing profile to restore PIN code
        const userDoc = await getDoc(userRef);
        let currentPin = userPinCode;
        if (userDoc.exists()) {
          const userData = userDoc.data();
          if (userData.pinCode && !currentPin) {
            currentPin = userData.pinCode;
            setUserPinCode(currentPin);
            lastSyncedPin.current = currentPin;
          }
        }

        // If still no PIN after DB fetch, try one more silent locate as authenticated user
        if (!currentPin) {
          locateUser(true);
        }

        // Update last login
        await setDoc(userRef, {
          email: currentUser.email,
          lastLogin: new Date().toISOString()
        }, { merge: true });
      } catch (error: any) {
        if (error?.message?.includes("Quota exceeded")) {
          console.warn("Firestore Quota reached. User session data not synced.");
        } else {
          console.error("Error saving user data:", error);
        }
      }
    });

    return () => {
      unsubscribeAuth();
    };
  }, []);

  // Sync PIN code to user profile for analytics
  const lastSyncedPin = useRef<string>("");
  useEffect(() => {
    if (user && userPinCode && userPinCode !== lastSyncedPin.current) {
      setDoc(doc(db, "users", user.uid), {
        pinCode: userPinCode,
        lastActive: new Date().toISOString()
      }, { merge: true })
      .then(() => {
        lastSyncedPin.current = userPinCode;
      })
      .catch((err: any) => {
        if (err?.message?.includes("Quota exceeded")) {
           // Silently ignore quota errors for background sync
           console.warn("Quota reached; PIN not synced.");
        } else {
           console.error(err);
        }
      });
    }
  }, [user, userPinCode]);

  const relevantAds = useMemo(() => {
    // If no pin code at all, we could still show default ads
    if (!userPinCode || userPinCode.length < 4) {
      return ads.filter(ad => ad.pinCode === "default");
    }
    
    const prefix = userPinCode.substring(0, 4).toLowerCase();
    const locationAds = ads.filter(ad => ad.pinCode && ad.pinCode.toLowerCase().startsWith(prefix));
    
    // If we have specific ads for this PIN, use them
    if (locationAds.length > 0) return locationAds;
    
    // Otherwise, fall back to default ads
    return ads.filter(ad => ad.pinCode === "default");
  }, [ads, userPinCode]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async (text: string, image: File | null) => {
    const imageUrl = image ? URL.createObjectURL(image) : undefined;
    
    const newUserMessage = {
      role: "user",
      text,
      imageUrl,
    };
    
    setMessages((prev) => [...prev, newUserMessage]);
    setIsLoading(true);

    try {
      const langName = LANGUAGES.find((l) => l.code === language)?.name || "English";
      
      // Privacy-First Intent Tracking
      if (userPinCode && userPinCode.length >= 4) {
        const prefix = userPinCode.substring(0, 4) + "xx";
        const category = categorizeIntent(text);
        const intentRef = doc(db, "regional_interests", prefix);
        setDoc(intentRef, { [category]: increment(1) }, { merge: true }).catch(err => console.error("Intent tracking error:", err));
      }

      const response = await generateResponse(history, text, image, langName, language);
      
      setHistory(response.newHistory);
      setMessages((prev) => [
        ...prev,
        { role: "model", text: response.text },
      ]);
    } catch (error: any) {
      console.error("Error generating response:", error);
      let errorMessage = "I'm sorry, I encountered an error processing your request. Please try again.";
      
      const errorStr = typeof error === 'string' ? error : (error?.message || "");
      
      if (errorStr.includes("429") || errorStr.includes("RESOURCE_EXHAUSTED") || error?.status === 429) {
        errorMessage = "API quota exceeded. Please try again later or check your Gemini API billing details.";
      } else if (errorStr.includes("timed out")) {
        errorMessage = "The request timed out. The server might be busy. Please try again.";
      } else if (errorStr.includes("502") || errorStr.includes("Bad Gateway") || errorStr.includes("<html>")) {
        errorMessage = "The server is temporarily busy (Gateway Error). Please try sending your message again in a moment.";
      } else if (errorStr) {
        // Optionally include the actual error message for debugging, but truncate if it looks like HTML
        const cleanMsg = errorStr.includes("<html>") ? "Gateway Error" : errorStr;
        errorMessage = `Error: ${cleanMsg}. Please try again.`;
      }
      
      setMessages((prev) => [
        ...prev,
        { role: "model", text: errorMessage },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (history.length === 0) return;
    
    setIsGeneratingPdf(true);
    try {
      // Use the already filtered relevantAds which handle prefix normalization
      const targetAds = [...relevantAds];

      // Wait for React to render the hidden div
      setTimeout(async () => {
        if (!summaryContainerRef.current) {
          setIsGeneratingPdf(false);
          return;
        }
        
        try {
          const pdf = new jsPDF("p", "pt", "a4");
          
          const pdfWidth = pdf.internal.pageSize.getWidth(); // 595.28
          const pdfHeight = pdf.internal.pageSize.getHeight(); // 841.89
          
          // Layout dimensions
          const headerHeight = 90;
          const footerHeight = 90;
          const leftMargin = 40;
          const contentWidth = 380; 
          const rightSidebarX = leftMargin + contentWidth + 20; // 440
          const rightSidebarWidth = pdfWidth - rightSidebarX - 20; // 135.28
          const contentHeight = pdfHeight - headerHeight - footerHeight;
          
          const sidebarAdW = rightSidebarWidth;
          const sidebarAdH = (contentHeight - 20) / 2 - 10; 
          const bannerAdW = pdfWidth - 40; // Full width (20pt margins)
          const bannerAdH = headerHeight - 15; // Increased height to fill top/bottom areas

          // Helper to fit image to exact container ratio without stretching
          const fitImageToRatio = (base64: string, targetW: number, targetH: number): Promise<string> => {
            return new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                const cropCanvas = document.createElement('canvas');
                const scale = 3; // High resolution for PDF
                cropCanvas.width = targetW * scale;
                cropCanvas.height = targetH * scale;
                const ctx = cropCanvas.getContext('2d');
                if (!ctx) {
                  resolve(base64);
                  return;
                }
                
                // Fill background with white
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
                
                const imgRatio = img.width / img.height;
                const targetRatio = targetW / targetH;
                
                let drawW = cropCanvas.width;
                let drawH = cropCanvas.height;
                let drawX = 0;
                let drawY = 0;
                
                if (imgRatio > targetRatio) {
                  // Image is wider, scale width to match, pad height
                  drawW = cropCanvas.width;
                  drawH = img.height * (cropCanvas.width / img.width);
                  drawX = 0;
                  drawY = (cropCanvas.height - drawH) / 2;
                } else {
                  // Image is taller, scale height to match, pad width
                  drawH = cropCanvas.height;
                  drawW = img.width * (cropCanvas.height / img.height);
                  drawY = 0;
                  drawX = (cropCanvas.width - drawW) / 2;
                }
                
                ctx.drawImage(img, drawX, drawY, drawW, drawH);
                resolve(cropCanvas.toDataURL('image/jpeg', 0.95));
              };
              img.onerror = () => resolve(base64);
              img.src = base64;
            });
          };

          // Process ads in parallel
          const processedAds: Record<string, string> = {};
          await Promise.all(targetAds.map(async (ad) => {
            if (!ad.region) return;
            let targetW = sidebarAdW - 4; // -4 for frame padding
            let targetH = sidebarAdH - 4;
            // a and d are banners (header/footer)
            if (ad.region.endsWith('a') || ad.region.endsWith('d')) { 
              targetW = bannerAdW - 4; 
              targetH = bannerAdH - 4; 
            }
            processedAds[ad.region] = await fitImageToRatio(ad.imageBase64, targetW, targetH);
          }));

          const drawAds = (pagePdf: any, pageNum: number) => {
            // 1. Draw Elegant Shaded Backgrounds for Ad Areas
            pagePdf.setFillColor(249, 250, 251); // Very light gray
            
            // Header Shading
            pagePdf.rect(0, 0, pdfWidth, headerHeight, 'F');
            
            // Footer Shading
            pagePdf.rect(0, pdfHeight - footerHeight, pdfWidth, footerHeight, 'F');
            
            // Sidebar Shading
            pagePdf.rect(rightSidebarX - 10, 0, pdfWidth - rightSidebarX + 10, pdfHeight, 'F');

            // 2. Draw Separator Lines (Mirror squared C shape boundary)
            pagePdf.setDrawColor(229, 231, 235); // gray-200
            pagePdf.setLineWidth(1);
            
            // Vertical boundary line (only between header and footer)
            pagePdf.line(rightSidebarX - 10, headerHeight, rightSidebarX - 10, pdfHeight - footerHeight);
            
            // Horizontal header boundary line (stops at sidebar)
            pagePdf.line(0, headerHeight, rightSidebarX - 10, headerHeight);
            
            // Horizontal footer boundary line (stops at sidebar)
            pagePdf.line(0, pdfHeight - footerHeight, rightSidebarX - 10, pdfHeight - footerHeight);

            // 3. Sidebar Header Text
            pagePdf.setFontSize(8);
            pagePdf.setTextColor(156, 163, 175); // gray-400
            pagePdf.setFont("helvetica", "bold");
            pagePdf.text("ADVERTISEMENT", rightSidebarX, headerHeight + 15);

            const drawFramedAd = (base64Data: string, x: number, y: number, w: number, h: number, alias: string, label?: string) => {
              try {
                if (label) {
                  pagePdf.setFontSize(7);
                  pagePdf.setTextColor(156, 163, 175);
                  pagePdf.setFont("helvetica", "bold");
                  pagePdf.text(label, x, y - 4);
                }
                // Draw frame
                pagePdf.setFillColor(255, 255, 255);
                pagePdf.setDrawColor(209, 213, 219); // gray-300
                pagePdf.setLineWidth(0.5);
                pagePdf.rect(x, y, w, h, 'FD'); // Fill and stroke
                // Draw image inside frame (2pt padding)
                pagePdf.addImage(base64Data, "JPEG", x + 2, y + 2, w - 4, h - 4, alias);
              } catch (e) {
                console.error("Error adding ad image to PDF:", e);
              }
            };

            if (pageNum <= 4) {
              const prefix = pageNum.toString();
              
              // Header (a) - Positioned at the very top with 20pt side margins
              const adA = processedAds[`${prefix}a`];
              if (adA) drawFramedAd(adA, 20, 10, bannerAdW, bannerAdH, `ad${prefix}a`, "ADVERTISEMENT");

              // Right Top (b)
              const adB = processedAds[`${prefix}b`];
              if (adB) drawFramedAd(adB, rightSidebarX, headerHeight + 25, sidebarAdW, sidebarAdH, `ad${prefix}b`);

              // Right Bottom (c)
              const adC = processedAds[`${prefix}c`];
              if (adC) drawFramedAd(adC, rightSidebarX, headerHeight + 25 + sidebarAdH + 10, sidebarAdW, sidebarAdH, `ad${prefix}c`);

              // Footer (d) - Positioned at the very bottom with 20pt side margins
              const adD = processedAds[`${prefix}d`];
              if (adD) drawFramedAd(adD, 20, pdfHeight - footerHeight + 10, bannerAdW, bannerAdH, `ad${prefix}d`, "ADVERTISEMENT");
            } else {
              // Beyond page 4, just show labels
              pagePdf.setFontSize(7);
              pagePdf.setTextColor(156, 163, 175);
              pagePdf.setFont("helvetica", "bold");
              pagePdf.text("ADVERTISEMENT", leftMargin, 20);
              pagePdf.text("ADVERTISEMENT", leftMargin, pdfHeight - footerHeight + 20);
            }
          };

          // Use html2canvas approach again
          const canvas = await html2canvas(summaryContainerRef.current, {
            scale: 2, // Slightly higher scale for better text
            useCORS: true,
            logging: false,
            windowWidth: contentWidth,
            width: contentWidth
          });
          
          const imgData = canvas.toDataURL("image/jpeg", 0.95);
          
          const chatImgHeight = (canvas.height * contentWidth) / canvas.width;
          
          let heightLeft = chatImgHeight;
          let position = 0;

          // First page
          let currentPage = 1;
          pdf.addImage(imgData, "JPEG", leftMargin, headerHeight + position, contentWidth, chatImgHeight);
          drawAds(pdf, currentPage);
          heightLeft -= contentHeight;

          // Subsequent pages
          while (heightLeft > 0) {
            position -= contentHeight;
            currentPage++;
            pdf.addPage();
            pdf.addImage(imgData, "JPEG", leftMargin, headerHeight + position, contentWidth, chatImgHeight);
            drawAds(pdf, currentPage);
            heightLeft -= contentHeight;
          }
          
          if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
            const dataUri = pdf.output('datauristring');
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = dataUri;
            a.download = "consultation-report.pdf";
            a.target = "_blank";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          } else {
            pdf.save("consultation-report.pdf");
          }
          setIsGeneratingPdf(false);

          // Increment PDF downloads count for the user
          if (user) {
            import("firebase/firestore").then(({ doc, increment, setDoc }) => {
              setDoc(doc(db, "users", user.uid), {
                pdfDownloads: increment(1),
                lastActive: new Date().toISOString()
              }, { merge: true }).catch(console.error);
            });
          }
          
        } catch (err) {
          console.error("PDF generation error:", err);
          alert("Failed to generate PDF.");
          setIsGeneratingPdf(false);
        }
      }, 50);
      
    } catch (error: any) {
      console.error("Error generating PDF:", error);
      alert("Failed to generate PDF summary.");
      setIsGeneratingPdf(false);
    }
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  return (
    <div className="flex flex-col h-full h-[100dvh] bg-gray-50 font-sans overflow-hidden">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-2 py-2 sm:px-4 sm:py-3 flex items-center justify-between shadow-sm z-10">
        <div className="flex items-center gap-2">
          <LotusLogo className="w-8 h-8" />
          <h1 className="text-2xl font-bold text-[#2c4c5b] hidden sm:block tracking-tight">
            Altr<span className="text-[#4caf50]">Med</span>
          </h1>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 relative">
            <span className="hidden md:inline text-sm text-gray-500 font-medium">{t.location}</span>
            <div className="relative flex items-center">
              <input
                type="text"
                placeholder={t.pinCode}
                value={userPinCode}
                onChange={(e) => setUserPinCode(e.target.value)}
                className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-[#2c4c5b] focus:border-[#2c4c5b] block p-2 w-20 md:w-28 pr-8"
                title="Enter your PIN code for local offers in your summary"
              />
              <button
                onClick={() => locateUser(false)}
                disabled={isLocating}
                className="absolute right-2 text-gray-400 hover:text-[#2c4c5b] transition-colors"
                title="Locate me"
              >
                {isLocating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-[#2c4c5b] focus:border-[#2c4c5b] block p-2"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
          
          <button
            onClick={handleDownloadPdf}
            disabled={messages.length === 0 || isGeneratingPdf}
            className="flex items-center gap-1 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
            title="Download Summary PDF"
          >
            {isGeneratingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="hidden sm:inline">{t.summary}</span>
          </button>

          <button 
            onClick={() => fetchAds()}
            disabled={isLoadingAds}
            className="p-2 text-gray-400 hover:text-[#2c4c5b] hover:bg-gray-100 rounded-lg transition-all"
            title="Refresh regional content"
          >
            <Activity className={`w-5 h-5 ${isLoadingAds ? 'animate-pulse text-emerald-500' : ''}`} />
          </button>
          
          {user ? (
            <div className="flex items-center gap-3">
              {isAdmin && (
                <button
                  onClick={() => setShowAdminPanel(!showAdminPanel)}
                  className="hidden sm:flex items-center gap-1 bg-[#e5e0d8] text-[#2c4c5b] hover:bg-[#d1c8b8] px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  {showAdminPanel ? t.backToChat : t.adminDashboard}
                </button>
              )}
              <div className="hidden sm:flex items-center gap-2 text-sm text-gray-600">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="Profile" className="w-6 h-6 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#e5e0d8] flex items-center justify-center text-[#2c4c5b] font-bold">
                    {user.email?.[0].toUpperCase()}
                  </div>
                )}
                <div className="flex flex-col">
                  <span className="truncate max-w-[120px] leading-tight">{user.displayName || user.email}</span>
                  {isAdmin && <span className="text-[10px] font-bold text-[#2c4c5b] uppercase tracking-wider">Admin</span>}
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1 bg-gray-100 border border-gray-300 text-gray-700 hover:bg-gray-200 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
                title={t.logout}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={handleLogin}
              className="flex items-center gap-1 bg-[#2c4c5b] border border-[#2c4c5b] text-white hover:bg-[#1a3644] px-3 py-2 rounded-lg text-sm font-medium transition-colors"
              title={t.login}
            >
              <LogIn className="h-4 w-4" />
              <span className="hidden sm:inline">{t.login}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-2 sm:p-6">
        <div className="max-w-3xl mx-auto">
          {!user ? (
            <div className="flex flex-col items-center justify-center w-full max-w-4xl mx-auto px-2 sm:px-4 mt-4 sm:mt-8 mb-12">
              {/* Sky Banner */}
              <div className="w-full bg-gradient-to-b from-[#4a90e2] to-[#87cefa] rounded-t-3xl p-8 sm:p-12 text-center relative overflow-hidden shadow-lg">
                {/* Clouds overlay */}
                <div className="absolute inset-0 opacity-40 bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.8)_0%,transparent_50%),radial-gradient(circle_at_80%_70%,rgba(255,255,255,0.8)_0%,transparent_50%)]"></div>
                
                <div className="relative z-10 flex flex-col items-center">
                  <h2 className="text-white text-xl sm:text-2xl md:text-3xl font-medium mb-4 sm:mb-6 drop-shadow-md italic">
                    Discover Natural Healing with
                  </h2>
                  <div className="flex items-center justify-center gap-3 sm:gap-5 mb-4 sm:mb-6">
                    {/* Lotus Logo */}
                    <svg viewBox="0 0 100 100" className="w-16 h-16 sm:w-24 sm:h-24 drop-shadow-lg">
                      <path d="M50 95 C 0 85, -10 45, 20 45 C 30 55, 40 75, 50 95 Z" fill="#2e7d32" />
                      <path d="M50 95 C 100 85, 110 45, 80 45 C 70 55, 60 75, 50 95 Z" fill="#4caf50" />
                      <path d="M50 95 C 10 85, 10 35, 35 30 C 40 55, 45 75, 50 95 Z" fill="#66bb6a" />
                      <path d="M50 95 C 90 85, 90 35, 65 30 C 60 55, 55 75, 50 95 Z" fill="#81c784" />
                      <path d="M50 95 C 25 85, 25 25, 50 15 C 75 25, 75 85, 50 95 Z" fill="#a5d6a7" />
                    </svg>
                    <h1 className="text-5xl sm:text-7xl font-bold text-white drop-shadow-lg tracking-tight">
                      Altr<span className="text-emerald-100">Med</span>
                    </h1>
                  </div>
                  <p className="text-white text-lg sm:text-2xl font-medium drop-shadow-md italic">
                    Your Alternative Medicine Companion
                  </p>
                </div>
              </div>

              {/* Earthy Banner */}
              <div className="w-full bg-[#fdfbf7] border-x border-b border-[#e5e0d8] rounded-b-3xl p-8 sm:p-10 text-center relative shadow-lg">
                {/* Texture overlay */}
                <div className="absolute inset-0 opacity-[0.03] bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPgo8cmVjdCB3aWR0aD0iNCIgaGVpZ2h0PSI0IiBmaWxsPSIjZmZmIi8+CjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMwMDAiLz4KPC9zdmc+')] rounded-b-3xl"></div>
                
                <div className="relative z-10">
                  <h3 className="text-[#2c4c5b] text-xl sm:text-2xl md:text-3xl font-bold mb-8 sm:mb-10 italic">
                    Confidential Guidance for <span className="text-[#1a3644]">Your Health & Wellness!</span>
                  </h3>
                  
                  <div className="flex flex-col sm:flex-row justify-center items-center gap-8 sm:gap-12 md:gap-16 mb-10">
                    {/* Feature 1 */}
                    <div className="flex flex-col items-center">
                      <div className="bg-[#2c4c5b] p-4 rounded-2xl mb-4 shadow-md transform transition-transform hover:scale-105">
                        <Lock className="w-10 h-10 text-white" />
                      </div>
                      <span className="text-[#2c4c5b] font-bold text-lg sm:text-xl">100% Private</span>
                    </div>
                    
                    {/* Divider */}
                    <div className="hidden sm:block w-px h-20 bg-[#d1c8b8]"></div>
                    
                    {/* Feature 2 */}
                    <div className="flex flex-col items-center">
                      <div className="bg-[#2c4c5b] p-4 rounded-2xl mb-4 shadow-md transform transition-transform hover:scale-105">
                        <svg viewBox="0 0 24 24" className="w-10 h-10 text-white" fill="currentColor">
                          <circle cx="12" cy="6" r="2.5" />
                          <path d="M12 10c-2.5 0-4.5 1.5-5.5 3.5l-2 4.5c-.5 1.5 1 2.5 2 1.5l2.5-2.5 1.5 3.5h3l1.5-3.5 2.5 2.5c1 1 2.5 0 2-1.5l-2-4.5c-1-2-3-3.5-5.5-3.5z" />
                        </svg>
                      </div>
                      <span className="text-[#2c4c5b] font-bold text-lg sm:text-xl">Holistic Advice</span>
                    </div>
                    
                    {/* Divider */}
                    <div className="hidden sm:block w-px h-20 bg-[#d1c8b8]"></div>
                    
                    {/* Feature 3 */}
                    <div className="flex flex-col items-center">
                      <div className="bg-transparent mb-4 relative h-16 w-16 transform transition-transform hover:scale-105">
                        <svg viewBox="0 0 64 64" className="w-full h-full drop-shadow-md">
                          <path d="M32 32 C 32 32, 16 10, 6 10 C 6 20, 32 32, 32 32 Z" fill="#4ade80" />
                          <path d="M32 32 C 32 32, 48 4, 58 4 C 58 14, 32 32, 32 32 Z" fill="#22c55e" />
                          <rect x="24" y="24" width="24" height="12" rx="6" transform="rotate(45 24 24)" fill="#2c4c5b" />
                          <path d="M 32.48 32.48 A 6 6 0 0 1 24 24 L 28.24 19.76 A 6 6 0 0 1 36.72 28.24 Z" fill="#86efac" />
                        </svg>
                      </div>
                      <span className="text-[#2c4c5b] font-bold text-lg sm:text-xl">Natural Remedies</span>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-[#e5e0d8] flex flex-col items-center">
                    <p className="text-gray-600 mb-6 max-w-lg mx-auto">
                      {t.loginPrompt}
                    </p>
                    <button
                      onClick={handleLogin}
                      className="flex items-center gap-2 bg-[#2c4c5b] text-white hover:bg-[#1a3644] px-8 py-4 rounded-xl text-lg font-bold transition-all shadow-md hover:shadow-lg transform hover:-translate-y-1"
                    >
                      <LogIn className="h-6 w-6" />
                      {t.signIn}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : showAdminPanel && isAdmin ? (
            <AdminPanel 
              user={user} 
              onRefreshAds={() => fetchAds()} 
            />
          ) : (
            <>
              <Disclaimer languageCode={language} />
              
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-[50vh] text-center px-4">
                  <div className="mb-6 transform transition-transform hover:scale-105">
                    <LotusLogo className="w-20 h-20" />
                  </div>
                  <h2 className="text-3xl font-bold text-[#2c4c5b] mb-4 italic">{t.howCanIHelp}</h2>
                  <p className="text-[#1a3644] max-w-md text-lg">
                    {t.helpDescription}
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((msg, index) => (
                    <ChatMessage
                      key={index}
                      role={msg.role}
                      text={msg.text}
                      imageUrl={msg.imageUrl}
                      languageCode={language}
                    />
                  ))}
                  {isLoading && (
                    <div className="flex justify-start mb-6">
                      <div className="bg-white border border-[#e5e0d8] rounded-2xl rounded-tl-none px-5 py-4 shadow-sm flex items-center gap-2">
                        <Loader2 className="h-5 w-5 text-[#2c4c5b] animate-spin" />
                        <span className="text-gray-500 text-sm">{t.analyzing}</span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Input Area */}
      {user && (!showAdminPanel || !isAdmin) && (
        <div className="max-w-3xl mx-auto w-full">
          <InputArea 
            onSendMessage={handleSendMessage} 
            isLoading={isLoading} 
            languageCode={language}
          />
        </div>
      )}

      {/* Hidden container for PDF generation */}
      <div style={{ position: "absolute", top: "-9999px", left: "-9999px" }}>
        <div 
          ref={summaryContainerRef} 
          style={{ 
            fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif",
            backgroundColor: "#ffffff",
            color: "#000000",
            padding: "0",
            width: "380px" // Matches contentWidth
          }}
        >
          <div style={{ marginBottom: "16px", borderBottom: "2px solid #e5e7eb", paddingBottom: "12px", overflow: "hidden" }}>
            <div style={{ display: "inline-block", verticalAlign: "middle", width: "32px", height: "32px", marginRight: "8px" }}>
              <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%", display: "block" }}>
                <path d="M50 95 C 0 85, -10 45, 20 45 C 30 55, 40 75, 50 95 Z" fill="#2e7d32" />
                <path d="M50 95 C 100 85, 110 45, 80 45 C 70 55, 60 75, 50 95 Z" fill="#2e7d32" />
                <path d="M50 95 C 10 75, 0 25, 35 15 C 45 35, 45 65, 50 95 Z" fill="#4caf50" />
                <path d="M50 95 C 90 75, 100 25, 65 15 C 55 35, 55 65, 50 95 Z" fill="#4caf50" />
                <path d="M50 95 C 30 65, 30 10, 50 0 C 70 10, 70 65, 50 95 Z" fill="#81c784" />
              </svg>
            </div>
            <h1 style={{ display: "inline-block", verticalAlign: "middle", fontSize: "24px", fontWeight: "bold", color: "#2c4c5b", margin: 0, padding: 0, letterSpacing: "-0.025em", lineHeight: "32px" }}>
              Altr<span style={{ color: "#4caf50" }}>Med</span>
            </h1>
            <span style={{ float: "right", marginTop: "10px", fontSize: "12px", color: "#6b7280", textTransform: "uppercase", letterSpacing: "1px", fontWeight: "bold" }}>
              Consultation Report
            </span>
          </div>
          
          <div style={{ marginBottom: "24px", fontSize: "11px", color: "#333", display: "flex", justifyContent: "space-between" }}>
            <p><strong>Date:</strong> {new Date().toLocaleDateString()}</p>
            <p><strong>Location PIN:</strong> {userPinCode || "Not provided"}</p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {messages.map((msg, idx) => (
              <div key={idx} style={{ 
                padding: "0", 
                backgroundColor: "#ffffff",
              }}>
                <strong style={{ display: "block", marginBottom: "6px", color: "#000000", fontSize: "12px", textTransform: "uppercase", borderBottom: "1px solid #eee", paddingBottom: "4px" }}>
                  {msg.role === "user" ? "User Query" : "AltrMed Response"}
                </strong>
                {msg.imageUrl && (
                  <img src={msg.imageUrl} alt="Uploaded" style={{ maxWidth: "100%", maxHeight: "200px", borderRadius: "4px", marginBottom: "8px" }} />
                )}
                <div className="pdf-markdown">
                  <Markdown>{msg.text}</Markdown>
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: "30px", paddingTop: "16px", borderTop: "1px solid #e5e7eb", fontSize: "11px", color: "#6b7280", fontStyle: "italic" }}>
            {t.disclaimer}
          </div>
        </div>
      </div>
    </div>
  );
}
