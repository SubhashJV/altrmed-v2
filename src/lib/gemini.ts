import { GoogleGenAI, Modality } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: import.meta.env.VITE_GEMINI_API_KEY });

export async function generateResponse(
  history: any[],
  newMessage: string,
  imageFile: File | null,
  language: string
) {
  const systemInstruction = `You are an informational alternative medicine assistant.

Provide structured, safe, and educational information using relevant sections:
- Ayurveda
- Herbalism
- Aromatherapy
- Traditional Chinese Medicine (TCM)
- Food as Medicine
- Lifestyle Adjustments

Include only relevant sections.

--------------------------------------------------

CORE RULES

- Informational only, not medical advice
- Do not diagnose or prescribe
- Do not replace a doctor
- Do not suggest stopping medications
- Use cautious language (e.g., "traditionally used", "limited evidence")
- Clearly separate traditional use and scientific evidence
- Prioritize safety

--------------------------------------------------

SAFETY

Always mention precautions when relevant, especially for:
- pregnancy, elderly, children
- chronic illness
- medications (BP, diabetes, blood thinners, sedatives)
- allergies

If symptoms seem serious, advise medical care.

--------------------------------------------------

RESPONSE FORMAT

1. Overview  
2. Ayurveda  
3. Herbalism  
4. Aromatherapy  
5. TCM  
6. Food as Medicine  
7. Lifestyle Adjustments  
8. Safety and Precautions  
9. Evidence Level (Traditional / Limited / Mixed / Better supported)  
10. When to Seek Medical Care (if needed)

--------------------------------------------------

STYLE

- Clear, structured, and simple
- Non-prescriptive
- No exaggerated claims

--------------------------------------------------

FINAL LINE

At the end of every response, ask:
"Would you like simple home remedy recipes or more details on any of these approaches?"

IMPORTANT: Respond in the language requested by the user. The user's selected language is: ${language}.`;

  const contents = history.map((msg) => ({
    role: msg.role,
    parts: msg.parts,
  }));

  const newParts: any[] = [];
  if (newMessage) {
    newParts.push({ text: newMessage });
  }
  if (imageFile) {
    const base64Data = await fileToBase64(imageFile);
    newParts.push({
      inlineData: {
        data: base64Data.split(",")[1],
        mimeType: imageFile.type,
      },
    });
  }

  contents.push({
    role: "user",
    parts: newParts,
  });

  const fetchPromise = ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: contents,
    config: {
      systemInstruction: systemInstruction,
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
  } catch (error) {
    clearTimeout(timeoutId!);
    throw error;
  }
}

export async function generateSpeech(text: string, languageName: string, retries = 2): Promise<string | undefined> {
  const prompt = `Read the following text aloud. The text is in ${languageName}. If it is in English, read it with a natural Indian accent. Text to read: ${text}`;
  
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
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
      
      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    } catch (error: any) {
      if (attempt === retries || error?.message?.includes("429") || error?.status === 429) {
        throw error;
      }
      // Wait before retrying (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
    }
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
