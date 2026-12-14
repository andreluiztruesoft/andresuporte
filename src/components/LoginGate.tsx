import React, { useState } from 'react';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';

interface LoginGateProps {
  onSubmitPassword: (password: string) => Promise<void>;
  errorMessage: string | null;
  isSubmitting: boolean;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  onSubmitPassword,
  errorMessage,
  isSubmitting,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!password.trim() || isSubmitting) return;
    await onSubmitPassword(password);
  };

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100 flex items-center justify-center p-4 font-sans selection:bg-blue-600 selection:text-white">
      <div className="w-full max-w-md bg-[#111a2e] border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-sky-300">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg sm:text-xl font-bold text-slate-50 tracking-tight">
              Acesso Restrito
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Informe a senha de acesso para continuar.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
          <div className="space-y-1.5">
            <label
              htmlFor="access-password-input"
              className="block text-xs font-semibold text-slate-200"
            >
              Senha
            </label>
            <div className="relative">
              <input
                id="access-password-input"
                name="access_code"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite a senha"
                autoFocus
                autoComplete="off"
                disabled={isSubmitting}
                className="w-full px-4 py-2.5 pr-11 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-xl text-sm text-slate-50 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/25 transition-colors disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-rose-950/75 border border-rose-500/50 rounded-xl flex items-center gap-2 text-xs font-medium text-rose-100"
            >
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            id="access-submit-btn"
            type="submit"
            disabled={!password.trim() || isSubmitting}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700 text-white font-semibold text-sm rounded-xl transition-colors shadow-lg shadow-blue-950/50 active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verificando...</span>
              </>
            ) : (
              <>
                <span>Entrar</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
