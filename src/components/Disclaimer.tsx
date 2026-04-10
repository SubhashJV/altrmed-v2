import { AlertTriangle } from "lucide-react";
import { translations } from "../lib/translations";

export function Disclaimer({ languageCode }: { languageCode: string }) {
  const t = translations[languageCode] || translations["en-IN"];
  return (
    <div className="bg-amber-50 border-l-4 border-amber-500 p-4 mb-4 rounded-r-md shadow-sm">
      <div className="flex items-start">
        <div className="flex-shrink-0">
          <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" />
        </div>
        <div className="ml-3">
          <div className="text-sm text-amber-700">
            <p>{t.disclaimer}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
