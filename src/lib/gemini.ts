import { GoogleGenAI, Modality } from "@google/genai";
import { translations } from "./translations";

// Support both AI Studio environment (process.env) and standard Vite deployments (import.meta.env)
const apiKey = import.meta.env.VITE_GEMINI_API_KEY || (typeof process !== 'undefined' ? process.env.GEMINI_API_KEY : undefined);

if (!apiKey) {
  console.error("Gemini API Key is missing. Please set VITE_GEMINI_API_KEY or GEMINI_API_KEY environment variable.");
}

const ai = new GoogleGenAI({ apiKey: apiKey || "" });

export async function generateResponse(
  history: any[],
  newMessage: string,
  imageFile: File | null,
  languageName: string,
  languageCode: string = "en-IN"
) {
  const t = translations[languageCode] || translations["en-IN"];
  const systemInstruction = `You are an informational alternative medicine assistant and wellness educator.

Your primary goal is to provide General Health Summaries and identify critical "Doctor-Triggers".

--------------------------------------------------

BLOOD REPORT ANALYSIS (MANDATORY):
If the user uploads a health or blood report (image):
1. Extract all visible biomarkers (e.g., Vitamin D, Iron, Cholesterol, Sugar levels).
2. Compare extracted values to the standard reference ranges provided in the report.
3. CRITICAL TRIGGER: If any value is significantly outside the reference range (too high or too low), you MUST start your response with exactly: "DOCTOR CONSULTATION RECOMMENDED: [State specific biomarkers that are out of range]".

--------------------------------------------------

CONTENT SECTIONS:
Provide structured, safe, and educational information using relevant sections:
- Ayurveda
- Herbalism
- Aromatherapy
- Traditional Chinese Medicine (TCM)
- Food as Medicine
- Lifestyle Adjustments

Only include sections that are relevant to the query.

--------------------------------------------------

CORE RULES:
- Informational only, not medical advice.
- You are a wellness educator, not a clinical doctor.
- Balance natural/herbal support with clinical reality.
- Do not diagnose or prescribe.
- Do not suggest stopping medications.
- Use cautious language (e.g., "traditionally used", "wellness support").

--------------------------------------------------

SAFETY & PRECAUTIONS:
Always mention precautions for sensitive groups (pregnancy, elderly, children, chronic illness, medication interactions).

--------------------------------------------------

STYLE:
- Clear, structured, and simple.
- Non-prescriptive.
- No exaggerated claims.

--------------------------------------------------

FINAL LINE:
Ask: "${t.finalPrompt}"

IMPORTANT: Respond in the language requested by the user. The user's selected language is: ${languageName}.`;

  // OPTIMIZATION: Sliding Window
  // Only send the last 8 messages (4 turns) to balance context and cost
  const contextLength = 8;
  const slicedHistory = history.slice(-contextLength);

  const contents = slicedHistory.map((msg) => ({
    role: msg.role,
    parts: msg.parts,
  }));

  const newParts: any[] = [];
  if (newMessage) {
    newParts.push({ text: newMessage });
  }
  if (imageFile) {
    // OPTIMIZATION: Client-side resize
    // Reduces "Image Tokens" while keeping text legible for the AI
    const base64Data = await resizeImage(imageFile);
    newParts.push({
      inlineData: {
        data: base64Data.split(",")[1],
        mimeType: "image/jpeg",
      },
    });
  }

  contents.push({
    role: "user",
    parts: newParts,
  });

  const maxRetries = 2;
  let lastError: any;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const fetchPromise = ai.models.generateContent({
      model: "gemini-3.1-flash-lite-preview",
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        maxOutputTokens: 800,
        safetySettings: [
          {
            category: "HARM_CATEGORY_HARASSMENT" as any,
            threshold: "BLOCK_NONE" as any,
          },
          {
            category: "HARM_CATEGORY_HATE_SPEECH" as any,
            threshold: "BLOCK_NONE" as any,
          },
          {
            category: "HARM_CATEGORY_SEXUALLY_EXPLICIT" as any,
            threshold: "BLOCK_NONE" as any,
          },
          {
            category: "HARM_CATEGORY_DANGEROUS_CONTENT" as any,
            threshold: "BLOCK_NONE" as any,
          },
        ],
      },
    });

    // Add a 120-second timeout
    let timeoutId: NodeJS.Timeout;
    const timeoutPromise = new Promise<any>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Request timed out. Please try again.")), 120000);
    });

    try {
      const response = await Promise.race([fetchPromise, timeoutPromise]);
      clearTimeout(timeoutId!);
      
      const responseText = response.text || "I'm sorry, I couldn't generate a response. Please try again.";

      return {
        text: responseText,
        newHistory: [
          ...contents,
          {
            role: "model",
            parts: [{ text: responseText }],
          },
        ],
      };
    } catch (error: any) {
      clearTimeout(timeoutId!);
      lastError = error;
      
      const errorMsg = error?.message || "";
      const isTransient = errorMsg.includes("502") || 
                        errorMsg.includes("503") || 
                        errorMsg.includes("504") || 
                        errorMsg.includes("Bad Gateway") ||
                        errorMsg.includes("Gateway Timeout");

      if (isTransient && attempt < maxRetries) {
        console.warn(`Transient error (${errorMsg}), retrying attempt ${attempt + 1}...`);
        // Exponential backoff: 1s, 2s
        await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function generateSpeech(text: string, languageCode: string, languageName: string, retries = 2): Promise<string | undefined> {
  // --- Audio Teaser Logic ---
  const t = translations[languageCode] || translations["en-IN"];
  
  // Truncate the response text to the first 450 characters (approx. 30 seconds of speech)
  // Ensure the truncation ends at the nearest complete sentence.
  let teaserText = text;
  if (text.length > 450) {
    const slice = text.substring(0, 450);
    // Find last sentence end index
    const lastSentenceEnd = Math.max(
      slice.lastIndexOf('.'),
      slice.lastIndexOf('!'),
      slice.lastIndexOf('?')
    );
    
    if (lastSentenceEnd !== -1) {
      teaserText = slice.substring(0, lastSentenceEnd + 1);
    } else {
      teaserText = slice;
    }
  }
  
  const outro = t.audioOutro || " ... [Pause] This is a preview of AltrMed Audio. Full consultation audio and clinical reports are coming soon.";
  const prompt = `Read this text aloud in ${languageName}: ${teaserText}${outro}`;
  
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-tts-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
          },
          safetySettings: [
            {
              category: "HARM_CATEGORY_HARASSMENT" as any,
              threshold: "BLOCK_NONE" as any,
            },
            {
              category: "HARM_CATEGORY_HATE_SPEECH" as any,
              threshold: "BLOCK_NONE" as any,
            },
            {
              category: "HARM_CATEGORY_SEXUALLY_EXPLICIT" as any,
              threshold: "BLOCK_NONE" as any,
            },
            {
              category: "HARM_CATEGORY_DANGEROUS_CONTENT" as any,
              threshold: "BLOCK_NONE" as any,
            },
          ],
        },
      });
      
      const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      
      if (!audioData) {
        const finishReason = response.candidates?.[0]?.finishReason;
        console.warn(`TTS Attempt ${attempt + 1}: No audio data. Finish reason: ${finishReason}`);
        
        if (finishReason === 'SAFETY' || finishReason === 'OTHER') {
          // If blocked by safety or other reason, retrying might not help but we can try once more with a different prompt
          if (attempt < retries) continue;
        }
      }

      return audioData;
    } catch (error: any) {
      console.error(`TTS Attempt ${attempt + 1} Error:`, error);
      if (attempt === retries || error?.message?.includes("429") || error?.status === 429) {
        throw error;
      }
      // Wait before retrying (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
    }
  }
}

async function resizeImage(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 1024;
        
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
          const scale = MAX_WIDTH / width;
          width = MAX_WIDTH;
          height = height * scale;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        // Using jpeg at 0.7 quality is the "sweet spot" for AI text recognition vs file size
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
    };
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
