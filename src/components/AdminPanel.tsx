import { useState, useEffect, useMemo } from "react";
import { doc, setDoc, collection, onSnapshot, deleteDoc, query, limit, orderBy } from "firebase/firestore";
import { db } from "../firebase";
import { Upload, Loader2, CheckCircle2, Trash2, MapPin, Users, LayoutTemplate, Activity, Clock, Target } from "lucide-react";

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
  const [activeTab, setActiveTab] = useState<"ads" | "analytics">("ads");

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
    
    return () => {
      unsubscribeAds();
      unsubscribeUsers();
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
    const totalUsers = users.length;
    const activeToday = users.filter(u => {
      if (!u.lastActive && !u.lastLogin) return false;
      const date = new Date(u.lastActive || u.lastLogin);
      const today = new Date();
      return date.toDateString() === today.toDateString();
    }).length;
    
    const pinCodeStats = users.reduce((acc: Record<string, number>, user) => {
      if (user.pinCode) {
        acc[user.pinCode] = (acc[user.pinCode] || 0) + 1;
      }
      return acc;
    }, {});
    
    const topPinCodes = Object.entries(pinCodeStats)
      .sort(([, a], [, b]) => (b as number) - (a as number))
      .slice(0, 5);

    return { totalUsers, activeToday, topPinCodes };
  }, [users]);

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
          Visitor Analytics
        </button>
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                <MapPin className="h-4 w-4" /> Top PIN Code
              </span>
              <span className="text-3xl font-bold text-[#2c4c5b]">
                {analytics.topPinCodes.length > 0 ? analytics.topPinCodes[0][0] : "N/A"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-2 mb-4">
                <Clock className="h-5 w-5 text-gray-700" />
                <h3 className="text-lg font-semibold text-gray-800">Recent Activity</h3>
              </div>
              
              {users.length > 0 ? (
                <div className="border border-gray-200 rounded-lg overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email Address</th>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PIN Code</th>
                        <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Last Active</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {users.map((user) => (
                        <tr key={user.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {user.email}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            {user.pinCode ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                {user.pinCode}
                              </span>
                            ) : (
                              <span className="text-gray-400 italic">Unknown</span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            {user.lastActive || user.lastLogin ? new Date(user.lastActive || user.lastLogin).toLocaleString(undefined, {
                              year: 'numeric',
                              month: 'numeric',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            }) : 'Unknown'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">No users registered yet.</p>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2 mb-4">
                <MapPin className="h-5 w-5 text-gray-700" />
                <h3 className="text-lg font-semibold text-gray-800">Top Locations</h3>
              </div>
              
              <div className="bg-white border border-gray-200 rounded-lg p-4">
                {analytics.topPinCodes.length > 0 ? (
                  <div className="space-y-4">
                    {analytics.topPinCodes.map(([pin, count], index) => (
                      <div key={pin} className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-medium text-gray-500 w-4">{index + 1}.</span>
                          <span className="text-sm font-semibold text-gray-900">{pin}</span>
                        </div>
                        <span className="text-sm text-gray-500 bg-gray-100 px-2 py-1 rounded-md">
                          {count as number} user{(count as number) !== 1 ? 's' : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic text-center py-4">No location data available.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  </div>
);
}
