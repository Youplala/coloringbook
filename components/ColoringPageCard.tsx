import React from 'react';
import { ColoringPage } from '../types';

interface ColoringPageCardProps {
  page: ColoringPage;
  onDelete: (id: string) => void;
  onEdit: (page: ColoringPage) => void;
  onUpdateManual: (id: string, updates: Partial<ColoringPage>) => void;
  onDownload: (page: ColoringPage) => void;
  onMove: (id: string, direction: 'up' | 'down') => void;
  isFirst: boolean;
  isLast: boolean;
}

const ColoringPageCard: React.FC<ColoringPageCardProps> = ({ 
  page, onDelete, onEdit, onUpdateManual, onDownload, onMove, isFirst, isLast 
}) => {
  const isLoading = page.status === 'processing';
  const isError = page.status === 'error';

  return (
    <div className={`group relative bg-white border-2 rounded-[2.5rem] overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-300 flex flex-col h-full ${isLoading ? 'border-indigo-100 animate-pulse' : 'border-stone-100'}`}>
      <div className="aspect-[4/5] bg-stone-50 flex items-center justify-center overflow-hidden flex-shrink-0 relative">
        {isLoading ? (
          <div className="flex flex-col items-center gap-5 text-indigo-400 z-10">
             <div className="w-16 h-16 border-4 border-indigo-100 border-t-indigo-600 animate-spin rounded-full"></div>
             <span className="text-[10px] font-black uppercase tracking-[0.4em] text-indigo-300">Sketching AI Art</span>
             {page.originalImage && (
               <img src={page.originalImage} className="absolute inset-0 w-full h-full object-cover opacity-10 grayscale blur-sm" alt="original" />
             )}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-4 text-rose-400 p-8 text-center z-10">
            <div className="p-4 bg-rose-50 rounded-full">
              <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <span className="text-xs font-black uppercase tracking-widest">{page.error || 'Art Blocked'}</span>
            <button onClick={() => onDelete(page.id)} className="text-[9px] font-black bg-rose-100 text-rose-600 px-4 py-2 rounded-xl uppercase tracking-widest hover:bg-rose-200 transition-colors">Discard</button>
          </div>
        ) : (
          <img 
            src={page.coloringImage} 
            alt={page.title} 
            className="w-full h-full object-contain p-8 transition-transform duration-500 group-hover:scale-110"
          />
        )}

        {/* Dynamic Reorder Bar */}
        {!isLoading && !isError && (
          <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-3 opacity-0 group-hover:opacity-100 transition-all duration-300 transform -translate-x-2 group-hover:translate-x-0">
            {!isFirst && (
              <button 
                onClick={() => onMove(page.id, 'up')}
                className="bg-white/95 backdrop-blur-md p-3 rounded-2xl shadow-xl text-stone-400 hover:text-indigo-600 hover:scale-110 transition-all border border-stone-50"
                title="Move to Previous"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 15l7-7 7 7" /></svg>
              </button>
            )}
            {!isLast && (
              <button 
                onClick={() => onMove(page.id, 'down')}
                className="bg-white/95 backdrop-blur-md p-3 rounded-2xl shadow-xl text-stone-400 hover:text-indigo-600 hover:scale-110 transition-all border border-stone-50"
                title="Move to Next"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M19 9l-7 7-7-7" /></svg>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="p-8 border-t border-stone-100 flex-grow bg-white space-y-4">
        <div className="flex justify-between items-start">
          <div className="flex-1 mr-4">
             <input
              type="text"
              value={page.title}
              onChange={(e) => onUpdateManual(page.id, { title: e.target.value })}
              className={`w-full font-black text-xl text-stone-800 bg-transparent hover:bg-stone-50 focus:bg-white focus:ring-4 focus:ring-indigo-50 rounded-xl px-2 -ml-2 transition-all outline-none ${isLoading ? 'bg-stone-100 text-transparent' : ''}`}
              placeholder="Moment Title"
              disabled={isLoading}
            />
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-indigo-300 text-xs">📍</span>
              <input
                type="text"
                value={page.location || ''}
                onChange={(e) => onUpdateManual(page.id, { location: e.target.value })}
                className="text-[10px] text-indigo-500 font-black uppercase tracking-[0.2em] bg-transparent hover:bg-indigo-50/40 focus:bg-white rounded-lg px-2 outline-none w-full transition-all"
                placeholder="Where was this?"
                disabled={isLoading}
              />
            </div>
          </div>
          {!isLoading && !isError && (
             <span className="flex-shrink-0 text-[10px] font-black bg-stone-100 text-stone-400 px-3 py-1.5 rounded-xl">PAGE {page.orderIndex + 1}</span>
          )}
        </div>
        
        <textarea
          value={page.caption}
          onChange={(e) => onUpdateManual(page.id, { caption: e.target.value })}
          className={`w-full text-sm text-stone-500 italic font-sketch border-l-4 border-stone-100 pl-4 leading-relaxed bg-transparent hover:bg-stone-50 focus:bg-white focus:border-indigo-100 rounded-r-xl outline-none resize-none h-16 transition-all ${isLoading ? 'bg-stone-100 text-transparent' : ''}`}
          placeholder="Tell the story behind this art..."
          disabled={isLoading}
        />
      </div>

      {!isLoading && !isError && (
        <div className="absolute top-5 right-5 flex flex-col gap-3 opacity-0 group-hover:opacity-100 transition-all transform translate-x-4 group-hover:translate-x-0">
          <button 
            onClick={() => onDownload(page)}
            className="bg-white p-3 rounded-2xl shadow-xl text-emerald-600 hover:bg-emerald-600 hover:text-white hover:scale-110 transition-all border border-stone-50"
            title="Download PNG"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
          <button 
            onClick={() => onEdit(page)}
            className="bg-white p-3 rounded-2xl shadow-xl text-indigo-600 hover:bg-indigo-600 hover:text-white hover:scale-110 transition-all border border-stone-50"
            title="Refine Style"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button 
            onClick={() => onDelete(page.id)}
            className="bg-white p-3 rounded-2xl shadow-xl text-rose-500 hover:bg-rose-500 hover:text-white hover:scale-110 transition-all border border-stone-50"
            title="Delete Forever"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
};

export default ColoringPageCard;
