import React, { useState, useEffect, useCallback } from 'react';
import {
  ExternalLink,
  RefreshCw,
  Maximize2,
  Minimize2,
  FolderCheck,
  Folder,
  File,
  FileArchive,
  FileCode2,
  FileText,
  Download,
  Copy,
  Check,
  ArrowLeft,
  ChevronRight,
  Search,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { DropboxBrowseEntry } from '../types';
import { fetchDropboxFolder, UnauthorizedError } from '../services/authService';

interface DropboxIframeViewerProps {
  authToken: string;
  dropboxUrl: string;
  zipDownloadUrl: string;
  onUnauthorized: () => void;
}

interface Crumb {
  label: string;
  url: string;
}

function formatFileSize(bytes: number | null): string {
  if (bytes === null || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatUnixDate(ts: number | null): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function renderEntryIcon(entry: DropboxBrowseEntry) {
  if (entry.isDir) {
    return <Folder className="w-5 h-5 text-sky-400 fill-sky-500/20 shrink-0" />;
  }
  const ext = entry.extension.toLowerCase();
  if (ext === 'zip' || ext === 'rar' || ext === '7z') {
    return <FileArchive className="w-5 h-5 text-amber-300 shrink-0" />;
  }
  if (ext === 'exe' || ext === 'msi' || ext === 'dll') {
    return <FileCode2 className="w-5 h-5 text-emerald-300 shrink-0" />;
  }
  if (ext === 'txt' || ext === 'pdf' || ext === 'doc' || ext === 'docx') {
    return <FileText className="w-5 h-5 text-sky-300 shrink-0" />;
  }
  return <File className="w-5 h-5 text-slate-300 shrink-0" />;
}

export const DropboxIframeViewer: React.FC<DropboxIframeViewerProps> = ({
  authToken,
  dropboxUrl,
  zipDownloadUrl,
  onUnauthorized,
}) => {
  const [breadcrumbs, setBreadcrumbs] = useState<Crumb[]>([
    { label: 'TRUESOFT', url: dropboxUrl },
  ]);
  const [items, setItems] = useState<DropboxBrowseEntry[]>([]);
  const [currentFolderUrl, setCurrentFolderUrl] = useState<string>(dropboxUrl);
  const [currentZipUrl, setCurrentZipUrl] = useState<string>(zipDownloadUrl);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [copiedHref, setCopiedHref] = useState<string | null>(null);
  const [isFullHeight, setIsFullHeight] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeCrumb = breadcrumbs[breadcrumbs.length - 1];

  const loadFolder = useCallback(
    async (targetUrl: string, force = false) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await fetchDropboxFolder(authToken, targetUrl, force);
        setItems(data.items);
        setCurrentFolderUrl(data.folderUrl || targetUrl);
        setCurrentZipUrl(data.zipDownloadUrl || zipDownloadUrl);
        if (data.folderTitle && targetUrl === dropboxUrl) {
          setBreadcrumbs((prev) =>
            prev.length === 1 ? [{ label: data.folderTitle, url: targetUrl }] : prev
          );
        }
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          onUnauthorized();
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar os arquivos do Dropbox.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [authToken, dropboxUrl, onUnauthorized, zipDownloadUrl]
  );

  useEffect(() => {
    void loadFolder(activeCrumb.url, false);
  }, [activeCrumb.url, loadFolder]);

  const handleOpenFolder = (entry: DropboxBrowseEntry) => {
    if (!entry.isDir) return;
    setSearchTerm('');
    setBreadcrumbs((prev) => [...prev, { label: entry.name, url: entry.href }]);
  };

  const handleGoBack = () => {
    if (breadcrumbs.length <= 1) return;
    setSearchTerm('');
    setBreadcrumbs((prev) => prev.slice(0, -1));
  };

  const handleJumpToCrumb = (index: number) => {
    if (index === breadcrumbs.length - 1) return;
    setSearchTerm('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleRefresh = () => {
    void loadFolder(activeCrumb.url, true);
  };

  const handleCopyItemLink = (href: string) => {
    navigator.clipboard.writeText(href);
    setCopiedHref(href);
    setTimeout(() => setCopiedHref(null), 2000);
  };

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const filteredItems = normalizedQuery
    ? items.filter((item) => item.name.toLowerCase().includes(normalizedQuery))
    : items;

  return (
    <div
      id="dropbox-iframe-viewer-section"
      className="bg-[#111a2e] border border-slate-700/80 rounded-2xl shadow-xl overflow-hidden flex flex-col"
    >
      {/* Top Toolbar */}
      <div className="bg-slate-950/90 text-slate-100 px-4 py-3 border-b border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderCheck className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400 shrink-0" />
          <span className="font-semibold text-xs sm:text-sm text-slate-50 truncate">
            Explorador Dropbox &bull; {activeCrumb.label}
          </span>
          {!isLoading && !errorMessage && (
            <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
              &middot; {items.length} {items.length === 1 ? 'item' : 'itens'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="iframe-refresh-btn"
            type="button"
            onClick={handleRefresh}
            disabled={isLoading}
            className="px-3 py-1.5 text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            title="Atualizar pasta"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-300' : 'text-slate-300'}`}
            />
            <span className="hidden md:inline">Atualizar</span>
          </button>

          <button
            id="iframe-toggle-height-btn"
            type="button"
            onClick={() => setIsFullHeight((prev) => !prev)}
            className="px-3 py-1.5 text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            title={isFullHeight ? 'Tamanho padrão' : 'Expandir visualização'}
          >
            {isFullHeight ? (
              <Minimize2 className="w-3.5 h-3.5 text-slate-300" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-slate-300" />
            )}
            <span className="hidden md:inline">
              {isFullHeight ? 'Reduzir' : 'Expandir'}
            </span>
          </button>

          <a
            href={currentZipUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-emerald-900/65 hover:bg-emerald-800/80 text-emerald-100 border border-emerald-500/50 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            title="Baixar pasta atual em formato ZIP"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300" />
            <span>Baixar ZIP</span>
          </a>

          <a
            id="iframe-open-tab-btn"
            href={currentFolderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <span className="hidden sm:inline">Abrir no Dropbox</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Navigation Bar: Back, Breadcrumbs, Search */}
      <div className="bg-[#0f172a] border-b border-slate-700/80 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          {breadcrumbs.length > 1 && (
            <button
              type="button"
              onClick={handleGoBack}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar</span>
            </button>
          )}

          <div className="flex items-center flex-wrap gap-1 text-xs min-w-0">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <React.Fragment key={`${crumb.url}-${idx}`}>
                  {idx > 0 && (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <button
                    type="button"
                    onClick={() => handleJumpToCrumb(idx)}
                    disabled={isLast}
                    className={`px-1.5 py-0.5 rounded transition-colors truncate max-w-[180px] ${
                      isLast
                        ? 'text-slate-50 font-semibold cursor-default'
                        : 'text-sky-300 hover:text-sky-200 hover:bg-slate-800 cursor-pointer'
                    }`}
                    title={crumb.label}
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrar arquivos ou pastas..."
            aria-label="Filtrar arquivos ou pastas"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>
      </div>

      {/* Responsive Frame Body */}
      <div
        className={`relative w-full bg-[#0d1526] overflow-y-auto transition-all duration-200 ${
          isFullHeight
            ? 'h-[78vh] min-h-[540px]'
            : 'h-[58vh] min-h-[400px] sm:h-[62vh]'
        }`}
      >
        {isLoading ? (
          <div className="h-full min-h-[340px] flex flex-col items-center justify-center p-6 text-center gap-3">
            <Loader2 className="w-8 h-8 text-sky-400 animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-100">
                Carregando pasta do Dropbox...
              </p>
              <p className="text-xs text-slate-300">
                Listando arquivos e subpastas diretamente no portal.
              </p>
            </div>
          </div>
        ) : errorMessage ? (
          <div className="h-full min-h-[340px] flex flex-col items-center justify-center p-6 text-center gap-4">
            <div className="p-3 rounded-full bg-rose-950/75 border border-rose-500/50 text-rose-300">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-sm font-semibold text-slate-50">
                Não foi possível carregar esta pasta
              </h3>
              <p className="text-xs text-slate-300">{errorMessage}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefresh}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tentar novamente</span>
              </button>
              <a
                href={currentFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-xl border border-slate-600 transition-colors flex items-center gap-1.5"
              >
                <span>Abrir no Dropbox</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="h-full min-h-[300px] flex flex-col items-center justify-center p-6 text-center text-sm text-slate-300">
            {normalizedQuery
              ? 'Nenhum arquivo ou pasta corresponde à busca.'
              : 'Esta pasta está vazia.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredItems.map((item) => {
              const sizeLabel = formatFileSize(item.sizeBytes);
              const dateLabel = formatUnixDate(item.updatedAt);
              const isCopied = copiedHref === item.href;

              return (
                <div
                  key={`${item.href}-${item.name}`}
                  className="px-4 py-3 hover:bg-slate-800/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                >
                  {/* Item Info */}
                  {item.isDir ? (
                    <button
                      type="button"
                      onClick={() => handleOpenFolder(item)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-lg"
                    >
                      {renderEntryIcon(item)}
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-sky-300 transition-colors block truncate">
                          {item.name}
                        </span>
                        <span className="text-xs text-slate-400">
                          Pasta &bull; Clique para abrir
                        </span>
                      </div>
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {renderEntryIcon(item)}
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-medium text-slate-100 block truncate">
                          {item.name}
                        </span>
                        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                          <span className="uppercase">{item.extension}</span>
                          {sizeLabel && (
                            <>
                              <span>&bull;</span>
                              <span>{sizeLabel}</span>
                            </>
                          )}
                          {dateLabel && (
                            <>
                              <span>&bull;</span>
                              <span>{dateLabel}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Item Actions */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleCopyItemLink(item.href)}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      title="Copiar link deste item"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span className="text-emerald-200">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-300" />
                          <span className="hidden md:inline">Copiar</span>
                        </>
                      )}
                    </button>

                    {item.isDir ? (
                      <button
                        type="button"
                        onClick={() => handleOpenFolder(item)}
                        className="px-3 py-1.5 bg-blue-600/25 hover:bg-blue-600/40 text-sky-200 hover:text-white border border-blue-400/50 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      >
                        <span>Abrir Pasta</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <a
                        href={item.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-emerald-900/65 hover:bg-emerald-800/80 text-emerald-100 border border-emerald-500/50 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                        title={`Baixar ${item.name}`}
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Baixar</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
