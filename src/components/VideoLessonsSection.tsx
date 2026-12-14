import React, { useState } from 'react';
import {
  Video,
  Copy,
  Check,
  Download,
  ExternalLink,
  Search,
  Archive,
  RefreshCw,
  Clock,
  Play,
} from 'lucide-react';
import { VideoLesson } from '../types';
import { downloadShortcut, downloadAllShortcutsAsZip } from '../utils/shortcut';

interface VideoLessonsSectionProps {
  lessons: VideoLesson[];
  vimeoChannelUrl: string;
  onSyncVimeo?: (force: boolean) => Promise<void>;
  isSyncing?: boolean;
  syncMessage?: string | null;
}

export const VideoLessonsSection: React.FC<VideoLessonsSectionProps> = ({
  lessons,
  vimeoChannelUrl,
  onSyncVimeo,
  isSyncing = false,
  syncMessage = null,
}) => {
  const [search, setSearch] = useState('');
  const [selectedModule, setSelectedModule] = useState<string>('todos');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const modules = Array.from(new Set(lessons.map((l) => l.module || 'Geral')));

  const filteredLessons = lessons.filter((lesson) => {
    const matchesSearch =
      lesson.title.toLowerCase().includes(search.toLowerCase()) ||
      (lesson.description && lesson.description.toLowerCase().includes(search.toLowerCase())) ||
      (lesson.module && lesson.module.toLowerCase().includes(search.toLowerCase())) ||
      lesson.url.toLowerCase().includes(search.toLowerCase());

    const matchesModule = selectedModule === 'todos' || lesson.module === selectedModule;
    return matchesSearch && matchesModule;
  });

  const handleCopy = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadSingle = (lesson: VideoLesson) => {
    downloadShortcut(lesson.title, lesson.url, lesson.number);
  };

  const handleDownloadAll = async () => {
    try {
      setDownloadingZip(true);
      await downloadAllShortcutsAsZip(
        lessons,
        vimeoChannelUrl,
        'Atalhos - Video Aulas Power Gestor'
      );
    } catch (err) {
      console.error('Erro ao gerar arquivo zip de atalhos:', err);
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div id="video-lessons-container" className="space-y-6">
      {/* Action Header Card */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-50 tracking-tight">
                Vídeo Aulas Power Gestor
              </h2>
              <span className="text-xs font-mono tabular-nums text-sky-300">
                &middot; {lessons.length} vídeos
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300">
              Atalhos de Área de Trabalho (.url) com link direto para cada vídeo individual no Vimeo.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onSyncVimeo && (
              <button
                onClick={() => onSyncVimeo(true)}
                disabled={isSyncing}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-semibold border border-slate-600 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                title="Buscar novos vídeos no perfil do Vimeo"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-sky-300' : 'text-slate-300'}`}
                />
                <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar Canal'}</span>
              </button>
            )}

            <a
              href={vimeoChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-semibold border border-slate-600 transition-colors inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              title="Visitar canal no Vimeo"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-300" />
              <span>Canal Vimeo</span>
            </a>
          </div>
        </div>

        {syncMessage && (
          <div className="p-3 bg-emerald-950/60 border border-emerald-500/45 rounded-xl text-xs font-medium text-emerald-100 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{syncMessage}</span>
          </div>
        )}

        {/* Master Action: Download All Shortcuts in ZIP */}
        <div className="p-4 bg-[#0f172a] border border-blue-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-sky-300" />
              <span className="text-xs sm:text-sm font-bold text-slate-50">
                Pacote Completo de Atalhos ({lessons.length} Arquivos .url)
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Baixa um arquivo <strong className="text-slate-100">.ZIP</strong> contendo todos os{' '}
              <strong className="text-slate-100">{lessons.length} atalhos diretos</strong> numerados e organizados.
              Ao clicar duas vezes, cada atalho abre imediatamente o vídeo correspondente no navegador do cliente.
            </p>
          </div>

          <button
            id="download-all-shortcuts-btn"
            onClick={handleDownloadAll}
            disabled={downloadingZip}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 text-white font-semibold text-xs rounded-xl transition-colors shadow-lg shadow-blue-950/40 active:scale-[0.99] flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {downloadingZip ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Gerando Pacote ZIP...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Baixar Todos os Atalhos (.ZIP)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="lesson-search-input"
              type="text"
              placeholder="Buscar por nome, assunto ou link..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar vídeo aula"
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-lg text-xs sm:text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              onClick={() => setSelectedModule('todos')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                selectedModule === 'todos'
                  ? 'bg-blue-600 text-white border-blue-500 font-semibold'
                  : 'text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 border-slate-600'
              }`}
            >
              Todos ({lessons.length})
            </button>
            {modules.map((mod) => (
              <button
                key={mod}
                onClick={() => setSelectedModule(mod)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  selectedModule === mod
                    ? 'bg-blue-600 text-white border-blue-500 font-semibold'
                    : 'text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 border-slate-600'
                }`}
              >
                {mod}
              </button>
            ))}
          </div>
        </div>

        {/* Video Lessons List */}
        <div className="divide-y divide-slate-800 pt-1">
          {filteredLessons.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-300">
              Nenhuma aula encontrada para o filtro atual.
            </div>
          ) : (
            filteredLessons.map((lesson) => {
              const isCopied = copiedId === lesson.id;
              return (
                <div
                  key={lesson.id}
                  id={`video-lesson-${lesson.id}`}
                  className="py-3.5 px-2.5 hover:bg-slate-800/60 rounded-xl transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="relative w-16 h-11 rounded-lg overflow-hidden bg-slate-950 border border-slate-700 shrink-0 flex items-center justify-center group-hover:border-sky-400/60 transition-colors">
                      {lesson.thumbnail ? (
                        <img
                          src={lesson.thumbnail}
                          alt={lesson.title}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <Video className="w-5 h-5 text-slate-400" />
                      )}
                      <span className="absolute bottom-0.5 right-0.5 bg-slate-950/90 text-slate-50 font-mono tabular-nums text-[10px] px-1 rounded">
                        #{lesson.number}
                      </span>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-sky-300 transition-colors leading-tight">
                          {lesson.title}
                        </span>
                        {lesson.module && (
                          <span className="text-xs text-slate-300">
                            &middot; {lesson.module}
                          </span>
                        )}
                        {lesson.duration && (
                          <span className="text-xs text-slate-400 flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {lesson.duration}
                          </span>
                        )}
                      </div>

                      {lesson.description && (
                        <p className="text-xs text-slate-300 line-clamp-1">
                          {lesson.description}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-400 font-mono">
                          Link direto:
                        </span>
                        <a
                          href={lesson.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-mono text-sky-300 hover:text-sky-200 hover:underline truncate max-w-xs"
                          title="Abrir link direto no Vimeo"
                        >
                          {lesson.url}
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    <button
                      onClick={() => handleCopy(lesson.id, lesson.url)}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg border border-slate-600 transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      title="Copiar link direto para este vídeo"
                    >
                      {isCopied ? (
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

                    <button
                      onClick={() => handleDownloadSingle(lesson)}
                      className="px-2.5 py-1.5 bg-emerald-900/65 hover:bg-emerald-800/80 text-emerald-100 text-xs font-semibold rounded-lg border border-emerald-500/50 transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      title="Baixar atalho da área de trabalho (.url) para este vídeo específico"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Baixar Atalho</span>
                    </button>

                    <a
                      href={lesson.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 bg-blue-600/25 hover:bg-blue-600/40 text-sky-200 hover:text-white border border-blue-400/50 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      title="Assistir aula agora no Vimeo"
                    >
                      <Play className="w-3 h-3 text-sky-300 fill-sky-300" />
                      <span>Assistir</span>
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
