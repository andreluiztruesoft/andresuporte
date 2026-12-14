import React, { useState } from 'react';
import {
  ExternalLink,
  RefreshCw,
  Maximize2,
  Minimize2,
  FolderCheck,
  Download,
  AlertCircle,
} from 'lucide-react';

interface DropboxIframeViewerProps {
  dropboxUrl: string;
  zipDownloadUrl: string;
}

export const DropboxIframeViewer: React.FC<DropboxIframeViewerProps> = ({
  dropboxUrl,
  zipDownloadUrl,
}) => {
  const [iframeKey, setIframeKey] = useState(0);
  const [isFullHeight, setIsFullHeight] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const handleRefresh = () => {
    setIsLoading(true);
    setIframeKey((prev) => prev + 1);
  };

  return (
    <div
      id="dropbox-iframe-viewer-section"
      className="bg-slate-900/80 border border-slate-800/80 rounded-2xl shadow-xl overflow-hidden flex flex-col"
    >
      {/* Dark Control Toolbar */}
      <div className="bg-slate-950/70 text-slate-100 px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FolderCheck className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
          <span className="font-semibold text-xs sm:text-sm truncate">
            Visualizador Dropbox
          </span>
          <span className="text-[10px] font-mono bg-blue-500/15 text-blue-300 px-2 py-0.5 rounded-full border border-blue-500/30 hidden sm:inline-block">
            Incorporado
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="iframe-refresh-btn"
            type="button"
            onClick={handleRefresh}
            className="px-2.5 py-1.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors text-xs flex items-center gap-1.5 cursor-pointer"
            title="Recarregar visualização"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
            <span className="hidden md:inline">Recarregar</span>
          </button>

          <button
            id="iframe-toggle-height-btn"
            type="button"
            onClick={() => setIsFullHeight((prev) => !prev)}
            className="px-2.5 py-1.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors text-xs flex items-center gap-1.5 cursor-pointer"
            title={isFullHeight ? 'Tamanho padrão' : 'Expandir visualização'}
          >
            {isFullHeight ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">
              {isFullHeight ? 'Reduzir' : 'Expandir'}
            </span>
          </button>

          <a
            href={zipDownloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Baixar pasta completa em formato ZIP"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar ZIP</span>
          </a>

          <a
            id="iframe-open-tab-btn"
            href={dropboxUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span className="hidden sm:inline">Nova Aba</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Responsive Embedded iFrame Box */}
      <div
        className={`relative w-full bg-slate-950 transition-all duration-300 ${
          isFullHeight
            ? 'h-[78vh] min-h-[540px]'
            : 'h-[62vh] min-h-[420px] sm:h-[66vh]'
        }`}
      >
        {isLoading && (
          <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center z-10 p-6 text-center">
            <div className="w-9 h-9 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mb-3"></div>
            <p className="text-sm font-medium text-slate-200">
              Carregando pasta no site...
            </p>
            <p className="text-xs text-slate-400 max-w-sm mt-1">
              Conectando ao repositório de arquivos.
            </p>
          </div>
        )}

        <iframe
          key={iframeKey}
          id="dropbox-embedded-iframe"
          src={dropboxUrl}
          title="Arquivos de Suporte Dropbox"
          className="w-full h-full border-0 bg-white"
          onLoad={() => setIsLoading(false)}
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
          sandbox="allow-same-origin allow-scripts allow-popups allow-forms allow-downloads"
        />
      </div>

      {/* Dark Footer Fallback Notice */}
      <div className="bg-slate-950/70 border-t border-slate-800/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-start sm:items-center gap-2">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Caso o navegador bloqueie a exibição incorporada por política externa de segurança, acesse diretamente:
          </span>
        </div>
        <a
          id="fallback-direct-link"
          href={dropboxUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <span>Abrir no Dropbox</span>
          <ExternalLink className="w-3 h-3 ml-1.5" />
        </a>
      </div>
    </div>
  );
};
