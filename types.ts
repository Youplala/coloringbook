
export type AspectRatio = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
export type ImageSize = "1K" | "2K" | "4K";
export type PageStatus = "idle" | "processing" | "completed" | "error";
export type Language = "English" | "French";

export interface ColoringPage {
  id: string;
  originalImage?: string; // base64
  coloringImage?: string; // base64
  prompt: string;
  title: string;
  caption: string;
  location?: string;
  orderIndex: number;
  status: PageStatus;
  error?: string;
  settings: {
    aspectRatio: AspectRatio;
    imageSize: ImageSize;
  };
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AppState {
  pages: ColoringPage[];
  chatHistory: ChatMessage[];
  isApiKeySelected: boolean;
  isGenerating: boolean;
  error: string | null;
  language: Language;
  bookTitle: string;
  bookSubtitle: string;
  isLeftSidebarOpen: boolean;
}
