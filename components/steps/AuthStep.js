'use client';

import { useEffect, useState } from 'react';
import { apiPost, errorMessage, saveAuth, timeLeft } from '@/lib/client';
import { Alert, ResultPanels, Spinner, StatusBadge } from '@/components/ui';

export default function AuthStep({ country, auth, server, serverClient, notice, onRefreshServer, onAuth, onClear, onContinue }) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(null);

  // Re-read the server's credentials each time this step opens, so a changed .env.local
  // (after a dev-server restart) shows up without reloading the page.
  useEffect(() => {
    onRefreshServer();
  }, [onRefreshServer]);

  const ready = !!serverClient?.ready;

  async function login() {
    if (!ready) return;
    setLoading(true);
    setFailed(null);
    const result = await apiPost('/api/uber/token', { country: country.code });
    setLoading(false);

    const usedClientId = result.request?.body?.client_id;
    if (!result.ok || !result.data?.access_token) {
      setFailed(result);
    } else if (result.country !== country.code) {
      setFailed({ ...result, ok: false, data: { error: `Asked for a ${country.code} token but the server answered for ${result.country || 'no country'}. Token not saved — make sure app/api/uber/token/route.js is the latest version and restart the dev server.` } });
    } else if (usedClientId !== serverClient.clientId) {
      setFailed({ ...result, ok: false, data: { error: `The ${country.code} login used client_id ${usedClientId || '?'} but ${serverClient.clientIdVar} is ${serverClient.clientId}. Token not saved.` } });
    } else {
      onAuth(saveAuth(result, country.code));
    }
  }

  const shown = failed || auth?.result || null;

  return (
    <div className="step-body">
      <div className="step-intro">
        <h2>Authenticate with Uber</h2>
        <p>
          <span className="pill">{country.flag} {country.name}</span>
          Gets an access token with the <code>client_credentials</code> grant using the {country.name} credentials. The
          token lasts about 30 days and is saved in this browser per country, so you only need to do this again when it
          expires.
        </p>
      </div>

      <div className="card auth-card">
        {auth ? (
          <div className="auth-state">
            <span className="dot-live" aria-hidden="true" />
            <div>
              <strong>{country.name} token active</strong>
              <p className="muted">
                Expires {new Date(auth.expiresAt).toLocaleString()} · {timeLeft(auth.expiresAt)}
              </p>
              <p className="muted mono small">client_id {auth.clientId}</p>
            </div>
          </div>
        ) : (
          <div className="auth-state">
            <span className="dot-idle" aria-hidden="true" />
            <div>
              <strong>No {country.name} token yet</strong>
              {server.loading ? (
                <p className="muted">Checking the server&apos;s {country.name} credentials…</p>
              ) : ready ? (
                <p className="muted">
                  Will log in with <code>client_id {serverClient.clientId}</code>
                  <br />
                  from <code>{serverClient.clientIdVar}</code> / <code>{serverClient.clientSecretVar}</code> in{' '}
                  <code>.env.local</code>
                </p>
              ) : (
                <p className="muted">{country.name} credentials are not usable yet — see the message below.</p>
              )}
            </div>
          </div>
        )}

        <div className="row-actions">
          {auth ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={onClear} disabled={loading}>
                Clear token
              </button>
              <button type="button" className="btn btn-secondary" onClick={login} disabled={loading || !ready}>
                {loading ? <Spinner /> : null} Get new token
              </button>
              <button type="button" className="btn btn-primary" onClick={onContinue}>
                Continue →
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={login} disabled={loading || !ready}>
              {loading ? <Spinner /> : null} {loading ? 'Authenticating…' : 'Get access token'}
            </button>
          )}
        </div>
      </div>

      {notice ? <Alert>{notice}</Alert> : null}
      {server.error ? <Alert>{server.error}</Alert> : null}
      {!server.loading && serverClient && !serverClient.ready ? <Alert>{serverClient.error}</Alert> : null}
      {failed ? <Alert>{errorMessage(failed)}</Alert> : null}

      {shown ? (
        <>
          <div className="result-head">
            <h3>Auth call</h3>
            <StatusBadge result={shown} />
          </div>
          <ResultPanels result={shown} />
        </>
      ) : null}
    </div>
  );
}
