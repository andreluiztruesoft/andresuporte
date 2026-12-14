import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StickyNote,
  Save,
  Check,
  AlertCircle,
  Loader2,
  RefreshCw,
  X,
  History,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { NoteHistoryEntry } from '../types';
import { UnauthorizedError } from '../services/authService';
import {
  fetchNote,
  persistNote,
  keepaliveSaveNote,
} from '../services/notesService';

type SaveVisualState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

interface ToastMessage {
  type: 'success' | 'error';
  text: string;
}

const AUTOSAVE_DEBOUNCE_MS = 1000;
const MAX_HISTORY_ITEMS = 100;

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatUpdatedTime(isoString: string | null): string | null {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatHistoryDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

interface NotesSectionProps {
  authToken: string;
  onUnauthorized: () => void;
}

export const NotesSection: React.FC<NotesSectionProps> = ({
  authToken,
  onUnauthorized,
}) => {
  const [content, setContent] = useState<string>('');
  const [history, setHistory] = useState<NoteHistoryEntry[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveVisualState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isManualSaving, setIsManualSaving] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Refs for strict concurrency control and zero data loss during rapid typing
  const contentRef = useRef<string>('');
  const sessionIdRef = useRef<string>(createSessionId());
  const localRevisionRef = useRef<number>(0);
  const savedRevisionRef = useRef<number>(0);
  const clientSeqRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isLoadedRef = useRef<boolean>(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    if (!isMountedRef.current) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ type, text });
    toastTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setToast(null);
      }
    }, 4000);
  }, []);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const loadInitialNote = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    isLoadedRef.current = false;

    try {
      const result = await fetchNote(authToken);
      if (!isMountedRef.current) return;

      contentRef.current = result.note.content;
      setContent(result.note.content);
      setHistory(result.history.slice(0, MAX_HISTORY_ITEMS));
      setLastUpdatedAt(result.note.updatedAt);
      localRevisionRef.current = 0;
      savedRevisionRef.current = 0;
      isLoadedRef.current = true;
      setSaveState(result.note.exists ? 'saved' : 'idle');
      setSaveError(null);
    } catch (error) {
      if (!isMountedRef.current) return;
      if (error instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Não foi possível carregar o bloco de notas.';
      setLoadError(message);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [authToken, onUnauthorized]);

  useEffect(() => {
    isMountedRef.current = true;
    loadInitialNote();

    return () => {
      isMountedRef.current = false;
      clearDebounceTimer();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      // Flush pending unsaved changes when switching away from the tab
      if (isLoadedRef.current && localRevisionRef.current > savedRevisionRef.current) {
        const seq = ++clientSeqRef.current;
        persistNote({
          content: contentRef.current,
          sessionId: sessionIdRef.current,
          clientSeq: seq,
          token: authToken,
        }).catch(() => {});
      }
    };
  }, [authToken, loadInitialNote, clearDebounceTimer]);

  // Emergency flush if user closes/reloads the browser while changes are unsaved
  useEffect(() => {
    const handlePageHide = () => {
      if (isLoadedRef.current && localRevisionRef.current > savedRevisionRef.current) {
        const seq = ++clientSeqRef.current;
        keepaliveSaveNote({
          content: contentRef.current,
          sessionId: sessionIdRef.current,
          clientSeq: seq,
          token: authToken,
        });
      }
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isLoadedRef.current && localRevisionRef.current > savedRevisionRef.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [authToken]);

  // Serialized save execution guaranteeing newest content prevails and no concurrent save conflicts
  const executeSave = useCallback(
    async (mode: 'auto' | 'manual'): Promise<boolean> => {
      if (!isLoadedRef.current) {
        return false;
      }

      clearDebounceTimer();

      // Wait for any active request to finish so requests never race out of order
      if (inFlightPromiseRef.current) {
        await inFlightPromiseRef.current;
        if (mode === 'auto' && savedRevisionRef.current >= localRevisionRef.current) {
          return true;
        }
      }

      const runSingleSave = async (): Promise<boolean> => {
        const targetRevision = localRevisionRef.current;
        const payloadContent = contentRef.current;
        const seq = ++clientSeqRef.current;

        if (isMountedRef.current) {
          setSaveState('saving');
          setSaveError(null);
        }

        try {
          const result = await persistNote({
            content: payloadContent,
            sessionId: sessionIdRef.current,
            clientSeq: seq,
            token: authToken,
          });

          savedRevisionRef.current = Math.max(
            savedRevisionRef.current,
            targetRevision
          );

          if (isMountedRef.current) {
            setLastUpdatedAt(result.note.updatedAt);

            if (result.historyEntry) {
              const entry = result.historyEntry;
              setHistory((prev) =>
                [entry, ...prev.filter((item) => item.id !== entry.id)].slice(
                  0,
                  MAX_HISTORY_ITEMS
                )
              );
            }

            if (localRevisionRef.current > savedRevisionRef.current) {
              // User typed more characters while this request was in flight
              if (mode === 'manual') {
                setSaveState('saving');
              } else if (!debounceTimerRef.current) {
                setSaveState('pending');
                debounceTimerRef.current = setTimeout(() => {
                  debounceTimerRef.current = null;
                  void executeSave('auto');
                }, 250);
              } else {
                setSaveState('pending');
              }
            } else {
              setSaveState('saved');
              setSaveError(null);
            }
          }

          return true;
        } catch (error) {
          if (error instanceof UnauthorizedError) {
            onUnauthorized();
            return false;
          }
          const message =
            error instanceof Error
              ? error.message
              : 'Não foi possível salvar o bloco de notas.';
          if (isMountedRef.current) {
            setSaveState('error');
            setSaveError(message);
          }
          return false;
        }
      };

      let overallSuccess = true;
      const promise = (async () => {
        // For manual saves, flush until the latest local revision is persisted
        let keepFlushing = true;
        let iterations = 0;
        while (keepFlushing && iterations < 5) {
          iterations++;
          const ok = await runSingleSave();
          if (!ok) {
            overallSuccess = false;
            break;
          }
          keepFlushing =
            mode === 'manual' &&
            localRevisionRef.current > savedRevisionRef.current;
        }
        return overallSuccess;
      })();

      inFlightPromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        if (inFlightPromiseRef.current === promise) {
          inFlightPromiseRef.current = null;
        }
      }
    },
    [authToken, clearDebounceTimer, onUnauthorized]
  );

  const applyContentChange = useCallback(
    (nextValue: string) => {
      contentRef.current = nextValue;
      setContent(nextValue);

      localRevisionRef.current += 1;
      setSaveError(null);

      if (!inFlightPromiseRef.current) {
        setSaveState('pending');
      }

      clearDebounceTimer();
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void executeSave('auto');
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [clearDebounceTimer, executeSave]
  );

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    applyContentChange(e.target.value);
  };

  const handleRestoreVersion = (entry: NoteHistoryEntry) => {
    if (isLoading || loadError) return;
    applyContentChange(entry.content);
  };

  const handleManualSave = useCallback(async () => {
    if (isLoading || loadError || isManualSaving) {
      return;
    }

    setIsManualSaving(true);
    try {
      const ok = await executeSave('manual');
      if (ok) {
        showToast('success', 'Informação salva com sucesso!');
      } else {
        showToast(
          'error',
          'Não foi possível salvar a informação. Tente novamente.'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsManualSaving(false);
      }
    }
  }, [executeSave, isLoading, isManualSaving, loadError, showToast]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void handleManualSave();
    }
  };

  const formattedTime = formatUpdatedTime(lastUpdatedAt);
  const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;

  return (
    <div id="notes-section-container" className="space-y-4">
      {/* Main Notepad Card */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-700/80">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="p-1.5 rounded-lg bg-blue-500/20 border border-blue-400/40 text-sky-300">
                <StickyNote className="w-4 h-4" />
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-50 tracking-tight">
                Bloco de Notas
              </h2>

              {/* Visual Save Status Indicator */}
              {!isLoading && !loadError && (
                <div
                  id="notes-save-status"
                  className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-lg border ${
                    saveState === 'error'
                      ? 'bg-rose-950/75 border-rose-500/55'
                      : saveState === 'saved'
                        ? 'bg-emerald-950/70 border-emerald-500/45'
                        : 'bg-slate-950 border-slate-700'
                  }`}
                >
                  {saveState === 'saving' && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin" />
                      <span className="text-sky-200">Salvando...</span>
                    </>
                  )}
                  {saveState === 'pending' && (
                    <>
                      <span className="w-2 h-2 rounded-full bg-amber-300 animate-pulse" />
                      <span className="text-amber-200">Salvando...</span>
                    </>
                  )}
                  {saveState === 'saved' && (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span className="text-emerald-200">
                        Salvo automaticamente
                      </span>
                    </>
                  )}
                  {saveState === 'error' && (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 text-rose-300" />
                      <span className="text-rose-200">Erro ao salvar</span>
                    </>
                  )}
                  {saveState === 'idle' && (
                    <span className="text-slate-300">Pronto para digitar</span>
                  )}
                </div>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-300">
              Suas anotações são salvas automaticamente enquanto você digita.
            </p>
          </div>

          {/* Manual Save Action */}
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            {saveState === 'error' && !isLoading && !loadError && (
              <button
                type="button"
                onClick={() => void handleManualSave()}
                disabled={isManualSaving}
                className="px-3 py-2 bg-rose-950/75 hover:bg-rose-900/80 text-rose-100 text-xs font-semibold rounded-xl border border-rose-500/55 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tentar novamente</span>
              </button>
            )}

            <button
              id="notes-manual-save-btn"
              type="button"
              onClick={() => void handleManualSave()}
              disabled={isLoading || Boolean(loadError) || isManualSaving}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700 text-white font-semibold text-xs sm:text-sm rounded-xl transition-colors shadow-lg shadow-blue-950/40 active:scale-[0.99] flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {isManualSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Salvar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Save Error Notice (Non-destructive: keeps user text safe in editor) */}
        {saveState === 'error' && saveError && (
          <div
            role="alert"
            className="p-3 bg-rose-950/70 border border-rose-500/50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-100"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
              <span>
                {saveError} Seu texto permanece na tela — clique em{' '}
                <strong>Salvar</strong> ou em <strong>Tentar novamente</strong>.
              </span>
            </div>
          </div>
        )}

        {/* Loading State / Initial Error State / Main Editor */}
        {isLoading ? (
          <div className="min-h-[54vh] bg-slate-950 border border-slate-700 rounded-xl flex flex-col items-center justify-center gap-3 text-slate-300">
            <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
            <span className="text-xs sm:text-sm">
              Carregando suas anotações...
            </span>
          </div>
        ) : loadError ? (
          <div className="min-h-[54vh] bg-slate-950 border border-rose-500/45 rounded-xl flex flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="p-3 rounded-full bg-rose-950/75 border border-rose-500/45 text-rose-300">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-sm font-semibold text-slate-50">
                Não foi possível carregar o Bloco de Notas
              </h3>
              <p className="text-xs text-slate-300">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadInitialNote()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar novamente</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              id="notes-editor-textarea"
              value={content}
              onChange={handleTextChange}
              onKeyDown={handleKeyDown}
              placeholder="Escreva livremente suas anotações, lembretes, comandos ou informações importantes aqui..."
              spellCheck={true}
              aria-label="Conteúdo do Bloco de Notas"
              className="w-full min-h-[50vh] sm:min-h-[54vh] p-4 sm:p-5 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-xl text-[15px] text-slate-100 placeholder:text-slate-400 leading-relaxed font-sans resize-y focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition-colors"
            />

            {/* Subtle Metadata Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-1 font-mono tabular-nums">
              <div className="flex items-center gap-3">
                <span>{content.length} caracteres</span>
                <span>&bull;</span>
                <span>
                  {lineCount} {lineCount === 1 ? 'linha' : 'linhas'}
                </span>
              </div>
              {formattedTime && (
                <span>Última atualização: {formattedTime}</span>
              )}
            </div>

            {/* Collapsible Modification History Panel (starts collapsed) */}
            <div
              id="notes-history-panel"
              className="bg-[#0f172a] border border-slate-700 rounded-xl overflow-hidden"
            >
              <button
                id="notes-history-toggle-btn"
                type="button"
                onClick={() => setIsHistoryOpen((prev) => !prev)}
                aria-expanded={isHistoryOpen}
                aria-controls="notes-history-list"
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <History className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-slate-100">
                    Histórico de modificações
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-300">
                    ({history.length} / {MAX_HISTORY_ITEMS})
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300 shrink-0">
                  <span className="hidden sm:inline">
                    {isHistoryOpen ? 'Recolher' : 'Visualizar'}
                  </span>
                  {isHistoryOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {isHistoryOpen && (
                <div
                  id="notes-history-list"
                  className="border-t border-slate-700 max-h-80 overflow-y-auto divide-y divide-slate-800"
                >
                  {history.length === 0 ? (
                    <div className="p-5 text-center text-xs sm:text-sm text-slate-300">
                      Nenhuma modificação registrada até o momento.
                    </div>
                  ) : (
                    history.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3.5 sm:p-4 space-y-2 hover:bg-slate-800/45 transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                            <span className="text-sky-300 font-semibold">
                              {formatHistoryDateTime(entry.createdAt)}
                            </span>
                            <span className="text-slate-400">
                              &bull; v{entry.version}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(entry)}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg border border-slate-600 transition-colors inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                            title="Restaurar este conteúdo para o bloco de notas"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        </div>

                        {entry.content.length === 0 ? (
                          <p className="text-xs italic text-slate-400">
                            (Conteúdo vazio — texto apagado)
                          </p>
                        ) : (
                          <pre className="text-xs sm:text-sm text-slate-100 font-sans whitespace-pre-wrap break-words bg-slate-950 border border-slate-700 rounded-lg p-3 max-h-40 overflow-y-auto leading-relaxed">
                            {entry.content}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Visual Toast Notification */}
      {toast && (
        <div
          id="notes-toast"
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-2xl text-xs sm:text-sm font-semibold transition-all ${
            toast.type === 'success'
              ? 'bg-emerald-950 border-emerald-500/60 text-emerald-100'
              : 'bg-rose-950 border-rose-500/60 text-rose-100'
          }`}
        >
          {toast.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Fechar notificação"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
