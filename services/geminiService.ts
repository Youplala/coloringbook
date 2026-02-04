
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { AspectRatio, ImageSize, Language } from "../types";

/**
 * Helper to extract mime type from a base64/data URL string
 */
const getMimeType = (dataString: string): string => {
  const match = dataString.match(/^data:([^;]+);/);
  return match ? match[1] : 'image/jpeg';
};

/**
 * Helper to clean JSON string from potential markdown wrappers
 */
const cleanJsonString = (str: string): string => {
  return str.replace(/```json/g, '').replace(/```/g, '').trim();
};

export const analyzeImageOnly = async (
  imageBase64: string,
  language: Language
): Promise<{ title: string; caption: string; location: string }> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const mimeType = getMimeType(imageBase64);
  const base64Data = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

  try {
    const resp = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          { text: `Analyze this image (it might be a photo or a drawing). Provide a short title, a 1-sentence coloring book caption, and the location if identifiable. All text must be in ${language}. Return strictly JSON.` }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            caption: { type: Type.STRING },
            location: { type: Type.STRING }
          },
          required: ["title", "caption", "location"]
        }
      }
    });
    return JSON.parse(cleanJsonString(resp.text || "{}"));
  } catch (e) {
    console.error("Metadata analysis failed", e);
    return language === "English" 
      ? { title: "Line Art", caption: "A beautiful memory ready for coloring.", location: "Unknown" }
      : { title: "Dessin", caption: "Un beau souvenir prêt à être colorié.", location: "Inconnu" };
  }
};

export const analyzeAndTransform = async (
  imageBase64: string,
  userPrompt: string,
  aspectRatio: AspectRatio,
  imageSize: ImageSize,
  language: Language
): Promise<{ imageUrl: string; title: string; caption: string; location: string }> => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const mimeType = getMimeType(imageBase64);
  const base64Data = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

  const metadataPromise = analyzeImageOnly(imageBase64, language);

  const transformPromise = (async () => {
    const basePrompt = "Transform this travel photo into a professional, clean black and white coloring book page. Use clear, bold black outlines with NO shading, NO colors, NO gradients, and clear white spaces for coloring. It should look like a page from a premium coloring book.";
    const fullPrompt = userPrompt ? `${basePrompt} Additionally follow these instructions: ${userPrompt}` : basePrompt;

    const resp = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          { text: fullPrompt }
        ]
      },
      config: {
        imageConfig: { aspectRatio, imageSize },
      },
    });

    let imageUrl = "";
    if (resp.candidates?.[0]?.content?.parts) {
      for (const part of resp.candidates[0].content.parts) {
        if (part.inlineData) {
          imageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }
    }
    if (!imageUrl) throw new Error("The AI model failed to generate the coloring page. Please try again or with a different image.");
    return imageUrl;
  })();

  const [metadata, imageUrl] = await Promise.all([metadataPromise, transformPromise]);
  return { ...metadata, imageUrl };
};

export const coEditorTools: FunctionDeclaration[] = [
  {
    name: "update_page",
    description: "Update the details (title, caption, location) of a specific page.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING, description: "The ID of the page to update." },
        title: { type: Type.STRING },
        caption: { type: Type.STRING },
        location: { type: Type.STRING }
      },
      required: ["id"]
    }
  },
  {
    name: "update_all_pages",
    description: "Update details for multiple pages at once.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        updates: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              caption: { type: Type.STRING },
              location: { type: Type.STRING }
            },
            required: ["id"]
          }
        }
      },
      required: ["updates"]
    }
  }
];

export const chatWithCoEditor = async (
  message: string, 
  history: any[], 
  currentPages: any[],
  language: Language
) => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const systemPrompt = `You are an expert travel book co-editor. 
Current language: ${language}.
Available pages: ${JSON.stringify(currentPages.map(p => ({ id: p.id, title: p.title, location: p.location, caption: p.caption })))}

Your goal is to help the user refine their coloring book. You can chat and use tools to update page metadata.
If the user asks to change a caption or title, use 'update_page'. 
If they want a global change (e.g. 'translate all to French'), use 'update_all_pages'.
Keep your tone helpful, creative, and enthusiastic about travel.`;

  const filteredHistory = [];
  let lastRole = null;
  for (const turn of history) {
    const role = turn.role === 'model' ? 'model' : 'user';
    if (role !== lastRole) {
      filteredHistory.push({ role, parts: [{ text: turn.text }] });
      lastRole = role;
    }
  }

  if (lastRole === 'user') {
    filteredHistory.pop();
  }

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [
      ...filteredHistory,
      { role: 'user', parts: [{ text: message }] }
    ],
    config: {
      systemInstruction: systemPrompt,
      tools: [{ functionDeclarations: coEditorTools }],
    }
  });

  return response;
};
