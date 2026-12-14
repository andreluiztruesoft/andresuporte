import React, { useState, useEffect } from 'react';
import {
  FolderGit2,
  ExternalLink,
  Copy,
  Check,
  FileText,
  Video,
  FileDown,
  StickyNote,
  LogOut,
} from 'lucide-react';
import { PortalContentPayload, VideoLesson } from '../types';
import {
  UnauthorizedError,
  fetchProtectedDropboxInfo,
  fetchProtectedVimeoVideos,
} from '../services/authService';
import { DropboxIframeViewer } from './DropboxIframeViewer';
import { VideoLessonsSection } from './VideoLessonsSection';
import { SupportManualSection } from './SupportManualSection';
import { NotesSection } from './NotesSection';
import { downloadSupportManualTxt } from '../utils/supportManual';

interface AuthenticatedPortalProps {
  authToken: string;
  initialPortal: PortalContentPayload;
  onLogout: () => void;
}

export const AuthenticatedPortal: React.FC<AuthenticatedPortalProps> = ({
  authToken,
  initialPortal,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'dropbox' | 'videos' | 'manual' | 'notes'>('dropbox');

  const [dropboxUrl] = useState<string>(initialPortal.dropbox.url);
  const [zipDownloadUrl] = useState<string>(initialPortal.dropbox.zipDownloadUrl);
  const [folderTitle, setFolderTitle] = useState<string>(initialPortal.dropbox.folderTitle);
  const [copied, setCopied] = useState<boolean>(false);
  const [downloadedManual, setDownloadedManual] = useState<boolean>(false);

  const [videoLessons, setVideoLessons] = useState<VideoLesson[]>(
    initialPortal.videoLessons
  );
  const [isSyncingVimeo, setIsSyncingVimeo] = useState<boolean>(false);
  const [vimeoSyncMessage, setVimeoSyncMessage] = useState<string | null>(null);

  const syncVimeoLessons = async (force: boolean = false) => {
    setIsSyncingVimeo(true);
    setVimeoSyncMessage(null);
    try {
      const videos = await fetchProtectedVimeoVideos(authToken, force);
      if (videos.length > 0) {
        setVideoLessons(videos);
        setVimeoSyncMessage(
          `${videos.length} aulas sincronizadas diretamente com o Vimeo`
        );
        setTimeout(() => setVimeoSyncMessage(null), 4000);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onLogout();
        return;
      }
      console.error('Erro ao sincronizar vídeos do Vimeo:', err);
    } finally {
      setIsSyncingVimeo(false);
    }
  };

  useEffect(() => {
    let active = true;

    const loadRemoteEnhancements = async () => {
      try {
        const info = await fetchProtectedDropboxInfo(authToken, dropboxUrl);
        if (active && info?.folderTitle) {
          setFolderTitle(info.folderTitle);
        }
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          onLogout();
          return;
        }
      }

      if (active) {
        await syncVimeoLessons(false);
      }
    };

    void loadRemoteEnhancements();

    return () => {
      active = false;
    };
  }, [authToken, dropboxUrl]);

  const handleQuickDownloadManual = () => {
    downloadSupportManualTxt(
      initialPortal.manual.text,
      initialPortal.manual.filename
    );
    setDownloadedManual(true);
    setTimeout(() => setDownloadedManual(false), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(dropboxUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Top Bar with Navigation Menu Tabs */}
      <header className="border-b border-slate-700/80 bg-[#0f172a]/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-2.5 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <nav
            id="main-nav-menu"
            aria-label="Navegação principal"
            className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700/80"
          >
            <button
              id="tab-dropbox-files"
              onClick={() => setActiveTab('dropbox')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'dropbox'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Dropbox</span>
            </button>

            <button
              id="tab-video-lessons"
              onClick={() => setActiveTab('videos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'videos'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Vídeo Aulas</span>
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  activeTab === 'videos' ? 'text-sky-100' : 'text-slate-400'
                }`}
              >
                ({videoLessons.length})
              </span>
            </button>

            <button
              id="tab-support-manual"
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'manual'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Manual Suporte</span>
            </button>

            <button
              id="tab-notes"
              onClick={() => setActiveTab('notes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                activeTab === 'notes'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>Bloco de Notas</span>
            </button>
          </nav>

          {/* Header Actions */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              id="quick-download-manual-header"
              onClick={handleQuickDownloadManual}
              className="px-3 py-1.5 bg-emerald-900/60 hover:bg-emerald-800/80 text-emerald-100 text-xs font-semibold rounded-lg border border-emerald-500/50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              title="Baixar Manual de Suporte (.TXT) para o computador do cliente"
            >
              {downloadedManual ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="hidden sm:inline">Baixado!</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="hidden sm:inline">Manual .TXT</span>
                </>
              )}
            </button>

            {activeTab === 'videos' && (
              <a
                href={initialPortal.vimeoChannelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-sky-300 hover:text-sky-200 hidden sm:flex items-center gap-1 font-mono transition-colors whitespace-nowrap shrink-0"
                title="Acessar canal oficial no Vimeo"
              >
                <span>vimeo.com/powergestor</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            <button
              id="logout-lock-btn"
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold rounded-lg border border-slate-600 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              title="Bloquear portal e retornar à tela de senha"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden sm:inline">Bloquear</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col justify-start">
        {/* TAB 1: Repositório Dropbox + Visualizador Incorporado */}
        {activeTab === 'dropbox' && (
          <div className="space-y-5">
            <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold text-slate-50 tracking-tight">
                      {folderTitle}
                    </h2>
                    <span className="text-xs font-medium text-sky-300">
                      &middot; Repositório Dropbox
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300">
                    Acesso direto ao repositório de arquivos e instaladores do sistema dentro do próprio portal.
                  </p>
                </div>

                <a
                  id="open-dropbox-primary"
                  href={dropboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm rounded-xl transition-colors shadow-lg shadow-blue-950/40 active:scale-[0.99] flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  title="Abrir pasta completa em nova aba no Dropbox"
                >
                  <span>Abrir em Nova Aba</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              {/* Copy Link Strip */}
              <div className="flex items-center justify-between gap-3 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5">
                <span className="text-xs font-mono text-slate-300 truncate flex-1 select-all">
                  {dropboxUrl}
                </span>
                <button
                  id="copy-link-btn"
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  title="Copiar link do Dropbox"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span className="text-emerald-200">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-300" />
                      <span>Copiar Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Responsive Embedded Dropbox Frame */}
            <DropboxIframeViewer
              authToken={authToken}
              dropboxUrl={dropboxUrl}
              zipDownloadUrl={zipDownloadUrl}
              onUnauthorized={onLogout}
            />
          </div>
        )}

        {/* TAB 2: Vídeo Aulas Power Gestor (Vimeo) */}
        {activeTab === 'videos' && (
          <VideoLessonsSection
            lessons={videoLessons}
            vimeoChannelUrl={initialPortal.vimeoChannelUrl}
            onSyncVimeo={syncVimeoLessons}
            isSyncing={isSyncingVimeo}
            syncMessage={vimeoSyncMessage}
          />
        )}

        {/* TAB 3: Manual de Funcionamento do Suporte (Truesoft) */}
        {activeTab === 'manual' && (
          <SupportManualSection manual={initialPortal.manual} />
        )}

        {/* TAB 4: Bloco de Notas (Neon PostgreSQL) */}
        {activeTab === 'notes' && (
          <NotesSection authToken={authToken} onUnauthorized={onLogout} />
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="py-3.5 text-center text-xs text-slate-400 border-t border-slate-800 mt-auto flex flex-col sm:flex-row items-center justify-between gap-2 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        <span>Truesoft Sistemas &bull; Suporte Técnico</span>
        <a
          href={initialPortal.manual.productionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-300 hover:text-sky-200 transition-colors font-mono"
        >
          {initialPortal.manual.productionHost}
        </a>
      </footer>
    </div>
  );
};

export default AuthenticatedPortal;
