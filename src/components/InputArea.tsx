import { useState, useRef, useEffect } from "react";
import { Send, Mic, Image as ImageIcon, X, Square, Camera } from "lucide-react";
import { translations } from "../lib/translations";

interface InputAreaProps {
  onSendMessage: (text: string, image: File | null) => void;
  isLoading: boolean;
  languageCode: string;
}

export function InputArea({ onSendMessage, isLoading, languageCode }: InputAreaProps) {
  const [text, setText] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const initialTextRef = useRef("");

  useEffect(() => {
    // Initialize Speech Recognition
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      // Setting continuous to false is the most reliable way to fix Android/Samsung duplication bugs.
      // It will automatically stop when the user pauses, acting like a standard voice message.
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = true;

      recognitionRef.current.onresult = (event: any) => {
        let currentTranscript = "";

        for (let i = 0; i < event.results.length; ++i) {
          currentTranscript += event.results[i][0].transcript;
        }

        const newText = (initialTextRef.current + " " + currentTranscript).replace(/\s+/g, ' ').trim();
        setText(newText);
      };

      recognitionRef.current.onerror = (event: any) => {
        if (event.error !== 'no-speech') {
          console.error("Speech recognition error", event.error);
        }
        setIsRecording(false);
        if (event.error === 'not-allowed') {
          alert("Microphone access was denied. Please allow microphone access in your browser settings to use voice chat.");
        } else if (event.error === 'no-speech') {
          // Ignore no-speech error, it just means the user was silent
          console.log("No speech detected. Microphone turned off.");
        }
      };

      recognitionRef.current.onend = () => {
        setIsRecording(false);
      };
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = languageCode;
    }
  }, [languageCode]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeImage = () => {
    setImage(null);
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in your browser.");
      return;
    }

    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        initialTextRef.current = text;
        recognitionRef.current.start();
        setIsRecording(true);
      } catch (e) {
        console.error(e);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((text.trim() || image) && !isLoading) {
      onSendMessage(text, image);
      setText("");
      removeImage();
      if (isRecording) {
        recognitionRef.current?.stop();
        setIsRecording(false);
      }
    }
  };

  const t = translations[languageCode] || translations["en-IN"];

  return (
    <div className="bg-white border-t border-gray-200 p-2 sm:p-4">
      {imagePreview && (
        <div className="mb-3 relative inline-block">
          <img src={imagePreview} alt="Preview" className="h-20 rounded-md border border-gray-300" />
          <button
            onClick={removeImage}
            className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 shadow-sm hover:bg-red-600"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <div className="flex-1 bg-white rounded-2xl border border-gray-300 focus-within:border-[#2c4c5b] focus-within:ring-1 focus-within:ring-[#2c4c5b] transition-all overflow-hidden flex items-end shadow-sm">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="p-2 sm:p-3 text-gray-400 hover:text-[#2c4c5b] transition-colors"
            title="Take Photo"
          >
            <Camera className="h-5 w-5" />
          </button>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            ref={cameraInputRef}
            onChange={handleImageChange}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2 sm:p-3 text-gray-400 hover:text-[#2c4c5b] transition-colors"
            title="Upload Image"
          >
            <ImageIcon className="h-5 w-5" />
          </button>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            ref={fileInputRef}
            onChange={handleImageChange}
          />
          
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={isRecording}
            placeholder={isRecording ? t.listening : t.inputPlaceholder}
            className="flex-1 max-h-32 min-h-[44px] bg-transparent border-none focus:ring-0 resize-none py-3 px-1 sm:px-2 text-gray-700 text-sm sm:text-base disabled:opacity-50"
            rows={1}
            spellCheck={false}
            data-gramm="false"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
          />
          
          <button
            type="button"
            onClick={toggleRecording}
            className={`p-2 sm:p-3 transition-colors ${
              isRecording ? "text-red-500 animate-pulse" : "text-gray-400 hover:text-[#2c4c5b]"
            }`}
            title={isRecording ? "Stop recording" : "Start voice input"}
          >
            {isRecording ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-5 w-5" />}
          </button>
        </div>
        
        <button
          type="submit"
          disabled={(!text.trim() && !image) || isLoading}
          className="bg-[#2c4c5b] text-white rounded-full p-3 h-12 w-12 flex items-center justify-center hover:bg-[#1a3644] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
        >
          <Send className="h-5 w-5 ml-1" />
        </button>
      </form>
    </div>
  );
}
