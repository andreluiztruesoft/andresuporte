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
    <div className="min-h-screen bg-[#0c0e14] text-slate-200 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Top Bar with Navigation Menu Tabs */}
      <header className="border-b border-slate-800/70 bg-slate-900/60 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-2.5 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <nav
            id="main-nav-menu"
            className="flex flex-wrap items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800"
          >
            <button
              id="tab-dropbox-files"
              onClick={() => setActiveTab('dropbox')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'dropbox'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Dropbox</span>
            </button>

            <button
              id="tab-video-lessons"
              onClick={() => setActiveTab('videos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'videos'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Vídeo Aulas</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeTab === 'videos'
                    ? 'bg-blue-500/40 text-blue-100'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {videoLessons.length}
              </span>
            </button>

            <button
              id="tab-support-manual"
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'manual'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Manual Suporte</span>
            </button>

            <button
              id="tab-notes"
              onClick={() => setActiveTab('notes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'notes'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>Bloco de Notas</span>
            </button>
          </nav>

          {/* Header Actions */}
          <div className="flex items-center justify-end gap-2">
            <button
              id="quick-download-manual-header"
              onClick={handleQuickDownloadManual}
              className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-400 hover:text-emerald-300 text-xs font-medium rounded-lg border border-emerald-500/30 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Baixar Manual de Suporte (.TXT) para o computador do cliente"
            >
              {downloadedManual ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Baixado!</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Manual .TXT</span>
                </>
              )}
            </button>

            {activeTab === 'videos' && (
              <a
                href={initialPortal.vimeoChannelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-slate-400 hover:text-blue-400 hidden sm:flex items-center gap-1 font-mono transition-colors"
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
              className="px-2.5 py-1.5 bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium rounded-lg border border-slate-700/80 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Bloquear portal e retornar à tela de senha"
            >
              <LogOut className="w-3.5 h-3.5" />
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
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                    <h2 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                      <span>{folderTitle}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30">
                        Dropbox
                      </span>
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-400">
                    Acesso direto ao repositório de arquivos e instaladores do sistema dentro do próprio portal.
                  </p>
                </div>

                <a
                  id="open-dropbox-primary"
                  href={dropboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm rounded-xl transition-all shadow-lg shadow-blue-600/20 active:scale-[0.99] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  title="Abrir pasta completa em nova aba no Dropbox"
                >
                  <span>Abrir em Nova Aba</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              {/* Copy Link Strip */}
              <div className="flex items-center justify-between gap-3 bg-slate-950/70 border border-slate-800/80 rounded-xl px-4 py-2.5">
                <span className="text-xs font-mono text-slate-400 truncate flex-1 select-all">
                  {dropboxUrl}
                </span>
                <button
                  id="copy-link-btn"
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Copiar link do Dropbox"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-semibold">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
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
      <footer className="py-3 text-center text-[11px] text-slate-600 border-t border-slate-900 mt-auto flex flex-col sm:flex-row items-center justify-between max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        <span>Truesoft Sistemas &bull; Suporte Técnico</span>
        <a
          href={initialPortal.manual.productionUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-slate-400 transition-colors font-mono"
        >
          {initialPortal.manual.productionHost}
        </a>
      </footer>
    </div>
  );
};

export default AuthenticatedPortal;
