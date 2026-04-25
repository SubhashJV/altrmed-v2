import { useState, useEffect, useMemo, useRef } from "react";
import { User } from "firebase/auth";
import { doc, setDoc, collection, onSnapshot, deleteDoc, query, limit, orderBy, getDocs, where } from "firebase/firestore";
import { db, auth } from "../firebase";
import { Upload, Loader2, CheckCircle2, Trash2, MapPin, Users, LayoutTemplate, Activity, Clock, Target, Download, ShieldAlert, ArrowUpDown, CalendarDays, Filter, BarChart3, ShieldCheck, Search, X } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const REGIONS = [
  { id: "1a", name: "1a header", ratio: "1665 x 225 px" },
  { id: "1b", name: "1b right top", ratio: "405 x 933 px" },
  { id: "1c", name: "1c right bottom", ratio: "405 x 933 px" },
  { id: "1d", name: "1d footer", ratio: "1665 x 225 px" },
  { id: "2a", name: "2a header", ratio: "1665 x 225 px" },
  { id: "2b", name: "2b right top", ratio: "405 x 933 px" },
  { id: "2c", name: "2c right bottom", ratio: "405 x 933 px" },
  { id: "2d", name: "2d footer", ratio: "1665 x 225 px" },
  { id: "3a", name: "3a header", ratio: "1665 x 225 px" },
  { id: "3b", name: "3b right top", ratio: "405 x 933 px" },
  { id: "3c", name: "3c right bottom", ratio: "405 x 933 px" },
  { id: "3d", name: "3d footer", ratio: "1665 x 225 px" },
  { id: "4a", name: "4a header", ratio: "1665 x 225 px" },
  { id: "4b", name: "4b right top", ratio: "405 x 933 px" },
  { id: "4c", name: "4c right bottom", ratio: "405 x 933 px" },
  { id: "4d", name: "4d footer", ratio: "1665 x 225 px" },
];

