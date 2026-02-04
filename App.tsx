import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, ColoringPage, AspectRatio, ImageSize, ChatMessage, Language } from './types';
import ApiKeyBarrier from './components/ApiKeyBarrier';
import ColoringPageCard from './components/ColoringPageCard';
import { analyzeAndTransform, chatWithCoEditor, analyzeImageOnly } from './services/geminiService';

const INITIAL_STATE: AppState = {
  pages: [],
  chatHistory: [
    { role: 'model', text: "Welcome! I'm your Travel Book Assistant. Drag and drop photos (including HEIC) or a ZIP here, and I'll help you build your story." }
  ],
  isApiKeySelected: false,
  isGenerating: false,
  error: null,
  language: "English",
  bookTitle: "World Colors",
  bookSubtitle: "My Personalized AI Journey",
  isLeftSidebarOpen: true
};

const ASPECT_RATIOS: AspectRatio[] = ["1:1", "3:4", "4:3", "9:16", "16:9"];
const IMAGE_SIZES: ImageSize[] = ["1K", "2K", "4K"];

const App: React.FC = () => {
  const [state, setState] = useState<AppState>(INITIAL_STATE);
  const [isPrintMode, setIsPrintMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string>("");
  
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [userPrompt, setUserPrompt] = useState("");
  const [selectedRatio, setSelectedRatio] = useState<AspectRatio>("3:4");
  const [selectedSize, setSelectedSize] = useState<ImageSize>("1K");
  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const lineArtInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkKey = async () => {
      // @ts-ignore
      const hasKey = await window.aistudio.hasSelectedApiKey();
      if (hasKey) setState(prev => ({ ...prev, isApiKeySelected: true }));
    };
    checkKey();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.chatHistory, state.isLeftSidebarOpen]);

  const processImagesInParallel = useCallback(async (files: File[], skipAI: boolean = false) => {
    if (files.length === 0) return;

    const timestamp = Date.now();
    const currentLanguage = state.language;
    const currentRatio = selectedRatio;
    const currentSize = selectedSize;
    const currentPrompt = userPrompt;

    const placeholders: ColoringPage[] = files.map((file, i) => ({
      id: `pending-${timestamp}-${i}-${Math.random().toString(36).substr(2, 9)}`,
      prompt: currentPrompt,
      title: file.name.split('.')[0],
      caption: skipAI ? "Extracting place & story..." : (currentLanguage === "English" ? "Generating coloring art..." : "Génération de l'art..."),
      orderIndex: 0,
      status: 'processing',
      settings: { aspectRatio: currentRatio, imageSize: currentSize },
    }));

    setState(prev => {
      const startIdx = prev.pages.length;
      const pagesWithCorrectIndices = placeholders.map((p, i) => ({
        ...p,
        orderIndex: startIdx + i
      }));
      return { ...prev, pages: [...prev.pages, ...pagesWithCorrectIndices] };
    });

    files.forEach(async (file, i) => {
      const targetId = placeholders[i].id;
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        if (skipAI) {
           const result = await analyzeImageOnly(base64, currentLanguage);
           setState(prev => ({
             ...prev,
             pages: prev.pages.map(p => p.id === targetId ? {
               ...p,
               coloringImage: base64,
               originalImage: base64,
               title: result.title,
               caption: result.caption,
               location: result.location,
               status: 'completed'
             } : p)
           }));
        } else {
          const result = await analyzeAndTransform(base64, currentPrompt, currentRatio, currentSize, currentLanguage);
          setState(prev => ({
            ...prev,
            pages: prev.pages.map(p => p.id === targetId ? {
              ...p,
              coloringImage: result.imageUrl,
              originalImage: base64,
              title: result.title,
              caption: result.caption,
              location: result.location,
              status: 'completed'
            } : p)
          }));
        }
      } catch (err: any) {
        console.error("Processing error:", err);
        if (err.message?.includes("Requested entity was not found")) {
          setState(prev => ({ ...prev, isApiKeySelected: false }));
        }
        setState(prev => ({
          ...prev,
          pages: prev.pages.map(p => p.id === targetId ? { 
            ...p, 
            status: 'error', 
            error: err.message || "Failed" 
          } : p)
        }));
      }
    });
  }, [state.language, selectedRatio, selectedSize, userPrompt]);

  const convertHeicIfNeeded = async (file: File): Promise<File> => {
    const name = file.name.toLowerCase();
    const isHeic = name.endsWith(".heic") || name.endsWith(".heif") || file.type === "image/heic" || file.type === "image/heif";
    if (isHeic) {
      setImportMessage(`Converting ${file.name}...`);
      try {
        // @ts-ignore
        const heic2any = window.heic2any;
        if (!heic2any) return file;
        const convertedBlob = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.8 });
        const blob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;
        return new File([blob], file.name.replace(/\.(heic|heif)$/i, ".jpg"), { type: "image/jpeg" });
      } catch (e) {
        return file;
      }
    }
    return file;
  };

  const handleZipFile = async (file: File) => {
    setIsImporting(true);
    setImportMessage("Opening archive...");
    try {
      // @ts-ignore
      const JSZip = window.JSZip;
      const zip = await JSZip.loadAsync(file);
      
      const manifestEntry = zip.file("manifest.json");
      if (manifestEntry) {
        setImportMessage("Project detected, loading metadata...");
        const content = await manifestEntry.async("string");
        const manifest = JSON.parse(content);
        
        const restoredPages: ColoringPage[] = [];
        for (const pageData of manifest.pages) {
          const imgEntry = zip.file(`images/${pageData.id}.png`);
          const originalEntry = zip.file(`images/orig_${pageData.id}.png`);
          if (imgEntry) {
             const base64 = `data:image/png;base64,${await imgEntry.async("base64")}`;
             const origBase64 = originalEntry ? `data:image/png;base64,${await originalEntry.async("base64")}` : base64;
             restoredPages.push({ ...pageData, coloringImage: base64, originalImage: origBase64, status: 'completed' });
          }
        }

        setState(prev => ({
          ...prev,
          bookTitle: manifest.bookTitle || prev.bookTitle,
          bookSubtitle: manifest.bookSubtitle || prev.bookSubtitle,
          language: manifest.language || prev.language,
          pages: [...prev.pages, ...restoredPages].sort((a,b) => a.orderIndex - b.orderIndex)
        }));
      } else {
        const extractedFiles: File[] = [];
        const promises: Promise<void>[] = [];
        zip.forEach((path, entry) => {
          const isMetadata = path.includes('__MACOSX') || path.split('/').some(p => p.startsWith('._'));
          if (!entry.dir && !isMetadata && /\.(jpe?g|png|webp|bmp|gif|heic|heif)$/i.test(path)) {
            promises.push((async () => {
              const blob = await entry.async("blob");
              const processedFile = await convertHeicIfNeeded(new File([blob], path));
              extractedFiles.push(processedFile);
            })());
          }
        });
        await Promise.all(promises);
        if (extractedFiles.length > 0) await processImagesInParallel(extractedFiles);
      }
    } catch (err: any) {
      setState(prev => ({ ...prev, error: `Import failed: ${err.message}` }));
    } finally {
      setIsImporting(false);
      setImportMessage("");
    }
  };

  const exportProjectAsZip = async () => {
    const completedPages = state.pages.filter(p => p.status === 'completed');
    if (completedPages.length === 0) return;
    setIsImporting(true);
    setImportMessage("Bundling project metadata...");
    try {
      // @ts-ignore
      const zip = new window.JSZip();
      const manifest = {
        bookTitle: state.bookTitle,
        bookSubtitle: state.bookSubtitle,
        language: state.language,
        pages: completedPages.map(p => ({
          id: p.id,
          title: p.title,
          caption: p.caption,
          location: p.location,
          orderIndex: p.orderIndex,
          prompt: p.prompt,
          settings: p.settings
        }))
      };
      zip.file("manifest.json", JSON.stringify(manifest, null, 2));
      const imgFolder = zip.folder("images");
      completedPages.forEach(p => {
        if (p.coloringImage) imgFolder.file(`${p.id}.png`, p.coloringImage.split(',')[1], { base64: true });
        if (p.originalImage) imgFolder.file(`orig_${p.id}.png`, p.originalImage.split(',')[1], { base64: true });
      });
      const content = await zip.generateAsync({ type: "blob" });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = `${state.bookTitle.replace(/\s+/g, '_')}_Archive.zip`;
      link.click();
    } catch (e) {
      console.error("Export failed", e);
    } finally {
      setIsImporting(false);
      setImportMessage("");
    }
  };

  const handleFiles = async (files: FileList | File[], skipAI: boolean = false) => {
    setIsImporting(true);
    const fileArray = Array.from(files);
    const zips = fileArray.filter(f => f.name.toLowerCase().endsWith('.zip'));
    const nonZips = fileArray.filter(f => !f.name.toLowerCase().endsWith('.zip'));
    
    const processedImages: File[] = [];
    for (const file of nonZips) {
      if (file.name.startsWith('._') || file.name.startsWith('.')) continue;
      const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp|bmp|gif|heic|heif)$/i.test(file.name);
      if (isImg) processedImages.push(await convertHeicIfNeeded(file));
    }

    if (processedImages.length > 0) await processImagesInParallel(processedImages, skipAI);
    for (const zip of zips) await handleZipFile(zip);
    
    setIsImporting(false);
    setImportMessage("");
  };

  const movePage = (id: string, direction: 'up' | 'down') => {
    setState(prev => {
      const sorted = [...prev.pages].sort((a,b) => a.orderIndex - b.orderIndex);
      const index = sorted.findIndex(p => p.id === id);
      if (index === -1) return prev;
      
      const newIndex = direction === 'up' ? index - 1 : index + 1;
      if (newIndex < 0 || newIndex >= sorted.length) return prev;

      const items = [...sorted];
      [items[index], items[newIndex]] = [items[newIndex], items[index]];
      
      return {
        ...prev,
        pages: items.map((p, i) => ({ ...p, orderIndex: i }))
      };
    });
  };

  const downloadAsPdf = async () => {
    const completedPages = state.pages
      .filter(p => p.status === 'completed' && p.coloringImage)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    
    if (completedPages.length === 0) return;
    setIsImporting(true);
    setImportMessage("Building premium coloring book...");
    
    try {
      // @ts-ignore
      const { jsPDF } = window.jspdf;
      // Using PT units for better typography control
      const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
      
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      
      // Load Schoolbell font with robust cross-origin fetching
      let fontLoaded = false;
      try {
        const fontUrl = 'https://fonts.gstatic.com/s/schoolbell/v17/7Au_p_O8u_p95r0mX90C8X0.ttf';
        const response = await fetch(fontUrl);
        if (!response.ok) throw new Error("Font fetch failed");
        const blob = await response.blob();
        
        const fontBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = reader.result as string;
            resolve(result.split(',')[1]);
          };
          reader.readAsDataURL(blob);
        });

        doc.addFileToVFS('Schoolbell.ttf', fontBase64);
        doc.addFont('Schoolbell.ttf', 'Schoolbell', 'normal');
        fontLoaded = true;
      } catch (fontErr) {
        console.warn("Could not load premium font, using fallbacks", fontErr);
      }

      const applyStyle = (size: number, color: [number, number, number] = [40, 44, 52], isCaption = false) => {
        try {
          if (fontLoaded) {
            doc.setFont('Schoolbell', 'normal');
          } else {
            doc.setFont('helvetica', isCaption ? 'italic' : 'normal');
          }
        } catch (e) {
          doc.setFont('helvetica', 'normal');
        }
        doc.setFontSize(size);
        doc.setTextColor(...color);
      };

      // Theme Colors
      const creamBG = [252, 251, 248];
      const slateText = [40, 44, 52];
      const indigoAccent = [79, 70, 229];
      const softGray = [148, 154, 168];

      // --- COVER PAGE ---
      doc.setFillColor(creamBG[0], creamBG[1], creamBG[2]);
      doc.rect(0, 0, pageWidth, pageHeight, "F");
      
      // Elegant Double Border
      doc.setDrawColor(210, 210, 200);
      doc.setLineWidth(3);
      doc.rect(30, 30, pageWidth - 60, pageHeight - 60); 
      doc.setLineWidth(0.8);
      doc.rect(38, 38, pageWidth - 76, pageHeight - 76);
      
      // Cover Title
      applyStyle(80, slateText as [number, number, number]);
      doc.text(state.bookTitle || "World Colors", pageWidth / 2, pageHeight * 0.4, { align: "center" });
      
      // Cover Subtitle
      applyStyle(28, softGray as [number, number, number]);
      doc.text(state.bookSubtitle || "My Personalized AI Journey", pageWidth / 2, pageHeight * 0.46, { align: "center" });
      
      // Footer
      applyStyle(11, softGray as [number, number, number]);
      doc.text(`Handcrafted with AI on ${new Date().toLocaleDateString()}`, pageWidth / 2, pageHeight - 80, { align: "center" });

      // --- PAGES ---
      for (const [index, page] of completedPages.entries()) {
        doc.addPage();
        
        // Background
        doc.setFillColor(creamBG[0], creamBG[1], creamBG[2]);
        doc.rect(0, 0, pageWidth, pageHeight, "F");

        // Subtle Page Frame
        doc.setDrawColor(240, 240, 240);
        doc.setLineWidth(0.5);
        doc.rect(15, 15, pageWidth - 30, pageHeight - 30);

        const imgProps = doc.getImageProperties(page.coloringImage);
        const marginX = 40;
        const topPadding = 50;
        const availableWidth = pageWidth - (marginX * 2);
        const availableHeight = pageHeight * 0.65;
        
        const scale = Math.min(availableWidth / imgProps.width, availableHeight / imgProps.height);
        const drawWidth = imgProps.width * scale;
        const drawHeight = imgProps.height * scale;
        const xPos = (pageWidth - drawWidth) / 2;
        
        doc.addImage(page.coloringImage, 'PNG', xPos, topPadding, drawWidth, drawHeight);
        
        // Layout anchors relative to drawing end
        const contentStartY = topPadding + drawHeight + 50;

        // Title
        applyStyle(48, slateText as [number, number, number]);
        doc.text(page.title || "Untitled", pageWidth / 2, contentStartY, { align: "center" });
        
        // Location (Indigo Accent)
        if (page.location) {
          applyStyle(13, indigoAccent as [number, number, number]);
          doc.text(`Location: ${page.location.toUpperCase()}`, pageWidth / 2, contentStartY + 25, { align: "center" });
        }
        
        // Caption
        applyStyle(22, softGray as [number, number, number], true);
        const wrapWidth = availableWidth - 20;
        const captionLines = doc.splitTextToSize(`"${page.caption || ""}"`, wrapWidth);
        doc.text(captionLines, pageWidth / 2, contentStartY + 55, { align: "center", lineHeightFactor: 1.2 });
        
        // Page Number
        applyStyle(10, softGray as [number, number, number]);
        doc.text(`- Page ${index + 1} -`, pageWidth / 2, pageHeight - 40, { align: "center" });
      }

      doc.save(`${(state.bookTitle || "MyBook").replace(/\s+/g, '_')}_DigitalBook.pdf`);
    } catch (e: any) {
      console.error("PDF generation failed", e);
      setState(prev => ({ ...prev, error: `Export Error: ${e.message}` }));
    } finally {
      setIsImporting(false);
      setImportMessage("");
    }
  };

  const sendMessage = async () => {
    if (!chatInput.trim() || isChatLoading) return;
    const currentInput = chatInput;
    setChatInput("");
    setIsChatLoading(true);
    const userMsg: ChatMessage = { role: 'user', text: currentInput };
    setState(prev => ({ ...prev, chatHistory: [...prev.chatHistory, userMsg] }));
    try {
      const response = await chatWithCoEditor(currentInput, state.chatHistory, state.pages, state.language);
      let outputText = response.text || "";
      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        setState(prev => {
          let newPages = [...prev.pages];
          for (const call of functionCalls) {
            if (call.name === 'update_page') {
              const { id, title, caption, location } = call.args;
              newPages = newPages.map(p => p.id === id ? { ...p, ...(title && { title }), ...(caption && { caption }), ...(location && { location }) } : p);
            } else if (call.name === 'update_all_pages') {
              const { updates } = call.args;
              (updates as any[]).forEach(upd => {
                newPages = newPages.map(p => p.id === upd.id ? { ...p, ...(upd.title && { title: upd.title }), ...(upd.caption && { caption: upd.caption }), ...(upd.location && { location: upd.location }) } : p);
              });
            }
          }
          return { ...prev, pages: newPages };
        });
      }
      setState(prev => ({ ...prev, chatHistory: [...prev.chatHistory, { role: 'model', text: outputText || "Refined the pages as requested!" }] }));
    } catch (e: any) {
      if (e.message?.includes("Requested entity was not found")) {
        setState(prev => ({ ...prev, isApiKeySelected: false }));
      }
      setState(prev => ({ ...prev, chatHistory: [...prev.chatHistory, { role: 'model', text: "Sorry, I had a small glitch. Can we try that again?" }] }));
    } finally {
      setIsChatLoading(false);
    }
  };

  const deletePage = (id: string) => setState(prev => ({ ...prev, pages: prev.pages.filter(p => p.id !== id).map((p, i) => ({ ...p, orderIndex: i })) }));
  const updateManual = (id: string, updates: Partial<ColoringPage>) => setState(prev => ({ ...prev, pages: prev.pages.map(p => p.id === id ? { ...p, ...updates } : p) }));
  const toggleLeftSidebar = () => setState(prev => ({ ...prev, isLeftSidebarOpen: !prev.isLeftSidebarOpen }));

  if (!state.isApiKeySelected) return <ApiKeyBarrier onKeySelected={() => setState(prev => ({ ...prev, isApiKeySelected: true }))} />;

  if (isPrintMode) {
    return (
      <div className="bg-white min-h-screen">
        <div className="no-print p-6 bg-stone-900 text-white flex justify-between items-center sticky top-0 z-50 shadow-xl">
          <button onClick={() => setIsPrintMode(false)} className="hover:text-stone-300 flex items-center gap-2 font-bold transition-all">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            Editor View
          </button>
          <div className="flex gap-4">
            <button onClick={downloadAsPdf} className="bg-stone-700 hover:bg-stone-600 px-6 py-2 rounded-full font-bold text-sm uppercase tracking-widest transition-all">Export PDF</button>
            <button onClick={() => window.print()} className="bg-indigo-600 hover:bg-indigo-500 px-8 py-2 rounded-full font-black text-sm uppercase tracking-widest shadow-lg transition-all">Print</button>
          </div>
        </div>
        <div className="max-w-4xl mx-auto p-12 space-y-24">
          <div className="page-break h-screen flex flex-col justify-center items-center text-center border-8 border-double border-stone-100 p-12 rounded-[4rem] bg-stone-50/20 shadow-inner">
            <input 
              type="text" 
              value={state.bookTitle} 
              onChange={e => setState(prev => ({ ...prev, bookTitle: e.target.value }))}
              className="text-8xl font-sketch text-stone-800 mb-6 bg-transparent text-center focus:outline-none focus:ring-4 focus:ring-indigo-50 rounded-2xl px-6 py-4 w-full"
              placeholder="Your Trip Name"
            />
            <input 
              type="text" 
              value={state.bookSubtitle} 
              onChange={e => setState(prev => ({ ...prev, bookSubtitle: e.target.value }))}
              className="text-3xl font-light italic text-stone-400 bg-transparent text-center focus:outline-none focus:ring-4 focus:ring-indigo-50 rounded-2xl px-6 py-4 w-full"
              placeholder="A brief subtitle..."
            />
          </div>
          {state.pages.sort((a,b) => a.orderIndex - b.orderIndex).filter(p => p.status === 'completed').map((page, idx) => (
            <div key={page.id} className="page-break flex flex-col items-center justify-center min-h-screen p-8 text-center border-t border-stone-50 first:border-0">
              <img src={page.coloringImage} className="max-w-full max-h-[80vh] object-contain mb-12 shadow-sm" alt={page.title} />
              <h2 className="text-4xl font-sketch text-stone-800">{page.title}</h2>
              {page.location && <p className="text-sm font-black tracking-widest text-indigo-400 mt-2 uppercase">📍 {page.location}</p>}
              <p className="text-2xl font-sketch text-stone-500 italic mt-6 px-16 leading-relaxed">"{page.caption}"</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-stone-50 relative" onDragOver={e => {e.preventDefault(); setIsDragging(true);}} onDragLeave={() => setIsDragging(false)} onDrop={e => {e.preventDefault(); setIsDragging(false); if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);}}>
      {isDragging && <div className="absolute inset-0 z-[100] bg-indigo-600/10 backdrop-blur-md flex items-center justify-center border-8 border-dashed border-indigo-600 pointer-events-none text-4xl font-black text-indigo-900 font-sketch">Release to Import Photos</div>}
      {(isImporting || state.isGenerating) && (
        <div className="fixed bottom-8 right-8 z-[60] bg-white border border-stone-200 rounded-2xl shadow-2xl p-4 flex items-center gap-4 animate-slide-in">
           <div className="w-8 h-8 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin"></div>
           <div className="flex flex-col"><span className="text-sm font-bold text-stone-600">AI Magicians at work...</span><span className="text-[10px] text-stone-400 font-medium uppercase tracking-widest">{importMessage}</span></div>
        </div>
      )}

      {/* Left Assistant Sidebar */}
      <aside className={`${state.isLeftSidebarOpen ? 'w-[380px]' : 'w-20'} border-r border-stone-200 bg-white flex flex-col shadow-2xl z-20 transition-all duration-500 ease-in-out relative`}>
        <button 
          onClick={toggleLeftSidebar} 
          className="absolute -right-5 top-1/2 -translate-y-1/2 w-10 h-10 bg-white border border-stone-200 rounded-full flex items-center justify-center shadow-xl text-stone-400 hover:text-indigo-600 z-30 transition-transform active:scale-90"
        >
          {state.isLeftSidebarOpen ? <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15 19l-7-7 7-7" strokeWidth="2.5" /></svg> : <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" strokeWidth="2.5" /></svg>}
        </button>
        
        {state.isLeftSidebarOpen ? (
          <div className="flex flex-col h-full opacity-100 transition-opacity duration-300 delay-150">
            <div className="p-6 border-b border-stone-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-sketch text-lg">C</div>
                <h1 className="text-lg font-black font-sketch tracking-tight">Co-Editor</h1>
              </div>
              <div className="flex bg-stone-100 rounded-xl p-1 shadow-inner">
                <button onClick={() => setState(prev => ({ ...prev, language: "English" }))} className={`text-[9px] font-black px-3 py-1.5 rounded-lg transition-all ${state.language === "English" ? "bg-white text-indigo-600 shadow-sm" : "text-stone-400"}`}>EN</button>
                <button onClick={() => setState(prev => ({ ...prev, language: "French" }))} className={`text-[9px] font-black px-3 py-1.5 rounded-lg transition-all ${state.language === "French" ? "bg-white text-indigo-600 shadow-sm" : "text-stone-400"}`}>FR</button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-stone-50/20">
              {state.chatHistory.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] p-4 rounded-2xl text-sm leading-relaxed shadow-sm ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-none' : 'bg-white border border-stone-100 rounded-tl-none'}`}>{msg.text}</div></div>
              ))}
              {isChatLoading && <div className="flex justify-start"><div className="bg-white p-4 rounded-2xl animate-pulse text-xs text-stone-400 font-bold uppercase tracking-widest">Editor is writing...</div></div>}
              <div ref={chatEndRef} />
            </div>
            <div className="p-4 border-t border-stone-100 bg-white">
              <div className="relative">
                <input 
                  type="text" 
                  value={chatInput} 
                  onChange={e => setChatInput(e.target.value)} 
                  onKeyDown={e => e.key === 'Enter' && sendMessage()} 
                  placeholder="Ask to change captions..." 
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl py-4 px-6 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition-all pr-12" 
                />
                <button onClick={sendMessage} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center py-10 h-full opacity-100 gap-8">
            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 font-sketch text-xl">C</div>
            <div className="rotate-90 origin-center whitespace-nowrap text-stone-300 font-black uppercase tracking-[0.4em] text-[10px] mt-12">Assistant Mode</div>
          </div>
        )}
      </aside>

      <main className="flex-1 flex flex-col overflow-hidden">
        <nav className="h-20 border-b border-stone-200 bg-white/80 backdrop-blur-lg px-10 flex items-center justify-between z-10 shadow-sm">
          <div className="flex gap-6 items-center">
             <div className="flex items-center gap-2">
                <button onClick={() => bulkInputRef.current?.click()} className="text-xs font-black uppercase text-stone-600 hover:text-indigo-600 px-4 py-2.5 rounded-xl hover:bg-stone-50 transition-all flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 4v16m8-8H4" strokeWidth="2.5"/></svg>
                  Photos
                </button>
                <input type="file" ref={bulkInputRef} onChange={e => e.target.files && handleFiles(e.target.files, false)} className="hidden" multiple accept="image/*,.heic,.heif" />
             </div>
             
             <button onClick={() => lineArtInputRef.current?.click()} className="text-xs font-black uppercase text-emerald-600 hover:text-emerald-700 px-4 py-2.5 rounded-xl hover:bg-emerald-50 transition-all flex items-center gap-2">
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" strokeWidth="2.5"/></svg>
               Line Art
             </button>
             <input type="file" ref={lineArtInputRef} onChange={e => e.target.files && handleFiles(e.target.files, true)} className="hidden" multiple accept="image/*" />

             <button onClick={() => projectInputRef.current?.click()} className="text-xs font-black uppercase text-indigo-400 hover:text-indigo-600 transition-colors">Import Archive</button>
             <input type="file" ref={projectInputRef} onChange={e => e.target.files && handleZipFile(e.target.files[0])} className="hidden" accept=".zip" />
          </div>

          <div className="flex items-center gap-6">
             <div className="flex flex-col items-end">
               <input 
                 type="text" value={state.bookTitle} onChange={e => setState(prev => ({ ...prev, bookTitle: e.target.value }))}
                 className="text-right text-sm font-black text-stone-800 bg-transparent outline-none w-56 border-b-2 border-transparent focus:border-indigo-100 transition-all" placeholder="Untitled Book"
               />
               <input 
                 type="text" value={state.bookSubtitle} onChange={e => setState(prev => ({ ...prev, bookSubtitle: e.target.value }))}
                 className="text-right text-[10px] font-bold text-stone-300 outline-none w-56 tracking-wider" placeholder="Add a subtitle..."
               />
             </div>
             {state.pages.some(p => p.status === 'completed') && (
               <div className="flex items-center gap-3 pl-6 border-l border-stone-100">
                 <button onClick={exportProjectAsZip} className="text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 px-4 py-2 rounded-xl border border-emerald-100 hover:bg-emerald-100 transition-all">Save Project</button>
                 <button onClick={() => setIsPrintMode(true)} className="bg-indigo-600 text-white px-8 py-2.5 rounded-full font-black text-[11px] uppercase shadow-xl shadow-indigo-100 hover:scale-105 active:scale-95 transition-all">Preview Book</button>
               </div>
             )}
          </div>
        </nav>

        {state.error && (
          <div className="bg-rose-50 border-b border-rose-100 p-4 px-10 text-xs font-bold text-rose-600 flex justify-between items-center animate-shake">
            <span className="flex items-center gap-2"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg> {state.error}</span>
            <button onClick={() => setState(prev => ({ ...prev, error: null }))} className="p-1 hover:bg-rose-100 rounded-lg">Dismiss</button>
          </div>
        )}

        <div className="flex-1 flex overflow-hidden">
          <section className="flex-1 overflow-y-auto p-12 custom-scrollbar bg-stone-50/50">
            <div className="max-w-6xl mx-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 pb-24">
                {state.pages.length === 0 ? (
                  <div className="col-span-full h-[65vh] flex flex-col items-center justify-center text-stone-200 text-center space-y-8 animate-fade-in">
                    <div className="w-40 h-40 border-8 border-dashed border-stone-200 rounded-[4rem] flex items-center justify-center opacity-40">
                      <svg className="w-20 h-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeWidth="1.5"/></svg>
                    </div>
                    <div>
                      <h3 className="text-4xl font-sketch text-stone-300">Create Your Coloring Story</h3>
                      <p className="text-sm font-bold uppercase tracking-[0.3em] text-stone-300 mt-4">Drop your memories to begin</p>
                    </div>
                  </div>
                ) : (
                  state.pages.sort((a,b) => a.orderIndex - b.orderIndex).map((page, idx, arr) => (
                    <ColoringPageCard 
                      key={page.id} 
                      page={page} 
                      onDelete={deletePage} 
                      onUpdateManual={updateManual} 
                      onDownload={p => {const a = document.createElement('a'); a.href = page.coloringImage!; a.download = `${page.title}.png`; a.click();}} 
                      onEdit={p => {setEditTargetId(p.id); setUserPrompt(p.prompt); setUploadPreview(p.originalImage!);}}
                      onMove={movePage}
                      isFirst={idx === 0}
                      isLast={idx === arr.length - 1}
                    />
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Right Edit Sidebar */}
          {editTargetId && (
            <aside className="w-[450px] border-l border-stone-200 bg-white p-10 flex flex-col shadow-2xl animate-slide-in relative overflow-hidden">
               <button 
                 onClick={() => setEditTargetId(null)} 
                 className="absolute right-8 top-10 text-stone-300 hover:text-stone-800 transition-colors transform hover:rotate-90"
               >
                 <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" strokeWidth="2.5"/></svg>
               </button>
               
               <h2 className="text-2xl font-black font-sketch mb-10 text-stone-800">Refine Your Art</h2>
               
               <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-10">
                 <div className="space-y-4">
                   <label className="text-[10px] font-black uppercase text-stone-400 tracking-[0.3em]">Style DNA</label>
                   <textarea 
                     value={userPrompt} 
                     onChange={e => setUserPrompt(e.target.value)} 
                     className="w-full h-40 p-5 bg-stone-50 border border-stone-100 rounded-[2rem] text-sm outline-none focus:ring-4 focus:ring-indigo-50 transition-all resize-none shadow-inner" 
                     placeholder="e.g. Minimalist, clean thick strokes, no hatching..." 
                   />
                 </div>
                 
                 <div className="grid grid-cols-2 gap-6">
                   <div className="space-y-3">
                     <label className="text-[10px] font-black uppercase text-stone-400 tracking-wider">Canvas Shape</label>
                     <select 
                       value={selectedRatio} 
                       onChange={e => setSelectedRatio(e.target.value as AspectRatio)} 
                       className="w-full p-4 bg-stone-50 border border-stone-100 rounded-2xl text-xs font-bold outline-none focus:bg-white shadow-sm"
                     >
                       {ASPECT_RATIOS.map(r => <option key={r} value={r}>{r} Ratio</option>)}
                     </select>
                   </div>
                   <div className="space-y-3">
                     <label className="text-[10px] font-black uppercase text-stone-400 tracking-wider">Master Quality</label>
                     <select 
                       value={selectedSize} 
                       onChange={e => setSelectedSize(e.target.value as ImageSize)} 
                       className="w-full p-4 bg-stone-50 border border-stone-100 rounded-2xl text-xs font-bold outline-none focus:bg-white shadow-sm"
                     >
                       {IMAGE_SIZES.map(s => <option key={s} value={s}>{s} Definition</option>)}
                     </select>
                   </div>
                 </div>

                 {uploadPreview && (
                   <div className="space-y-4 pt-4 border-t border-stone-50">
                     <label className="text-[10px] font-black uppercase text-stone-400 tracking-widest">Original Reference</label>
                     <div className="rounded-[2rem] overflow-hidden border border-stone-100 shadow-xl opacity-60 grayscale aspect-video">
                       <img src={uploadPreview} className="w-full h-full object-cover" alt="Source" />
                     </div>
                   </div>
                 )}
               </div>

               <button 
                 onClick={async () => {
                   const target = state.pages.find(p => p.id === editTargetId);
                   if (!target) return;
                   setState(prev => ({ ...prev, isGenerating: true }));
                   try {
                     const res = await analyzeAndTransform(target.originalImage!, userPrompt, selectedRatio, selectedSize, state.language);
                     setState(prev => ({ 
                       ...prev, 
                       pages: prev.pages.map(p => p.id === editTargetId ? { ...p, coloringImage: res.imageUrl, prompt: userPrompt, status: 'completed' } : p) 
                     }));
                     setEditTargetId(null);
                   } catch (e: any) {
                     if (e.message?.includes("Requested entity was not found")) {
                       setState(prev => ({ ...prev, isApiKeySelected: false }));
                     }
                     setState(prev => ({ ...prev, error: e.message }));
                   } finally {
                     setState(prev => ({ ...prev, isGenerating: false }));
                   }
                 }} 
                 className="w-full bg-indigo-600 text-white py-5 rounded-[2rem] font-black uppercase tracking-[0.2em] shadow-2xl shadow-indigo-100 hover:bg-indigo-700 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-4 mt-12 text-xs"
               >
                 {state.isGenerating ? (
                   <>
                     <div className="w-5 h-5 border-2 border-white/30 border-t-white animate-spin rounded-full" />
                     Evolving Art...
                   </>
                 ) : (
                   'Apply & Regenerate'
                 )}
               </button>
            </aside>
          )}
        </div>
      </main>

      <style>{`
        @keyframes slide-in {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .animate-slide-in {
          animation: slide-in 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fade-in 0.6s ease-out forwards;
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-6px); }
          80% { transform: translateX(6px); }
        }
        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }
      `}</style>
    </div>
  );
};

export default App;