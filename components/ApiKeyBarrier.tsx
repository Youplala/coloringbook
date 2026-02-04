
import React from 'react';

interface ApiKeyBarrierProps {
  onKeySelected: () => void;
}

const ApiKeyBarrier: React.FC<ApiKeyBarrierProps> = ({ onKeySelected }) => {
  const handleSelectKey = async () => {
    try {
      // @ts-ignore
      await window.aistudio.openSelectKey();
      onKeySelected();
    } catch (err) {
      console.error("Failed to open key selector", err);
    }
  };

  return (
    <div className="fixed inset-0 bg-stone-100 flex items-center justify-center p-6 z-50">
      <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl p-8 text-center border-4 border-dashed border-stone-200">
        <div className="mb-6">
          <div className="w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-10 h-10 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-stone-800 mb-2 font-sketch">ColorMyTravels</h1>
          <p className="text-stone-600 mb-6">
            To create your personalized AI coloring book with high-quality images, you'll need to use your own Google AI Studio API key.
          </p>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800 mb-8 text-left">
            <p className="font-semibold mb-1">Important Info:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>Requires a paid GCP project.</li>
              <li>Check the <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" className="underline font-bold">billing docs</a>.</li>
              <li>Images are generated at up to 4K resolution.</li>
            </ul>
          </div>
        </div>
        <button
          onClick={handleSelectKey}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 px-8 rounded-2xl shadow-lg transition-all transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Select My API Key
        </button>
      </div>
    </div>
  );
};

export default ApiKeyBarrier;
