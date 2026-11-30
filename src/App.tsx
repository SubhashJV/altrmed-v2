import { useState, useRef, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Disclaimer } from "./components/Disclaimer";
import { ChatMessage } from "./components/ChatMessage";
import { InputArea } from "./components/InputArea";
import { AdminPanel } from "./components/AdminPanel";
import { AboutModal } from "./components/AboutModal";
import { generateResponse } from "./lib/gemini";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { VoiceFirstMode } from "./components/VoiceFirstMode";
import { Mic, Leaf, Download, Loader2, LogIn, LogOut, Navigation, Lock, Flower2, Sparkles, Activity, Info, Sprout, ShieldCheck, MessageSquare, FileText } from "lucide-react";
import Markdown from "react-markdown";
import { auth, googleProvider, db } from "./firebase";
import { signInWithPopup, signOut, onAuthStateChanged, User } from "firebase/auth";
import { doc, onSnapshot, collection, setDoc, getDocs, query, where, getDoc, increment } from "firebase/firestore";
import { translations } from "./lib/translations";
import { LotusLogo } from "./components/LotusLogo";

// Cache management constants
const AD_CACHE_SOFT_TTL = 24 * 60 * 60 * 1000; // 24 hours (soft limit for revalidation)
const AD_CACHE_HARD_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days (hard limit for monthly plan)
const MAX_CACHED_REGIONS = 5; // Keep only 5 most recent regions to save storage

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
  const [loginError, setLoginError] = useState<string | null>(null);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [showVoiceMode, setShowVoiceMode] = useState(false);
  const [ads, setAds] = useState<any[]>([]);
  const [userPinCode, setUserPinCode] = useState("");
  const [debouncedPinCode, setDebouncedPinCode] = useState("");
  const [loadedPins, setLoadedPins] = useState<Set<string>>(new Set());
  const [downloadCount, setDownloadCount] = useState(1);
  const [isLocating, setIsLocating] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const summaryContainerRef = useRef<HTMLDivElement>(null);
  const pendingIntents = useRef<string[]>([]);
  const lastSyncedPin = useRef<string>("");
  const isCacheFull = useRef(false);

  // Optimization: Debounce PIN input to prevent excessive reads during typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedPinCode(userPinCode);
    }, 500); // Wait for 500ms of no typing
    return () => clearTimeout(timer);
  }, [userPinCode]);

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

  const fetchAds = async (pin?: string, force = false) => {
    // 1. Determine which PINs we actually need
    const activePinPrefix = userPinCode && userPinCode.length === 6
      ? userPinCode.substring(0, 4).toLowerCase() + "xx"
      : null;

    // If we're refreshing (no pin passed), we want to fetch current pin AND default
    const pinsToFetch = pin
      ? [pin]
      : (activePinPrefix ? ["default", activePinPrefix] : ["default"]);

    // 2. Filter out already loaded pins unless it's a forced refresh
    const neededPins = force
      ? pinsToFetch
      : pinsToFetch.filter(p => !loadedPins.has(p));

    if (neededPins.length === 0) return;

    setIsLoadingAds(true);
    try {
      const allResults: any[] = [];

      // 3. Perform targeted queries for each needed PIN
      await Promise.all(neededPins.map(async (targetPin) => {
        const q = query(collection(db, "ads"), where("pinCode", "==", targetPin));
        const adsSnap = await getDocs(q);
        const pinAds = adsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        allResults.push(...pinAds);
      }));

      // 4. Update state and update local cache
      setAds(prev => {
        const filtered = prev.filter(ad => !neededPins.includes(ad.pinCode));
        const nextAds = [...filtered, ...allResults];

        // Cache Pruning Strategy: Store ads by region to allow granular pruning and save bandwidth
        if (!isCacheFull.current) {
          try {
            const cachedData = localStorage.getItem("altrmed_ads_cache");
            let cache: any = { regions: {} };

            if (cachedData) {
              try {
                const parsed = JSON.parse(cachedData);
                // Backward compatibility: Migrate old flat format to the new regions-based format
                cache = parsed.regions ? parsed : {
                  regions: {
                    "default": { ads: parsed.ads || [], timestamp: parsed.timestamp || Date.now() }
                  }
                };
              } catch (e) {
                cache = { regions: {} };
              }
            }

            // Update cache with newly fetched regions (including images to save bandwidth)
            neededPins.forEach(p => {
              const adsForPin = allResults.filter(ad => ad.pinCode === p);
              if (adsForPin.length > 0) {
                cache.regions[p] = {
                  ads: adsForPin,
                  timestamp: Date.now()
                };
              }
            });

            // 1. Zombie Pruning: Remove any region older than the TTL (30 days)
            Object.keys(cache.regions).forEach(pin => {
              if (Date.now() - cache.regions[pin].timestamp > AD_CACHE_HARD_TTL) {
                delete cache.regions[pin];
              }
            });

            // 2. Capacity Pruning: If still more than specific limit, remove the one with the oldest timestamp
            const regionKeys = Object.keys(cache.regions);
            if (regionKeys.length > MAX_CACHED_REGIONS) {
              const sortedPins = [...regionKeys].sort((a, b) =>
                cache.regions[a].timestamp - cache.regions[b].timestamp
              );

              while (sortedPins.length > MAX_CACHED_REGIONS) {
                const oldest = sortedPins.shift();
                if (oldest) delete cache.regions[oldest];
              }
            }

            // Aggressive Retry Strategy for localStorage: 
            // 1. First attempt: Save everything
            // 2. Second attempt: Strip images from oldest regions (preserve metadata)
            // 3. Third attempt: Delete oldest regions entirely
            const saveToCache = (data: any, strategy: 'full' | 'strip_images' | 'drop_region' = 'full'): boolean => {
              try {
                localStorage.setItem("altrmed_ads_cache", JSON.stringify(data));
                return true;
              } catch (e) {
                const pins = Object.keys(data.regions).sort((a, b) =>
                  data.regions[a].timestamp - data.regions[b].timestamp
                );

                if (pins.length === 0) return false;

                if (strategy === 'full' || strategy === 'strip_images') {
                  // Strategy: Strip images from the oldest region that still has them
                  const oldestWithImages = pins.find(p =>
                    data.regions[p].ads.some((ad: any) => ad.imageBase64)
                  );

                  if (oldestWithImages) {
                    console.log(`Soft-pruning images from region ${oldestWithImages} to save space.`);
                    data.regions[oldestWithImages].ads = data.regions[oldestWithImages].ads.map((ad: any) => {
                      const { imageBase64, ...rest } = ad;
                      return rest;
                    });
                    return saveToCache(data, 'strip_images');
                  }
                }

                // If stripping images didn't help or no images left to strip, drop the oldest region
                if (pins.length > 1) {
                  console.log(`Hard-pruning region ${pins[0]} due to capacity limits.`);
                  delete data.regions[pins[0]];
                  return saveToCache(data, 'drop_region');
                }

                return false;
              }
            };

            if (!saveToCache(cache)) {
              isCacheFull.current = true;
              console.warn("Local storage cache full even after aggressive soft and hard pruning.");
            }
          } catch (e) {
            console.error("Critical cache error:", e);
          }
        }

        return nextAds;
      });

      // 5. Track loaded status
      setLoadedPins(prev => {
        const next = new Set(prev);
        neededPins.forEach(p => next.add(p));
        return next;
      });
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

    // Attempt to load from persistent cache first
    const cached = localStorage.getItem("altrmed_ads_cache");
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        const cache = parsed.regions ? parsed : {
          regions: {
            "default": { ads: parsed.ads || [], timestamp: parsed.timestamp || Date.now() }
          }
        };

        const allCachedAds: any[] = [];
        const pinsToMarkLoaded: string[] = [];
        const pinsToRevalidate: string[] = [];

        Object.entries(cache.regions).forEach(([pin, data]: [string, any]) => {
          const age = Date.now() - data.timestamp;
          const isUsable = age < AD_CACHE_HARD_TTL;

          // Re-fetch if older than 24h OR if images were stripped to save space
          const isStripped = data.ads && data.ads.some((ad: any) => !ad.imageBase64);
          const needsRevalidation = age > AD_CACHE_SOFT_TTL || isStripped;

          if (isUsable && data.ads && data.ads.length > 0) {
            allCachedAds.push(...data.ads);
            pinsToMarkLoaded.push(pin);
            if (needsRevalidation) pinsToRevalidate.push(pin);
          }
        });

        if (allCachedAds.length > 0) {
          setAds(allCachedAds);
          setLoadedPins(new Set(pinsToMarkLoaded));
          console.log(`Restored ${pinsToMarkLoaded.length} cached regions. Revalidating ${pinsToRevalidate.length}...`);

          // Background revalidation for stale but usable regions
          pinsToRevalidate.forEach(p => fetchAds(p, true));

          // If default isn't present at all, trigger fetch
          if (!pinsToMarkLoaded.includes("default")) {
            fetchAds("default");
          }
          return;
        }
      } catch (err) {
        console.warn("Failed to load ads from cache:", err);
      }
    }

    fetchAds("default");
  }, []);

  // Fetch regional ads when PIN is determined (debounced)
  useEffect(() => {
    if (debouncedPinCode && debouncedPinCode.length === 6) {
      const pinPrefix = debouncedPinCode.substring(0, 4).toLowerCase() + "xx";
      fetchAds(pinPrefix);
    }
  }, [debouncedPinCode]);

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

  // Sync PIN code to user profile for analytics - Optimized to use debounced values
  useEffect(() => {
    if (user && debouncedPinCode && debouncedPinCode !== lastSyncedPin.current) {
      setDoc(doc(db, "users", user.uid), {
        pinCode: debouncedPinCode,
        lastActive: new Date().toISOString()
      }, { merge: true })
        .then(() => {
          lastSyncedPin.current = debouncedPinCode;
        })
        .catch((err: any) => {
          if (err?.message?.includes("Quota exceeded")) {
            console.warn("Quota reached; PIN not synced.");
          } else {
            console.error(err);
          }
        });
    }
  }, [user, debouncedPinCode]);

  const syncBatchedIntents = async () => {
    if (pendingIntents.current.length === 0 || !userPinCode || userPinCode.length < 4) return;

    try {
      const prefix = userPinCode.substring(0, 4).toLowerCase() + "xx";
      const intentRef = doc(db, "regional_interests", prefix);

      const updates: Record<string, any> = {};
      pendingIntents.current.forEach(cat => {
        updates[cat] = increment(1);
      });

      await setDoc(intentRef, updates, { merge: true });
      pendingIntents.current = []; // Clear buffer on success
    } catch (error) {
      console.error("Batch intent sync error:", error);
    }
  };

  const relevantAds = useMemo(() => {
    // 1. Get all default ads as the baseline
    const defaultAds = ads.filter(ad => ad.pinCode === "default");

    // 2. If no pin code at all or too short, just return defaults
    if (!userPinCode || userPinCode.length < 4) {
      return defaultAds;
    }

    // 3. Get location specific ads
    const prefix = userPinCode.substring(0, 4).toLowerCase();
    const locationAds = ads.filter(ad => ad.pinCode && ad.pinCode.toLowerCase().startsWith(prefix));

    // 4. Merge Logic: Priority to location ads, fallback to defaults by region
    // Created a map of regions to ensure we have one ad per slot
    const adMap: Record<string, any> = {};

    // Fill with defaults first
    defaultAds.forEach(ad => {
      if (ad.region) adMap[ad.region] = ad;
    });

    // Overwrite with location specific ads
    locationAds.forEach(ad => {
      if (ad.region) adMap[ad.region] = ad;
    });

    return Object.values(adMap);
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

      // Privacy-First Batched Intent Tracking
      const category = categorizeIntent(text);
      pendingIntents.current.push(category);

      // Milestone: Sync every 3 messages
      if (messages.length > 0 && (messages.length + 1) % 3 === 0) {
        syncBatchedIntents();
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
    // Milestone: Sync remaining intents when downloading report
    syncBatchedIntents();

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

          const now = new Date();
          const istOffset = 5.5 * 60 * 60 * 1000; // IST is UTC + 5:30
          const istDate = new Date(now.getTime() + istOffset);
          const timestamp = istDate.toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const fileName = `AltrMed-Report-${timestamp}.pdf`;

          if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
            const dataUri = pdf.output('datauristring');
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = dataUri;
            a.download = fileName;
            a.target = "_blank";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          } else {
            pdf.save(fileName);
          }
          setDownloadCount(prev => prev + 1);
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

  const handleLogin = () => {
    setLoginError(null);
    signInWithPopup(auth, googleProvider).catch((error: any) => {
      console.error("Login error:", error);
      if (error.code === 'auth/popup-blocked') {
        setLoginError("Sign-in popup was blocked by your browser. Please allow popups for this site and try again.");
      } else if (error.code === 'auth/popup-closed-by-user') {
        setLoginError(null);
      } else if (error.code === 'auth/cancelled-popup-request') {
        setLoginError(null);
      } else {
        const detail = error.message ? `: ${error.message}` : "";
        setLoginError(`An error occurred during sign-in${detail}. Please ensure your domain is authorized in Firebase Console.`);
      }
    });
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
      {/* About Modal */}
      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
      />

      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-1 py-1.5 sm:px-4 sm:py-3 flex items-center justify-between shadow-sm z-20 shrink-0">
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            onClick={() => setIsAboutModalOpen(true)}
            className="flex items-center gap-1 sm:gap-2 hover:opacity-80 transition-opacity"
            title="About AltrMed"
          >
            <LotusLogo className="w-6 h-6 sm:w-8 sm:h-8" />
            <h1 className="text-xl sm:text-2xl font-bold text-[#2c4c5b] hidden md:block tracking-tight">
              Altr<span className="text-[#4caf50]">Med</span>
            </h1>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-3 overflow-x-auto ml-2 py-0.5">
          <div className="flex items-center gap-1 shrink-0">
            <div className="relative flex items-center">
              <input
                type="text"
                placeholder="PIN"
                value={userPinCode}
                onChange={(e) => setUserPinCode(e.target.value)}
                className="bg-gray-50 border border-gray-300 text-gray-900 text-xs sm:text-sm rounded-lg focus:ring-[#2c4c5b] focus:border-[#2c4c5b] block p-1 w-20 sm:w-24 pr-4"
                title="PIN code"
              />
              <button
                onClick={() => locateUser(false)}
                disabled={isLocating}
                className="absolute right-1 text-gray-400 hover:text-[#2c4c5b] transition-colors"
                title="Locate me"
              >
                {isLocating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Navigation className="h-3 w-3" />}
              </button>
            </div>
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="bg-gray-50 border border-gray-300 text-gray-900 text-xs sm:text-sm rounded-lg focus:ring-[#2c4c5b] focus:border-[#2c4c5b] block p-1 shrink-0 max-w-[100px] sm:max-w-none"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowVoiceMode(!showVoiceMode)}
            className={`flex items-center gap-1 p-1 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${showVoiceMode
              ? "bg-[#4caf50] text-white"
              : "bg-emerald-50 border border-emerald-200 text-[#2c4c5b] hover:bg-emerald-100"
              }`}
            title="Open Voice-First Mode"
          >
            <Mic className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{showVoiceMode ? "Exit Voice" : "Voice Mode"}</span>
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={messages.length === 0 || isGeneratingPdf}
            className="flex items-center gap-1 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 p-1 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 transition-colors shrink-0"
            title="Download Summary PDF"
          >
            {isGeneratingPdf ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            <span className="hidden lg:inline">{t.summary}</span>
          </button>

          <button
            onClick={() => fetchAds(undefined, true)}
            disabled={isLoadingAds}
            className="p-1 sm:p-1.5 text-gray-400 hover:text-[#2c4c5b] hover:bg-gray-100 rounded-lg transition-all shrink-0"
            title="Refresh regional content"
          >
            <Activity className={`w-3.5 h-3.5 sm:w-5 sm:h-5 ${isLoadingAds ? 'animate-pulse text-emerald-500' : ''}`} />
          </button>

          {user ? (
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {isAdmin && (
                <button
                  onClick={() => setShowAdminPanel(!showAdminPanel)}
                  className="hidden md:flex items-center gap-1 bg-[#e5e0d8] text-[#2c4c5b] hover:bg-[#d1c8b8] px-2 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  {showAdminPanel ? t.backToChat : t.adminDashboard}
                </button>
              )}
              <button
                onClick={handleLogout}
                className="flex items-center gap-1 bg-gray-100 border border-gray-300 text-gray-700 hover:bg-gray-200 p-1 sm:px-2 sm:py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0"
                title={t.logout}
              >
                <LogOut className="h-3 w-3 sm:h-4 sm:w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={handleLogin}
              className="flex items-center gap-1 bg-[#2c4c5b] border border-[#2c4c5b] text-white hover:bg-[#1a3644] p-1 sm:px-2 sm:py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0"
              title={t.login}
            >
              <LogIn className="h-3 w-3 sm:h-4 sm:w-4" />
              <span className="hidden sm:inline">{t.login}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`flex-1 ${!user && !showVoiceMode ? 'overflow-x-hidden' : 'overflow-y-auto'} scroll-smooth relative`}>
        <div className={`max-w-3xl mx-auto ${!user ? 'min-h-full' : 'min-h-full'} px-2 sm:px-6 flex flex-col`}>
          {showVoiceMode ? (
            <VoiceFirstMode
              initialLanguage={language}
              onLanguageChange={setLanguage}
              onClose={() => setShowVoiceMode(false)}
            />
          ) : !user ? (
            <div className="flex-1 flex flex-col items-center justify-start sm:justify-center w-full max-w-2xl mx-auto pt-8 sm:pt-4 pb-20 sm:pb-8 px-4 relative">
              {/* Vibrant Background Elements - Contained */}
              <div className="absolute inset-0 overflow-hidden -z-10 pointer-events-none">
                <div className="absolute top-1/4 -left-1/4 w-[400px] h-[400px] bg-emerald-100/30 rounded-full blur-[100px] animate-pulse" />
                <div className="absolute bottom-1/4 -right-1/4 w-[350px] h-[350px] bg-blue-100/20 rounded-full blur-[100px]" />
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-[300px] sm:h-[500px] bg-gradient-to-tr from-emerald-50/40 via-blue-50/20 to-amber-50/20 rounded-full blur-3xl opacity-60" />
              </div>

              {/* Hero Section */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center mb-2 sm:mb-4 relative w-full"
              >
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.1, type: "spring", stiffness: 100 }}
                  className="mb-2 sm:mb-3 inline-block relative"
                >
                  <div className="absolute inset-0 bg-emerald-200 rounded-full blur-2xl opacity-20 animate-pulse" />
                  <div className="bg-white p-2 sm:p-3 rounded-xl sm:rounded-[2rem] shadow-xl border border-emerald-50 relative z-10">
                    <LotusLogo className="w-8 h-8 sm:w-14 sm:h-14" />
                  </div>
                </motion.div>

                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#2c4c5b] mb-1 sm:mb-2">
                  Altr<span className="text-[#4caf50]">Med</span>
                </h1>

                <h2 className="text-sm sm:text-2xl font-medium text-gray-700 leading-tight mb-2 sm:mb-3 italic px-4">
                  Discover Natural Healing with <br />
                  <span className="text-[#2c4c5b] font-bold not-italic text-[11px] sm:text-lg">Your Alternative Medicine Companion</span>
                </h2>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.3 }}
                  className="inline-flex items-center gap-1.5 bg-[#4caf50]/10 px-2 py-0.5 sm:px-2 sm:py-1 rounded-full border border-[#4caf50]/20"
                >
                  <span className="text-[#2e7d32] font-bold text-[9px] sm:text-[11px]">
                    Confidential Guidance for Your Health & Wellness!
                  </span>
                </motion.div>
              </motion.div>

              {/* Feature Grid - Compact */}
              <div className="grid grid-cols-3 sm:grid-cols-3 gap-2 sm:gap-4 w-full mb-6 sm:mb-8">
                {[
                  { icon: ShieldCheck, title: "100% Private", color: "emerald" },
                  { icon: Flower2, title: "Holistic Advice", color: "blue" },
                  { icon: Sprout, title: "Natural Remedies", color: "amber" }
                ].map((item, idx) => (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 + idx * 0.1 }}
                    className="bg-white/60 backdrop-blur-sm p-1.5 sm:p-3 rounded-xl sm:rounded-2xl border border-white shadow-sm flex flex-col items-center text-center gap-1 sm:gap-1.5"
                  >
                    <div className={`w-5 h-5 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl flex items-center justify-center ${item.color === 'emerald' ? 'bg-emerald-50 text-emerald-600' :
                      item.color === 'blue' ? 'bg-blue-50 text-blue-600' :
                        'bg-amber-50 text-amber-600'
                      }`}>
                      <item.icon className="w-2.5 h-2.5 sm:w-4 sm:h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-[#2c4c5b] text-[8px] sm:text-[11px] leading-tight">{item.title}</h3>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Three Step Process */}
              <div className="w-full grid grid-cols-3 gap-1 sm:gap-6 mb-8 sm:mb-12">
                {[
                  { step: "1", title: "Ask or Upload", desc: "Share symptoms or photos", icon: MessageSquare },
                  { step: "2", title: "Get Guidance", desc: "Receive holistic advice", icon: Sparkles },
                  { step: "3", title: "Download Report", desc: "Keep track of your health", icon: FileText }
                ].map((item, idx) => (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.6 + idx * 0.1 }}
                    className="flex flex-col items-center text-center group"
                  >
                    <div className="relative mb-2">
                      <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-2xl bg-white flex items-center justify-center border border-emerald-50 shadow-sm group-hover:scale-110 transition-transform">
                        <item.icon className="w-5 h-5 sm:w-7 sm:h-7 text-emerald-600" />
                      </div>
                      <div className="absolute -top-1 -right-1 w-4 h-4 sm:w-6 sm:h-6 bg-[#2c4c5b] text-white rounded-full flex items-center justify-center text-[9px] sm:text-[12px] font-bold border-2 border-white shadow-sm">
                        {item.step}
                      </div>
                    </div>
                    <h4 className="text-[9px] sm:text-[13px] font-bold text-[#2c4c5b] mb-0.5">{item.title}</h4>
                    <p className="text-[7px] sm:text-[11px] text-gray-500 leading-tight px-1 font-medium">{item.desc}</p>
                  </motion.div>
                ))}
              </div>

              {/* Interaction Card */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 1.0 }}
                className="w-full max-w-sm px-2"
              >
                <div className="bg-white/40 backdrop-blur-md p-4 sm:p-6 rounded-[2rem] sm:rounded-[2.5rem] shadow-2xl border border-white/50 text-center flex flex-col items-center">
                  <button
                    onClick={() => setShowVoiceMode(true)}
                    className="w-full flex items-center justify-center gap-2 sm:gap-3 bg-[#4caf50] hover:bg-[#43a047] text-white font-bold py-2.5 sm:py-3.5 px-4 sm:px-6 rounded-full shadow-lg transition-all duration-300 active:scale-[0.98] mb-2.5 text-[11px] sm:text-base cursor-pointer"
                  >
                    <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
                    Speak Symptoms (Voice-First Mode)
                  </button>
                  <button
                    onClick={handleLogin}
                    className="w-full flex items-center justify-center gap-2 sm:gap-3 bg-[#2c4c5b] hover:bg-[#34596b] text-white font-bold py-2 sm:py-3.5 px-4 sm:px-6 rounded-full shadow-lg transition-all duration-300 active:scale-[0.98] group text-[11px] sm:text-base cursor-pointer"
                  >
                    <div className="bg-white p-1 sm:p-1.5 rounded-full shadow-md flex items-center justify-center">
                      <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                    </div>
                    Start private consultation
                  </button>

                  <p className="text-gray-500 text-[9px] sm:text-[11px] font-semibold mt-2">
                    Continue securely with Google
                  </p>


                  <AnimatePresence>
                    {loginError && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="bg-red-50 border border-red-200 text-red-600 p-2 sm:p-2.5 rounded-lg sm:rounded-xl text-[9px] sm:text-xs font-medium overflow-hidden"
                      >
                        {loginError}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="mt-0.5 sm:mt-1 text-center">
                    <a
                      href="/privacy.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-3 py-0.5 border border-gray-200 text-gray-400 hover:bg-gray-50 hover:text-gray-600 rounded-full text-[8px] sm:text-[11px] font-medium transition-all"
                    >
                      Privacy Policy
                    </a>
                  </div>
                </div>
              </motion.div>
            </div>
          ) : showAdminPanel && isAdmin ? (
            <AdminPanel
              user={user}
              onRefreshAds={() => fetchAds(undefined, true)}
            />
          ) : (
            <>
              <Disclaimer languageCode={language} />

              {messages.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center min-h-[40vh] text-center px-4 py-8">
                  <div className="mb-4 transform transition-transform hover:scale-105">
                    <LotusLogo className="w-16 h-16 sm:w-20 sm:h-20" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#2c4c5b] mb-3 italic">{t.howCanIHelp}</h2>
                  <p className="text-[#1a3644] max-w-md text-base sm:text-lg">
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
      {user && !showVoiceMode && (!showAdminPanel || !isAdmin) && (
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
              <LotusLogo style={{ width: "100%", height: "100%", display: "block" }} />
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
