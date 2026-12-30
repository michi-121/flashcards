import { useCallback, useEffect, useRef, useState } from 'react';

import { claudeStatus, openLink, type ClaudeStatus } from '@/lib/app/native';
import { useSettings } from '@/lib/app/settings';
import { errorMessage } from '@/lib/flashcards/client';

const INSTALL = 'https://claude.com/claude-code';

/** How Claude Code is signed in, in a few words. */
function accountText(s: ClaudeStatus): string {
  if (s.signedIn === null) return 'sign-in not known';
  if (s.authMethod === 'claude.ai') return s.plan ? `subscription (${s.plan})` : 'subscription';
  return s.authMethod === 'api_key' ? 'API key' : 'signed in';
}

/**
 * The user's own Claude Code as the card maker: whether it is on this
 * computer and signed in, and what to do if not. Checking uses no tokens.
 *
 * API settings found in the environment can cost money for each use, so the
 * user chooses whether Claude Code gets them before anything runs. Like the
 * key panel this renders inside the set editor's form, so it has none itself.
 */
export function ClaudePanel({ onReady }: { onReady?: (account: string | null) => void }) {
  const { settings, save } = useSettings();
  const [status, setStatus] = useState<ClaudeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const useEnv = settings?.useEnvSignIn ?? null;

  useEffect(() => {
    let current = true;
    setChecking(true);
    claudeStatus()
      .then((s) => {
        if (!current) return;
        setStatus(s);
        setError(null);
      })
      .catch((err: unknown) => {
        if (current) setError(errorMessage(err, 'Could not look for Claude Code.'));
      })
      .finally(() => {
        if (current) setChecking(false);
      });
    return () => {
      current = false;
    };
  }, [round, useEnv]);

  const mustChoose = status !== null && status.envNames.length > 0 && useEnv === null;
  // Not being able to ask about the sign-in doesn't count against it.
  const account =
    status !== null && status.usable && status.signedIn !== false && !mustChoose ? accountText(status) : null;

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => onReadyRef.current?.(account), [account]);

  const choose = useCallback(
    (useEnvSignIn: boolean) => {
      if (!settings) return;
      save({ ...settings, useEnvSignIn }).catch((err: unknown) => setError(errorMessage(err, 'Could not save that.')));
    },
    [settings, save],
  );

  return (
    <div className="fc-keypanel">
      <div className="fc-keypanel__head">
        <span className="fc-keypanel__title">Claude Code</span>
        <span className="rt-chip">{status === null ? '…' : (account ?? 'not ready')}</span>
      </div>

      {error && <div className="rt-note rt-note--err">{error}</div>}

      {status !== null && !status.usable && (
        <div className="rt-note rt-note--warn">
          {status.problem}{' '}
          {!status.path && (
            <button type="button" className="rt-linkbtn" onClick={() => void openLink(INSTALL).catch(() => {})}>
              how to install it
            </button>
          )}
        </div>
      )}
      {status?.usable && status.signedIn === false && (
        <div className="rt-note rt-note--warn">
          Claude Code is not signed in. Open a terminal, run “claude” and type “/login”.
        </div>
      )}

      {status !== null && status.envNames.length > 0 && (
        <>
          <p className="rt-small fc-keypanel__intro">
            This computer has API settings for Claude ({status.envNames.join(', ')}). Using them can cost money for
            each use; without them, Claude Code uses its other sign-in.
          </p>
          <div className="set-choice" role="radiogroup" aria-label="API settings on this computer">
            {([[false, 'don’t use them'], [true, 'use them']] as const).map(([value, text]) => (
              <button
                key={text}
                type="button"
                role="radio"
                aria-checked={useEnv === value}
                className={`rt-btn rt-btn--sm${useEnv === value ? ' rt-btn--primary' : ''}`}
                onClick={() => choose(value)}
              >
                {text}
              </button>
            ))}
          </div>
        </>
      )}

      {status?.usable && account !== null && (
        <div className="rt-small">
          Version {status.version}. Claude Code runs on this computer with your own sign-in; what you give it goes to
          Anthropic and counts towards your Claude usage.
        </div>
      )}

      {account === null && (status !== null || error) && (
        <div>
          <button type="button" className="rt-btn rt-btn--sm" disabled={checking} onClick={() => setRound((n) => n + 1)}>
            {checking ? 'checking…' : 'check again'}
          </button>
        </div>
      )}
    </div>
  );
}
