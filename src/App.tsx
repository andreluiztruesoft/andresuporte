/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PortalContentPayload } from './types';
import { fetchPortalContent, loginWithDailyPassword } from './services/authService';
import { LoginGate } from './components/LoginGate';

const AuthenticatedPortal = lazy(
  () => import('./components/AuthenticatedPortal')
);

const DEFAULT_TITLE = 'Portal de Acesso';
const AUTHENTICATED_TITLE = 'Central de Suporte - Arquivos Dropbox';

export default function App() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [portalData, setPortalData] = useState<PortalContentPayload | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    document.title = authToken && portalData ? AUTHENTICATED_TITLE : DEFAULT_TITLE;
  }, [authToken, portalData]);

  const handleLogout = useCallback(() => {
    setAuthToken(null);
    setPortalData(null);
    setLoginError(null);
  }, []);

  const handleLoginSubmit = useCallback(async (password: string) => {
    setIsSubmitting(true);
    setLoginError(null);

    try {
      const session = await loginWithDailyPassword(password);
      const portal = await fetchPortalContent(session.token);
      setAuthToken(session.token);
      setPortalData(portal);
    } catch (err) {
      setAuthToken(null);
      setPortalData(null);
      setLoginError(
        err instanceof Error ? err.message : 'Não foi possível validar o acesso.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  if (!authToken || !portalData) {
    return (
      <LoginGate
        onSubmitPassword={handleLoginSubmit}
        errorMessage={loginError}
        isSubmitting={isSubmitting}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0c0e14] text-slate-300 flex items-center justify-center gap-2 text-sm">
          <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
          <span>Carregando...</span>
        </div>
      }
    >
      <AuthenticatedPortal
        authToken={authToken}
        initialPortal={portalData}
        onLogout={handleLogout}
      />
    </Suspense>
  );
}
