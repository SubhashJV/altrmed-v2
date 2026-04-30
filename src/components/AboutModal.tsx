import { motion, AnimatePresence } from "motion/react";
import { X, Info, Shield, MapPin, Globe, Mail, Phone, Handshake } from "lucide-react";
import { LotusLogo } from "./LotusLogo";

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AboutModal({ isOpen, onClose }: AboutModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[92%] sm:w-full max-w-lg bg-white rounded-3xl shadow-2xl z-[70] overflow-hidden border border-emerald-50 flex flex-col max-h-[85vh] sm:max-h-[90vh]"
          >
            {/* Header with clean brand background */}
            <div className="bg-white border-b border-gray-100 p-5 sm:p-8 relative shrink-0">
              <button
                onClick={onClose}
                className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
                <div className="bg-emerald-50 p-1.5 sm:p-2 rounded-xl shadow-sm border border-emerald-100">
                  <LotusLogo className="w-6 h-6 sm:w-8 sm:h-8" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#2c4c5b]">
                  About Altr<span className="text-[#4caf50]">Med</span>
                </h2>
              </div>
              <p className="text-gray-500 text-xs sm:text-sm leading-relaxed max-w-[90%] font-medium">
                Your multilingual wellness companion for alternative and holistic health information.
              </p>
            </div>

            {/* Content Body */}
            <div className="p-5 sm:p-8 space-y-4 sm:space-y-6 overflow-y-auto custom-scrollbar flex-1">
              <div className="space-y-4">
                <div className="flex gap-3 sm:gap-4">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-emerald-50 p-1.5 sm:p-2 rounded-lg text-emerald-600">
                      <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed">
                    AltrMed is a multilingual wellness companion that helps you explore alternative medicine and holistic well-being in a simple and accessible way. You can type, speak, or upload a health-related image to receive structured wellness guidance inspired by Ayurveda, herbalism, food-based support, lifestyle care, and other traditional approaches.
                  </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-amber-50 p-1.5 sm:p-2 rounded-lg text-amber-600">
                      <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed italic">
                    <span className="font-bold text-gray-800 not-italic block mb-1">Medical Disclaimer:</span>
                    AltrMed is designed for educational use only. It does not diagnose, prescribe, or replace professional medical advice. For emergencies, severe symptoms, or ongoing health concerns, please consult a qualified healthcare professional.
                  </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-blue-50 p-1.5 sm:p-2 rounded-lg text-blue-600">
                      <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed">
                    The app is free for users and supported by region-based advertising in downloadable PDF reports. You may allow location access or enter your PIN code manually to help personalize regional content.
                  </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-indigo-50 p-1.5 sm:p-2 rounded-lg text-indigo-600">
                      <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <p className="text-gray-600 text-sm leading-relaxed font-medium">
                    AltrMed is here to make wellness information easier to understand, more inclusive, and available in the language you are most comfortable with.
                  </p>
                </div>

                <div className="flex gap-3 sm:gap-4">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-purple-50 p-1.5 sm:p-2 rounded-lg text-purple-600">
                      <Handshake className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                  </div>
                  <div className="text-gray-600 text-sm leading-relaxed">
                    <p className="font-bold text-gray-800 mb-1">Sponsorship & Advertising:</p>
                    Interested in partnering with AltrMed? Contact us to express your interest in sponsoring or advertising:
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-emerald-600" />
                        <a href="mailto:altrmedin@gmail.com" className="text-emerald-600 hover:underline">altrmedin@gmail.com</a>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <a href="tel:+916360632279" className="text-emerald-600 hover:underline">+91 6360632279</a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-8 py-4 sm:py-5 bg-gray-50 border-t border-gray-100 flex justify-end shrink-0">
              <button
                onClick={onClose}
                className="w-full sm:w-auto px-6 py-2.5 sm:py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-200 transition-all hover:scale-105 active:scale-95"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