export function AdminPanel({ user, onRefreshAds }: { user: User | null, onRefreshAds?: () => void }) {
  const [isUploadingAd, setIsUploadingAd] = useState(false);
  const [adSuccess, setAdSuccess] = useState(false);
  const [adError, setAdError] = useState<string | null>(null);
  const [adPinCode, setAdPinCode] = useState("");
  const [manualPinMode, setManualPinMode] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("1a");
  const [adFilterPin, setAdFilterPin] = useState("default");
  const [ads, setAds] = useState<any[]>([]);
  const [isFetchingSubAds, setIsFetchingSubAds] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [adminEmails, setAdminEmails] = useState<any[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [regionalInterests, setRegionalInterests] = useState<Record<string, any>>({});
  const [activeTab, setActiveTab] = useState<"ads" | "analytics" | "users" | "admins">("ads");
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<string>("All");
  const isSuperAdmin = user?.email === 'jvsubhash@gmail.com';
  const [sortConfig, setSortConfig] = useState<{key: 'lastLogin' | 'pdfDownloads', direction: 'asc' | 'desc'}>({ key: 'lastLogin', direction: 'desc' });
  const [filter30Days, setFilter30Days] = useState(false);
  const uploadFormRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // We no longer trigger a full ads refresh on mount to save reads.
    // The fetchData below will handle the initial selective load (defaults).
  }, []);

  useEffect(() => {
    // Optimization: Use getDocs for one-time fetches where real-time is not critical
    // This dramatically reduces daily read-unit consumption
    const fetchData = async () => {
      try {
        // Initially fetch only default ads
        const qDefault = query(collection(db, "ads"), where("pinCode", "==", "default"));
        const adsSnap = await getDocs(qDefault);
        setAds(adsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));

        const adminsSnap = await getDocs(collection(db, "admins"));
        setAdminEmails(adminsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        
        const interestsSnap = await getDocs(collection(db, "regional_interests"));
        const interests: Record<string, any> = {};
        interestsSnap.docs.forEach(doc => { interests[doc.id] = doc.data(); });
        setRegionalInterests(interests);
      } catch (err: any) {
        if (err?.message?.includes("Quota exceeded")) {
          setAdError("Firestore daily quota reached. Admin data is currently view-only (cached) or unavailable.");
          console.warn("Firestore Quota reached during admin data fetch.");
        } else {
          console.error("Error fetching admin data:", err);
        }
      }
    };

    fetchData();

    // Still use onSnapshot for the users list to see live logins, but constrained to limit(50)
    const unsubscribeUsers = onSnapshot(
      query(collection(db, "users"), orderBy("lastLogin", "desc"), limit(50)), 
      (snapshot) => {
        const usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setUsers(usersList);
      }
    );
    
    return () => {
      unsubscribeUsers();
    };
  }, []);

  // Effect to handle selective fetching when the filter PIN changes
  useEffect(() => {
    const fetchTargetedAds = async () => {
      const activePinSource = manualPinMode ? adPinCode : adFilterPin;
      if (!activePinSource || activePinSource === "All") return;

      const standardizedPin = activePinSource === "default" 
        ? "default"
        : (activePinSource.length >= 4 
            ? activePinSource.substring(0, 4).toLowerCase() + "xx"
            : activePinSource);

      // Don't re-fetch if we already have it in state
      if (ads.some(a => a.pinCode === standardizedPin)) return;

      setIsFetchingSubAds(true);
      try {
        const q = query(collection(db, "ads"), where("pinCode", "==", standardizedPin));
        const snap = await getDocs(q);
        const newAds = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        setAds(prev => {
          // Keep other ads, but replace if we somehow had partials for this pin
          const others = prev.filter(a => a.pinCode !== standardizedPin);
          return [...others, ...newAds];
        });
      } catch (err) {
        console.error("Error fetching targeted ads:", err);
      } finally {
        setIsFetchingSubAds(false);
      }
    };

    if (activeTab === "ads") {
      fetchTargetedAds();
    }
  }, [adFilterPin, adPinCode, manualPinMode, activeTab]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, overridePin?: string, overrideRegion?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const activePin = (overridePin || adPinCode).trim();
    const activeRegion = overrideRegion || selectedRegion;

    if (!activePin) {
      setAdError("Please enter a PIN code first.");
      return;
    }

    if (file.size > 1000000) {
      setAdError("Image must be less than 1MB.");
      return;
    }

    setIsUploadingAd(true);
    setAdError(null);
    setAdSuccess(false);

    try {
      const pinToSave = activePin === "default" 
        ? "default"
        : (activePin.length >= 4 
            ? activePin.substring(0, 4).toLowerCase() + "xx"
            : activePin);

      const reader = new FileReader();
      
      const uploadPromise = new Promise((resolve, reject) => {
        reader.onloadend = async () => {
          try {
            const base64String = reader.result as string;
            const adId = `${pinToSave}_${activeRegion}`;
            
            await setDoc(doc(db, "ads", adId), {
              imageBase64: base64String,
              pinCode: pinToSave,
              region: activeRegion,
              updatedAt: new Date().toISOString()
            });

            // Update local state to show change immediately
            setAds(prev => {
              const newDoc = { id: adId, imageBase64: base64String, pinCode: pinToSave, region: activeRegion };
              const idx = prev.findIndex(a => a.id === adId);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = newDoc;
                return copy;
              }
              return [...prev, newDoc];
            });
            
            setAdSuccess(true);
            setTimeout(() => setAdSuccess(false), 3000);
            resolve(true);
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(new Error("File reading failed"));
        reader.readAsDataURL(file);
      });

      await uploadPromise;
    } catch (err: any) {
      console.error("Upload error:", err);
      setAdError(err?.message?.includes("Quota exceeded") 
        ? "Quota exceeded. Could not save ad to database." 
        : "Failed to upload advertisement.");
    } finally {
      setIsUploadingAd(false);
    }
  };

  const handleDeleteAd = async (id: string) => {
    try {
      await deleteDoc(doc(db, "ads", id));
      setAds(prev => prev.filter(ad => ad.id !== id));
    } catch (err) {
      console.error("Delete ad error:", err);
    }
  };

  const analytics = useMemo(() => {
    const uniqueUserPrefixes = Array.from(new Set(
      users
        .filter(u => u.pinCode && u.pinCode.length >= 4)
        .map(u => u.pinCode.substring(0, 4).toLowerCase() + "xx")
    )).sort();

    const uniqueAdPrefixes = Array.from(new Set([
      ...ads
        .filter(ad => ad.pinCode && ad.pinCode.length >= 4 && ad.pinCode !== "default")
        .map(ad => ad.pinCode.substring(0, 4).toLowerCase() + "xx"),
      ...Object.keys(regionalInterests)
    ])).sort();

    // Standardized pin prefix for current filter
    const activePinSource = manualPinMode ? adPinCode : adFilterPin;
    const standardizedFilterPin = activePinSource === "default" 
      ? "default"
      : (activePinSource.length >= 4 ? activePinSource.substring(0, 4).toLowerCase() + "xx" : activePinSource);

    const filteredUsers = selectedRegionFilter === "All" 
      ? users 
      : users.filter(u => u.pinCode && u.pinCode.startsWith(selectedRegionFilter.substring(0, 4)));

    const totalUsers = filteredUsers.length;
    const today = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(today.getDate() - 30);

    const activeToday = filteredUsers.filter(u => {
      if (!u.lastActive && !u.lastLogin) return false;
      const date = new Date(u.lastActive || u.lastLogin);
      return date.toDateString() === today.toDateString();
    }).length;

    const activeLast30Days = filteredUsers.filter(u => {
      if (!u.lastActive && !u.lastLogin) return false;
      const date = new Date(u.lastActive || u.lastLogin);
      return date >= thirtyDaysAgo;
    }).length;
    
    const regionStats: Record<string, { users: number, pdfDownloads: number }> = {};
    
    filteredUsers.forEach(user => {
      if (user.pinCode && user.pinCode.length >= 4) {
        const prefix = user.pinCode.substring(0, 4) + "xx";
        if (!regionStats[prefix]) {
          regionStats[prefix] = { users: 0, pdfDownloads: 0 };
        }
        regionStats[prefix].users += 1;
        regionStats[prefix].pdfDownloads += (user.pdfDownloads || 0);
      }
    });
    
    const topRegions = Object.entries(regionStats)
      .map(([prefix, stats]) => {
        const interests = regionalInterests[prefix] || {};
        let topInterest = "N/A";
        let maxCount = 0;
        
        Object.entries(interests).forEach(([category, count]) => {
          if (typeof count === 'number' && count > maxCount) {
            maxCount = count;
            topInterest = category;
          }
        });

        return { prefix, ...stats, topInterest };
      })
      .sort((a, b) => b.users - a.users);

    const totalDownloads = filteredUsers.reduce((sum, u) => sum + (u.pdfDownloads || 0), 0);

    // Aggregate all interests for the chart
    const aggregatedInterests: Record<string, number> = {};
    Object.entries(regionalInterests).forEach(([prefix, regionData]) => {
      if (selectedRegionFilter === "All" || prefix === selectedRegionFilter) {
        Object.entries(regionData).forEach(([category, count]) => {
          if (typeof count === 'number') {
            aggregatedInterests[category] = (aggregatedInterests[category] || 0) + count;
          }
        });
      }
    });

    const chartData = Object.entries(aggregatedInterests)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { uniqueUserPrefixes, uniqueAdPrefixes, standardizedFilterPin, totalUsers, activeToday, activeLast30Days, topRegions, totalDownloads, chartData };
  }, [users, ads, regionalInterests, selectedRegionFilter, adFilterPin, manualPinMode, adPinCode]);

  const processedUsers = useMemo(() => {
    let result = [...users];
    if (filter30Days) {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      result = result.filter(u => {
        const date = new Date(u.lastActive || u.lastLogin);
        return date >= thirtyDaysAgo;
      });
    }

    result.sort((a, b) => {
      if (sortConfig.key === 'pdfDownloads') {
        const aVal = a.pdfDownloads || 0;
        const bVal = b.pdfDownloads || 0;
        return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
      } else if (sortConfig.key === 'lastLogin') {
        const aVal = new Date(a.lastLogin || 0).getTime();
        const bVal = new Date(b.lastLogin || 0).getTime();
        return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
      }
      return 0;
    });

    return result;
  }, [users, sortConfig, filter30Days]);

  const handleSort = (key: 'lastLogin' | 'pdfDownloads') => {
    setSortConfig(current => ({
      key,
      direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const handleAddAdmin = async () => {
    const emailToAdd = newAdminEmail.trim().toLowerCase();
    if (!emailToAdd || !emailToAdd.includes('@')) return;
    
    try {
      await setDoc(doc(db, "admins", emailToAdd), {
        email: emailToAdd,
        addedAt: new Date().toISOString(),
        addedBy: auth.currentUser?.email
      });
      setNewAdminEmail("");
    } catch (err) {
      console.error("Add admin error:", err);
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    try {
      await deleteDoc(doc(db, "admins", email.toLowerCase()));
    } catch (err) {
      console.error("Remove admin error:", err);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <div className="flex border-b border-gray-200 bg-gray-50 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab("ads")}
          className={`flex-1 min-w-[120px] py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            activeTab === "ads" 
              ? "bg-white text-[#2c4c5b] border-b-2 border-[#2c4c5b]" 
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Target className="h-4 w-4" />
          Ads
        </button>
        <button
          onClick={() => setActiveTab("analytics")}
          className={`flex-1 min-w-[120px] py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            activeTab === "analytics" 
              ? "bg-white text-[#2c4c5b] border-b-2 border-[#2c4c5b]" 
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Activity className="h-4 w-4" />
          Analytics
        </button>
        {isSuperAdmin && (
          <>
            <button
              onClick={() => setActiveTab("users")}
              className={`flex-1 min-w-[120px] py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                activeTab === "users" 
                  ? "bg-white text-[#2c4c5b] border-b-2 border-[#2c4c5b]" 
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <Users className="h-4 w-4" />
              Users
            </button>
            <button
              onClick={() => setActiveTab("admins")}
              className={`flex-1 min-w-[120px] py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                activeTab === "admins" 
                  ? "bg-white text-red-700 border-b-2 border-red-700" 
                  : "text-gray-500 hover:text-red-600 hover:bg-red-50"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Admins
            </button>
          </>
        )}
      </div>

      <div className="p-3 sm:p-6">
        {activeTab === "ads" && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-xl font-bold text-gray-800 mb-1">Regional Ad Manager</h3>
                <p className="text-sm text-gray-500">Pick a region to view or manage its ad positions.</p>
              </div>
              
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative group flex items-center gap-2">
                    {!manualPinMode ? (
                      <div className="relative group">
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-[#2c4c5b]">
                          <Search className="h-4 w-4" />
                        </div>
                        <select 
                          value={adFilterPin}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "custom") {
                              setManualPinMode(true);
                              setAdFilterPin("default");
                              setAdPinCode("");
                            } else {
                              setManualPinMode(false);
                              setAdFilterPin(val);
                              setAdPinCode(val === "default" ? "" : val);
                            }
                          }}
                          className="pl-10 pr-4 py-2.5 bg-white border border-gray-300 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-[#2c4c5b] focus:border-[#2c4c5b] shadow-sm transition-all min-w-[240px]"
                        >
                          <option value="default" className="text-emerald-600 font-bold">Default Ads (Global Fallback)</option>
                          <optgroup label="Regions with Active Users">
                            {analytics.uniqueUserPrefixes.map(prefix => (
                              <option key={prefix} value={prefix}>{prefix}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Other Targeting Regions">
                            {analytics.uniqueAdPrefixes.filter(p => p !== 'default' && !analytics.uniqueUserPrefixes.includes(p)).map(prefix => (
                              <option key={prefix} value={prefix}>{prefix}</option>
                            ))}
                          </optgroup>
                          <option value="custom" className="text-blue-600 font-bold">+ New Target PIN</option>
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 animate-in slide-in-from-right-2">
                        <div className="relative">
                          <input 
                            type="text" 
                            placeholder="Enter PIN (e.g. 560021)"
                            value={adPinCode}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAdPinCode(val);
                            }}
                            className="w-48 px-4 py-2.5 border-2 border-[#2c4c5b] rounded-xl text-sm font-bold focus:outline-none placeholder:font-normal placeholder:text-gray-400"
                            autoFocus
                          />
                          <div className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-bold text-[#2c4c5b] uppercase tracking-wider">New Targeting Region</div>
                        </div>
                        <button 
                          onClick={() => {
                            setManualPinMode(false);
                            setAdFilterPin("default");
                            setAdPinCode("");
                          }}
                          className="p-2.5 bg-gray-100 hover:bg-gray-200 rounded-xl text-gray-500 transition-colors"
                          title="Cancel"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
            </div>

            {adError && (
              <div className="bg-red-50 border border-red-100 text-red-600 p-3 rounded-xl text-sm font-medium flex items-center gap-2 animate-in fade-in">
                <ShieldAlert className="h-4 w-4" /> {adError}
              </div>
            )}
            {adSuccess && (
              <div className="bg-emerald-50 border border-emerald-100 text-emerald-600 p-3 rounded-xl text-sm font-medium flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="h-4 w-4" /> Changes saved successfully.
              </div>
            )}

            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm relative">
              {isFetchingSubAds && (
                <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 text-[#2c4c5b] animate-spin" />
                    <span className="text-xs font-bold text-[#2c4c5b]">Fetching region data...</span>
                  </div>
                </div>
              )}
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th scope="col" className="px-6 py-4 text-left text-xs font-bold text-gray-400 uppercase tracking-widest">Ad Position</th>
                    <th scope="col" className="px-6 py-4 text-left text-xs font-bold text-gray-400 uppercase tracking-widest">Current creative</th>
                    <th scope="col" className="px-6 py-4 text-left text-xs font-bold text-gray-400 uppercase tracking-widest">Target PIN</th>
                    <th scope="col" className="px-6 py-4 text-right text-xs font-bold text-gray-400 uppercase tracking-widest">Management</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {REGIONS.map((region) => {
                    const activePrefix = analytics.standardizedFilterPin;
                    const adsForRegion = ads.filter(ad => 
                      ad.region === region.id && 
                      (ad.pinCode === analytics.standardizedFilterPin)
                    );
                    
                    const isRowDisabled = !analytics.standardizedFilterPin;

                    return (
                      <tr key={region.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center text-[#2c4c5b] font-bold text-xs uppercase">
                              {region.id}
                            </div>
                            <span className="text-sm font-bold text-gray-700">{region.name}</span>
                          </div>
                          <span className="text-[10px] text-gray-400 mt-1 block font-mono">{region.ratio}</span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap lowercase">
                          {adsForRegion.length > 0 ? (
                            <div className="flex items-center gap-3">
                              <img 
                                src={adsForRegion[0].imageBase64} 
                                alt="preview" 
                                className={`${
                                  region.id.endsWith('a') || region.id.endsWith('d') 
                                    ? 'h-6 w-32' 
                                    : 'h-20 w-10'
                                } object-cover rounded border border-gray-100 bg-gray-50 shadow-sm`} 
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400 italic">Empty Slot</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`text-xs font-bold px-2 py-1 rounded-md ${adsForRegion.length > 0 ? 'bg-blue-50 text-blue-600' : (activePrefix ? 'bg-gray-50 text-gray-400' : 'text-gray-300')}`}>
                            {adsForRegion.length > 0 ? adsForRegion[0].pinCode : (activePrefix || "—")}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-2">
                            {adsForRegion.length > 0 ? (
                              <>
                                <label className="cursor-pointer p-2 hover:bg-emerald-50 text-emerald-600 rounded-lg transition-colors border border-transparent hover:border-emerald-100" title="Replace Image">
                                  <Upload className="h-4 w-4" />
                                  <input 
                                    type="file" 
                                    className="hidden" 
                                    onChange={(e) => {
                                      const normalized = adsForRegion[0].pinCode;
                                      handleImageUpload(e, normalized, region.id);
                                    }} 
                                  />
                                </label>
                                <button 
                                  onClick={() => handleDeleteAd(adsForRegion[0].id)}
                                  className="p-2 hover:bg-red-50 text-red-400 hover:text-red-600 rounded-lg transition-colors border border-transparent hover:border-red-100"
                                  title="Remove Ad"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            ) : (
                              <label className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isRowDisabled ? 'bg-gray-50 text-gray-300 cursor-not-allowed opacity-50' : 'bg-[#e5e0d8] text-[#2c4c5b] hover:bg-[#d1c8b8] cursor-pointer'}`}>
                                <Upload className="h-3.5 w-3.5" />
                                Upload
                                <input 
                                  type="file" 
                                  className="hidden" 
                                  disabled={isRowDisabled}
                                  onChange={(e) => {
                                    const prefix = (activePrefix || "").trim();
                                    if (prefix) {
                                      handleImageUpload(e, prefix, region.id);
                                    } else {
                                      setAdError("Select a region first");
                                    }
                                  }} 
                                />
                              </label>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "analytics" && (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h3 className="text-xl font-semibold text-gray-800">Marketing Dashboard</h3>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-gray-500" />
              <select 
                value={selectedRegionFilter}
                onChange={(e) => setSelectedRegionFilter(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-[#2c4c5b] focus:border-[#2c4c5b] bg-white shadow-sm"
              >
                <option value="All">All User Regions</option>
                {analytics.uniqueUserPrefixes.map(prefix => (
                  <option key={prefix} value={prefix}>{prefix}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 flex flex-col">
              <span className="text-gray-500 text-sm font-medium flex items-center gap-2 mb-2">
                <Users className="h-4 w-4" /> Total Users
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">{analytics.totalUsers}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 flex flex-col">
              <span className="text-gray-500 text-sm font-medium flex items-center gap-2 mb-2">
                <Activity className="h-4 w-4" /> Active Today
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">{analytics.activeToday}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 flex flex-col">
              <span className="text-gray-500 text-sm font-medium flex items-center gap-2 mb-2">
                <CalendarDays className="h-4 w-4" /> 30-Day Active
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">{analytics.activeLast30Days}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 flex flex-col">
              <span className="text-gray-500 text-sm font-medium flex items-center gap-2 mb-2">
                <Download className="h-4 w-4" /> PDF Downloads
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">{analytics.totalDownloads}</span>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 flex flex-col">
              <span className="text-gray-500 text-sm font-medium flex items-center gap-2 mb-2">
                <MapPin className="h-4 w-4" /> Top Region
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">
                {analytics.topRegions.length > 0 ? analytics.topRegions[0].prefix : "N/A"}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-8">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-gray-700" />
                  <h3 className="text-lg font-semibold text-gray-800">Regional Marketing Analytics</h3>
                </div>
                <span className="text-sm text-gray-500">Target ads based on regional activity</span>
              </div>
              
              {analytics.topRegions.length > 0 ? (
                <div className="border border-gray-200 rounded-lg overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Region (PIN Prefix)</th>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Active Users</th>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PDF Downloads</th>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Top Interest</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {analytics.topRegions.map((region) => (
                        <tr key={region.prefix} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-sm font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              {region.prefix}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                            {region.users}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                            {region.pdfDownloads}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            {region.topInterest !== "N/A" ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                {region.topInterest}
                              </span>
                            ) : (
                              <span className="text-gray-400 italic">N/A</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
                  <MapPin className="h-8 w-8 text-gray-400 mx-auto mb-3" />
                  <p className="text-gray-500 font-medium">No regional data available yet.</p>
                  <p className="text-sm text-gray-400 mt-1">Users need to provide their PIN code and generate PDFs to populate this dashboard.</p>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="h-5 w-5 text-gray-700" />
                <h3 className="text-lg font-semibold text-gray-800">Overall Intent Distribution</h3>
              </div>
              
              <div className="bg-white border border-gray-200 rounded-lg p-4 h-[320px] flex flex-col">
                {analytics.chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                    <BarChart data={analytics.chartData} layout="vertical" margin={{ top: 5, right: 20, left: 40, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" />
                      <YAxis dataKey="name" type="category" width={100} tick={{fontSize: 12}} />
                      <Tooltip 
                        cursor={{fill: '#f3f4f6'}}
                        contentStyle={{borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'}}
                      />
                      <Bar dataKey="value" fill="#2c4c5b" radius={[0, 4, 4, 0]}>
                        {analytics.chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={index === 0 ? '#2c4c5b' : '#4a7c91'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center">
                    <BarChart3 className="h-8 w-8 text-gray-300 mb-2" />
                    <p className="text-sm text-gray-500 italic">No intent data collected yet.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 bg-blue-50 border border-blue-100 rounded-lg p-4 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-blue-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-blue-900">Privacy-First Intent Tracking</h4>
              <p className="text-sm text-blue-700 mt-1">Data is aggregated and anonymized using zero-knowledge intent tracking. No individual search queries or PII are stored. We only track broad category interests by region to help advertisers serve relevant content.</p>
            </div>
          </div>
        </div>
      )}
      {activeTab === "users" && isSuperAdmin && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-600 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-red-800 uppercase tracking-wider">Internal Only - Do Not Share</h3>
              <p className="text-sm text-red-600 mt-1">This tab contains sensitive user data including full email addresses and exact PIN codes. It is restricted to the administrator account.</p>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-800">User Database</h3>
            <label className="flex items-center gap-2 cursor-pointer bg-white border border-gray-300 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors">
              <input 
                type="checkbox" 
                checked={filter30Days}
                onChange={(e) => setFilter30Days(e.target.checked)}
                className="rounded text-[#2c4c5b] focus:ring-[#2c4c5b]"
              />
              <span className="text-sm font-medium text-gray-700 flex items-center gap-1">
                <Filter className="h-4 w-4" />
                Monthly Active (Last 30 Days)
              </span>
            </label>
          </div>

          <div className="border border-gray-200 rounded-lg overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User Email</th>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Join Date</th>
                  <th 
                    scope="col" 
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors group"
                    onClick={() => handleSort('lastLogin')}
                  >
                    <div className="flex items-center gap-1">
                      Last Login
                      <ArrowUpDown className={`h-3 w-3 ${sortConfig.key === 'lastLogin' ? 'text-[#2c4c5b]' : 'text-gray-400 group-hover:text-gray-600'}`} />
                    </div>
                  </th>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PIN Code</th>
                  <th 
                    scope="col" 
                    className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 transition-colors group"
                    onClick={() => handleSort('pdfDownloads')}
                  >
                    <div className="flex items-center gap-1">
                      PDF Downloads
                      <ArrowUpDown className={`h-3 w-3 ${sortConfig.key === 'pdfDownloads' ? 'text-[#2c4c5b]' : 'text-gray-400 group-hover:text-gray-600'}`} />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {processedUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                      {user.email}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Unknown'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {user.lastLogin ? new Date(user.lastLogin).toLocaleString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      }) : 'Unknown'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                      {user.pinCode || <span className="text-gray-400 italic font-sans">N/A</span>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                      {user.pdfDownloads || 0}
                    </td>
                  </tr>
                ))}
                {processedUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-sm text-gray-500 italic">
                      No users found matching the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {activeTab === "admins" && isSuperAdmin && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-6">
            <h3 className="text-lg font-bold text-gray-800 mb-2">Manage Admin Access</h3>
            <p className="text-sm text-gray-600 mb-6">Add secondary admin emails. These users will have access to Ads and Analytics but cannot view specific user details or manage other admins.</p>
            
            <div className="flex flex-col sm:flex-row gap-3">
              <input 
                type="email" 
                placeholder="new-admin@gmail.com"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none"
              />
              <button 
                onClick={handleAddAdmin}
                className="bg-red-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-red-700 transition-colors flex items-center justify-center gap-2"
              >
                <ShieldCheck className="h-4 w-4" />
                Add Admin
              </button>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Admin Email</th>
                  <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Added At</th>
                  <th className="px-6 py-3 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                <tr className="bg-emerald-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-emerald-800 flex items-center gap-2">
                    jvsubhash@gmail.com
                    <span className="text-[10px] bg-emerald-200 text-emerald-900 px-1.5 py-0.5 rounded uppercase">Super Admin</span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-emerald-700">Permanent</td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <span className="text-emerald-400 italic">System Owner</span>
                  </td>
                </tr>
                {adminEmails.map((admin) => (
                  <tr key={admin.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{admin.email}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{new Date(admin.addedAt).toLocaleDateString()}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button 
                        onClick={() => handleRemoveAdmin(admin.id)}
                        className="text-red-500 hover:text-red-700 p-2 rounded-lg hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
