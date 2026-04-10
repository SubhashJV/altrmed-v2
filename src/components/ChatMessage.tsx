import Markdown from "react-markdown";
import { User, Volume2, Square, Loader2 } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { generateSpeech } from "../lib/gemini";
import { LotusLogo } from "../App";

interface ChatMessageProps {
  role: "user" | "model";
  text: string;
  imageUrl?: string;
  languageCode: string;
}

export function ChatMessage({ role, text, imageUrl, languageCode }: ChatMessageProps) {
  const isUser = role === "user";
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const stopRequestedRef = useRef(false);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRequestedRef.current = true;
      if (sourceNodeRef.current) {
        try { sourceNodeRef.current.stop(); } catch (e) {}
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        try { audioContextRef.current.close(); } catch (e) {}
      }
    };
  }, []);

  const handleSpeak = async () => {
    if (isPlaying || isAudioLoading) {
      stopRequestedRef.current = true;
      if (sourceNodeRef.current) {
        try { sourceNodeRef.current.stop(); } catch (e) {}
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        try { audioContextRef.current.close(); } catch (e) {}
      }
      setIsPlaying(false);
      setIsAudioLoading(false);
      return;
    }

    setIsAudioLoading(true);
    stopRequestedRef.current = false;
    
    try {
      // Strip markdown characters for better reading
      const plainText = text
        .replace(/[*_#`]/g, '')
        .replace(/\[(.*?)\]\(.*?\)/g, '$1')
        .replace(/\n/g, ' ');

      // Split text into chunks to stream the audio playback (reduces time to first audio)
      const rawChunks = plainText.match(/[^.!?\n]+[.!?\n]*/g)?.map(c => c.trim()).filter(Boolean) || [plainText];
      const chunks: string[] = [];
      let currentChunk = "";
      for (const chunk of rawChunks) {
        currentChunk += (currentChunk ? " " : "") + chunk;
        // Group sentences together (approx 250 chars) to sound more natural and reduce API calls
        if (currentChunk.length > 250) {
          chunks.push(currentChunk);
          currentChunk = "";
        }
      }
      if (currentChunk) {
        chunks.push(currentChunk);
      }

      const languageName = languageCode === 'en-IN' ? 'English (Indian Accent)' : languageCode;
      
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioContextRef.current = audioCtx;

      // Start fetching the first chunk immediately
      let nextChunkPromise = generateSpeech(chunks[0], languageName);

      for (let i = 0; i < chunks.length; i++) {
        if (stopRequestedRef.current) break;

        const base64Audio = await nextChunkPromise;
        
        // Start fetching the next chunk in the background while we process/play the current one
        if (i + 1 < chunks.length) {
          nextChunkPromise = generateSpeech(chunks[i + 1], languageName);
        }

        if (!base64Audio) {
          console.warn("Received empty audio for chunk:", chunks[i]);
          continue;
        }
        if (stopRequestedRef.current) break;

        const binaryString = atob(base64Audio);
        const len = binaryString.length;
        const buffer = audioCtx.createBuffer(1, len / 2, 24000);
        const channelData = buffer.getChannelData(0);
        
        for (let j = 0; j < len / 2; j++) {
          const byte1 = binaryString.charCodeAt(j * 2);
          const byte2 = binaryString.charCodeAt(j * 2 + 1);
          const int16 = (byte2 << 8) | byte1;
          channelData[j] = int16 >= 0x8000 ? -(0x10000 - int16) / 32768 : int16 / 32768;
        }

        // Once the first chunk is ready, update UI
        if (i === 0) {
          setIsAudioLoading(false);
          setIsPlaying(true);
        }

        // Play the chunk and wait for it to finish before moving to the next
        await new Promise<void>((resolve) => {
          if (stopRequestedRef.current) {
            resolve();
            return;
          }
          const source = audioCtx.createBufferSource();
          sourceNodeRef.current = source;
          source.buffer = buffer;
          source.connect(audioCtx.destination);
          source.onended = () => resolve();
          source.start();
        });
      }
    } catch (error: any) {
      console.error("Error generating or playing speech:", error);
      if (!stopRequestedRef.current) {
        if (error?.message?.includes("429") || error?.message?.includes("RESOURCE_EXHAUSTED") || error?.status === 429) {
          alert("API quota exceeded for text-to-speech. Please try again later or check your Gemini API billing details.");
        } else {
          alert("Failed to generate speech. Please try again.");
        }
      }
    } finally {
      if (!stopRequestedRef.current) {
        setIsAudioLoading(false);
        setIsPlaying(false);
      }
    }
  };

  return (
    <div className={`flex w-full mb-6 ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`flex max-w-[80%] ${isUser ? "flex-row-reverse" : "flex-row"}`}>
        <div
          className={`flex-shrink-0 h-10 w-10 rounded-full flex items-center justify-center ${
            isUser ? "bg-[#e5e0d8] ml-3" : "bg-emerald-50 mr-3"
          }`}
        >
          {isUser ? <User className="h-6 w-6 text-[#2c4c5b]" /> : <LotusLogo className="h-6 w-6" />}
        </div>
        <div
          className={`relative px-5 py-4 rounded-2xl shadow-sm ${
            isUser
              ? "bg-[#2c4c5b] text-white rounded-tr-none"
              : "bg-white border border-[#e5e0d8] text-gray-800 rounded-tl-none"
          }`}
        >
          {imageUrl && (
            <img
              src={imageUrl}
              alt="Uploaded by user"
              className="max-w-full h-auto rounded-lg mb-3 max-h-64 object-cover"
            />
          )}
          {text && (
            <div className={`prose prose-sm max-w-none ${isUser ? "prose-invert" : ""}`}>
              <Markdown>{text}</Markdown>
            </div>
          )}
          
          {!isUser && text && (
            <button
              onClick={handleSpeak}
              disabled={isAudioLoading}
              className="absolute -bottom-3 -right-3 bg-white border border-gray-200 rounded-full p-2 shadow-md hover:bg-gray-50 transition-colors disabled:opacity-50"
              title={isPlaying ? "Stop speaking" : "Read aloud"}
            >
              {isAudioLoading ? (
                <Loader2 className="h-4 w-4 text-emerald-500 animate-spin" />
              ) : isPlaying ? (
                <Square className="h-4 w-4 text-red-500 fill-current" />
              ) : (
                <Volume2 className="h-4 w-4 text-gray-500" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
