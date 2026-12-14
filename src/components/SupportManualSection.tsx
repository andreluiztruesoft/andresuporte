import React, { useState } from 'react';
import {
  FileText,
  Download,
  Copy,
  Check,
  Phone,
  Clock,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { SupportManualPayload } from '../types';
import { downloadSupportManualTxt } from '../utils/supportManual';

interface SupportManualSectionProps {
  manual: SupportManualPayload;
}

export const SupportManualSection: React.FC<SupportManualSectionProps> = ({
  manual,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const handleDownload = () => {
    downloadSupportManualTxt(manual.text, manual.filename);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2500);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(manual.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div id="support-manual-container" className="space-y-5">
      {/* Action Header Card with Download Button */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-50 tracking-tight">
              Manual de Suporte Técnico &bull; Truesoft
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Orientações sobre horários, telefones, prazos e prioridades de atendimento.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              id="copy-manual-text-btn"
              onClick={handleCopy}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-semibold border border-slate-600 transition-colors inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              title="Copiar texto completo"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="text-emerald-200">Texto Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-300" />
                  <span>Copiar Texto</span>
                </>
              )}
            </button>

            <button
              id="download-manual-txt-btn"
              onClick={handleDownload}
              className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-semibold transition-colors shadow-md shadow-emerald-950/40 active:scale-[0.99] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              title="Baixar arquivo .txt para salvar na máquina do cliente"
            >
              {downloaded ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Arquivo Baixado!</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar Manual (.TXT)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Horários de Funcionamento */}
          <div className="bg-[#0f172a] border border-slate-700/80 rounded-xl p-4 space-y-2.5">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-300" />
              Horário de Funcionamento
            </span>
            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-300">Segunda a Sexta:</span>
                <span className="text-slate-50 font-semibold font-mono tabular-nums">
                  {manual.hours.weekdays}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-300">Sábado:</span>
                <span className="text-slate-50 font-semibold font-mono tabular-nums">
                  {manual.hours.saturday}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-700/80">
                <span className="text-rose-200 font-semibold">
                  {manual.hours.onCallLabel}
                </span>
                <span className="font-mono tabular-nums text-rose-200 font-bold">
                  {manual.hours.onCallPhone}
                </span>
              </div>
            </div>
          </div>

          {/* Contatos do Suporte */}
          <div className="bg-[#0f172a] border border-slate-700/80 rounded-xl p-4 space-y-2.5">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Phone className="w-4 h-4 text-sky-300" />
              Contatos do Suporte
            </span>
            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-300">Whatsapp:</span>
                <span className="font-mono tabular-nums text-emerald-300 font-bold">
                  {manual.contacts.whatsapp}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-300">Central Telefônica:</span>
                <span className="font-mono tabular-nums text-slate-50 font-semibold">
                  {manual.contacts.central}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-slate-700/80">
                <span className="text-slate-300">Plantão:</span>
                <span className="font-mono tabular-nums text-slate-50 font-semibold">
                  {manual.contacts.onCall}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Prioridades de Atendimento */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 space-y-3.5">
        <span className="text-xs sm:text-sm font-semibold text-slate-100 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-sky-300" />
          Classificação de Prioridades e Prazos
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Vermelho */}
          <div className="bg-rose-950/50 border border-rose-500/45 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-rose-200">
                Muito Urgente
              </span>
              <span className="text-[11px] font-mono tabular-nums bg-rose-900/80 text-rose-100 border border-rose-500/50 px-2 py-0.5 rounded font-semibold">
                15 a 20 min
              </span>
            </div>
            <p className="text-xs text-slate-100 leading-relaxed">
              Caixa/PDV parado, TEF, NFC-e/NF-e de vendas, MDF-e, sistema fora do ar.
            </p>
          </div>

          {/* Amarelo */}
          <div className="bg-amber-950/45 border border-amber-500/45 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-200">
                Pouco Urgente
              </span>
              <span className="text-[11px] font-mono tabular-nums bg-amber-900/75 text-amber-100 border border-amber-500/50 px-2 py-0.5 rounded font-semibold">
                Até 1 Hora
              </span>
            </div>
            <p className="text-xs text-slate-100 leading-relaxed">
              Dúvidas de uso, entrada de XML, etiquetas, estoque, instalação em nova máquina.
            </p>
          </div>

          {/* Verde */}
          <div className="bg-emerald-950/45 border border-emerald-500/45 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-200">
                Não Urgente
              </span>
              <span className="text-[11px] font-mono bg-emerald-900/75 text-emerald-100 border border-emerald-500/50 px-2 py-0.5 rounded font-semibold">
                Agendado
              </span>
            </div>
            <p className="text-xs text-slate-100 leading-relaxed">
              Novos relatórios, novas funções, treinamentos e agendamento de visitas.
            </p>
          </div>
        </div>
      </div>

      {/* Preview / Raw Text File Layout Card */}
      <div className="bg-[#111a2e] border border-slate-700/80 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-slate-200 flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-300" />
            Estrutura do Arquivo {manual.filename}
          </span>

          <button
            onClick={handleDownload}
            className="text-xs text-sky-300 hover:text-sky-200 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar .TXT</span>
          </button>
        </div>

        <pre className="bg-slate-950 p-4 rounded-xl border border-slate-700 text-xs font-mono text-slate-100 overflow-x-auto max-h-64 leading-relaxed whitespace-pre-wrap selection:bg-blue-600">
          {manual.text}
        </pre>
      </div>

      {/* Links Power Gestor Footer Cards (Produção e Homologação) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Produção */}
        <div className="bg-[#111a2e] border border-slate-700/80 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-100 block">
                Power Gestor &bull; Produção:
              </span>
              <code className="text-xs font-mono text-emerald-300 truncate block">
                {manual.productionHost}
              </code>
            </div>
          </div>

          <a
            href={manual.productionUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-semibold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            title="Acessar Sistema Power Gestor (Produção)"
          >
            <span>Acessar</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Ambiente de Homologação */}
        <div className="bg-[#111a2e] border border-slate-700/80 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold text-slate-100 block">
                Power Gestor &bull; Homologação:
              </span>
              <code className="text-xs font-mono text-amber-200 truncate block">
                {manual.homologationHost}
              </code>
            </div>
          </div>

          <a
            href={manual.homologationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs px-3 py-1.5 bg-amber-700/75 hover:bg-amber-600/85 text-amber-50 border border-amber-400/50 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            title="Acessar Power Gestor - Ambiente de Homologação"
          >
            <span>Acessar</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
