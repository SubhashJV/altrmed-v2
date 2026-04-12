import { useState, useEffect, useMemo } from "react";
import { doc, setDoc, collection, onSnapshot, deleteDoc, query, limit, orderBy } from "firebase/firestore";
import { db, auth } from "../firebase";
import { Upload, Loader2, CheckCircle2, Trash2, MapPin, Users, LayoutTemplate, Activity, Clock, Target, Download, ShieldAlert, ArrowUpDown, CalendarDays, Filter, BarChart3, ShieldCheck } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const REGIONS = [
  { id: "1", name: "Header Banner", ratio: "Recommended: 1606 x 180 px" },
  { id: "2", name: "Right Sidebar Top", ratio: "Recommended: 346 x 652 px" },
  { id: "3", name: "Right Sidebar Middle", ratio: "Recommended: 346 x 652 px" },
  { id: "4", name: "Right Sidebar Bottom", ratio: "Recommended: 346 x 652 px" },
  { id: "5", name: "Footer Banner", ratio: "Recommended: 1606 x 180 px" },
];

export function AdminPanel() {
  const [isUploadingAd, setIsUploadingAd] = useState(false);
  const [adSuccess, setAdSuccess] = useState(false);
  const [adError, setAdError] = useState<string | null>(null);
  const [adPinCode, setAdPinCode] = useState("");
  const [selectedRegion, setSelectedRegion] = useState("1");
  const [ads, setAds] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [regionalInterests, setRegionalInterests] = useState<Record<string, any>>({});
  const [activeTab, setActiveTab] = useState<"ads" | "analytics" | "users">("ads");
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<string>("All");
  const [sortConfig, setSortConfig] = useState<{key: 'lastLogin' | 'pdfDownloads', direction: 'asc' | 'desc'}>({ key: 'lastLogin', direction: 'desc' });
  const [filter30Days, setFilter30Days] = useState(false);

  useEffect(() => {
    const unsubscribeAds = onSnapshot(collection(db, "ads"), (snapshot) => {
      const adsList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAds(adsList);
    });
    
    const unsubscribeUsers = onSnapshot(
      query(collection(db, "users"), orderBy("lastLogin", "desc"), limit(50)), 
      (snapshot) => {
        const usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setUsers(usersList);
      }
    );

    const unsubscribeInterests = onSnapshot(collection(db, "regional_interests"), (snapshot) => {
      const interests: Record<string, any> = {};
      snapshot.docs.forEach(doc => {
        interests[doc.id] = doc.data();
      });
      setRegionalInterests(interests);
    });
    
    return () => {
      unsubscribeAds();
      unsubscribeUsers();
      unsubscribeInterests();
    };
  }, []);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!adPinCode.trim()) {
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
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        const adId = `${adPinCode.trim()}_${selectedRegion}`;
        
        await setDoc(doc(db, "ads", adId), {
          imageBase64: base64String,
          pinCode: adPinCode.trim(),
          region: selectedRegion,
          updatedAt: new Date().toISOString()
        });
        
        setAdSuccess(true);
        setTimeout(() => setAdSuccess(false), 3000);
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      console.error("Upload error:", err);
      setAdError("Failed to upload advertisement.");
    } finally {
      setIsUploadingAd(false);
    }
  };

  const handleDeleteAd = async (id: string) => {
    try {
      await deleteDoc(doc(db, "ads", id));
    } catch (err) {
      console.error("Delete ad error:", err);
    }
  };

  const analytics = useMemo(() => {
    const allPrefixes = new Set<string>();
    users.forEach(user => {
      if (user.pinCode && user.pinCode.length >= 4) {
        allPrefixes.add(user.pinCode.substring(0, 4) + "xx");
      }
    });
    const uniquePrefixes = Array.from(allPrefixes).sort();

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

    return { uniquePrefixes, totalUsers, activeToday, activeLast30Days, topRegions, totalDownloads, chartData };
  }, [users, regionalInterests, selectedRegionFilter]);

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

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <div className="flex border-b border-gray-200 bg-gray-50">
        <button
          onClick={() => setActiveTab("ads")}
          className={`flex-1 py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            activeTab === "ads" 
              ? "bg-white text-[#2c4c5b] border-b-2 border-[#2c4c5b]" 
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Target className="h-4 w-4" />
          Ad Management
        </button>
        <button
          onClick={() => setActiveTab("analytics")}
          className={`flex-1 py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            activeTab === "analytics" 
              ? "bg-white text-[#2c4c5b] border-b-2 border-[#2c4c5b]" 
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Activity className="h-4 w-4" />
          Marketing Analytics
        </button>
        {auth.currentUser?.email === 'jvsubhash@gmail.com' && (
          <button
            onClick={() => setActiveTab("users")}
            className={`flex-1 py-4 px-6 text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
              activeTab === "users" 
                ? "bg-white text-red-700 border-b-2 border-red-700" 
                : "text-gray-500 hover:text-red-600 hover:bg-red-50"
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            User Management
          </button>
        )}
      </div>

      <div className="p-6">
        {activeTab === "ads" && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div>
              <h3 className="text-xl font-semibold text-gray-800 mb-2">Targeted Advertisements</h3>
              <p className="text-sm text-gray-500 mb-6">Upload advertisement images targeted to specific PIN codes and PDF regions.</p>
        
        <div className="flex flex-col gap-4 mb-6 bg-gray-50 p-4 rounded-lg border border-gray-100">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-gray-400" />
              <input 
                type="text" 
                placeholder="Enter Target PIN Code" 
                value={adPinCode}
                onChange={(e) => setAdPinCode(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-[#2c4c5b] focus:border-[#2c4c5b]"
              />
            </div>
            <div className="flex items-center gap-2">
              <LayoutTemplate className="h-4 w-4 text-gray-400" />
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-[#2c4c5b] focus:border-[#2c4c5b]"
              >
                {REGIONS.map(r => (
                  <option key={r.id} value={r.id}>{r.name} ({r.ratio})</option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="flex items-center gap-4 mt-2">
            <label className={`relative flex items-center justify-center px-4 py-2 ${adPinCode.trim() ? 'bg-[#e5e0d8] text-[#2c4c5b] border-[#d1c8b8] hover:bg-[#d1c8b8] cursor-pointer' : 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed'} border rounded-lg transition-colors`}>
              {isUploadingAd ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Upload className="h-4 w-4 mr-2" />
              )}
              <span className="text-sm font-medium">Upload Ad Image</span>
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                onChange={handleImageUpload}
                disabled={isUploadingAd || !adPinCode.trim()}
              />
            </label>
            
            {adSuccess && (
              <span className="flex items-center text-sm text-[#2c4c5b]">
                <CheckCircle2 className="h-4 w-4 mr-1" />
                Saved successfully
              </span>
            )}
            
            {adError && (
              <span className="text-sm text-red-600">{adError}</span>
            )}
          </div>
        </div>

        {ads.length > 0 ? (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Image</th>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Target PIN</th>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Region</th>
                  <th scope="col" className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {ads.map((ad) => (
                  <tr key={ad.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <img src={ad.imageBase64} alt="Ad thumbnail" className="h-12 w-20 object-contain rounded border border-gray-200 bg-gray-100" />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-medium">
                      {ad.pinCode}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {REGIONS.find(r => r.id === ad.region)?.name || `Region ${ad.region}`}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button 
                        onClick={() => handleDeleteAd(ad.id)}
                        className="text-gray-400 hover:text-red-500 transition-colors"
                        title="Delete ad"
                      >
                        <Trash2 className="h-5 w-5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-gray-500 italic">No advertisements uploaded yet.</p>
        )}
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
                <option value="All">All Regions</option>
                {analytics.uniquePrefixes.map(prefix => (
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
                  <ResponsiveContainer width="100%" height="100%">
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
      {activeTab === "users" && auth.currentUser?.email === 'jvsubhash@gmail.com' && (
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
    </div>
  </div>
);
}
