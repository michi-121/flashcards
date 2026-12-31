// Settings, in the same tabs as Prep's, with a search across all of them.

import { isEnabled as autostartEnabled } from '@tauri-apps/plugin-autostart';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import Link from '@/components/Link';
import { ask } from '@/components/Dialogs';
import { Find } from '@/components/Find';
import { AiKeyPanel } from '@/components/flashcards/AiKeyPanel';
import { ClaudePanel } from '@/components/flashcards/ClaudePanel';
import { IconChevronLeft } from '@/components/flashcards/FlashcardIcons';
import { latestUpdate, onUpdate } from '@/lib/app/background';
import { ReleaseHistory, UpdateNotes } from '@/components/WhatsNew';
import { parseGroups } from '@/lib/app/changelog';
import { listen } from '@tauri-apps/api/event';
import { announceDataChange } from '@/lib/app/events';
import { eventToChord, formatHotkey, isMacPlatform } from '@/lib/app/hotkey';
import {
  appInfo,
  backupNow,
  checkUpdate,
  exportFile,
  importFile,
  openDataFolder,
  installUpdate,
  openDownloadPage,
  resumeHotkey,
  setAutostart as setLoginItem,
  stampNow,
  suspendHotkey,
  type AppInfo,
  type Settings,
  type UpdateInfo,
} from '@/lib/app/native';
import { IS_WEB } from '@/lib/app/platform';
import { fits, wordsOf } from '@/lib/app/find';
import { useSettings } from '@/lib/app/settings';
import { DESKTOP_PAGE } from '@/web/links';
import { askToKeep, storageKept } from '@/web/pwa';
import { asApiError } from '@/lib/store/errors';
import { exportAll, importAll, parseExport } from '@/lib/store/transfer';

export const DEFAULT_MODEL = 'google/gemini-3.8-flash';

/** In a browser there is no overlay. */
const TABS = (['general', 'study', 'ai', 'overlay', 'data'] as const).filter((t) => !IS_WEB || t !== 'overlay');
type Tab = 'general' | 'study' | 'ai' | 'overlay' | 'data';

/** The tab that is open, or the words that are looked for instead. */
const Shown = createContext<{ tab: Tab; words: string[] }>({ tab: 'general', words: [] });
const InSection = createContext('');

function Section({ id, tab, title, children }: { id?: string; tab: Tab; title: string; children: ReactNode }) {
  const shown = useContext(Shown);
  if (shown.words.length === 0 && shown.tab !== tab) return null;
  // While something is looked for, one without rows is hidden (app.css).
  return (
    <section className="rt-section set-section" id={id}>
      <div className="rt-label">{title}</div>
      <div className="fc-panel set-panel">
        <InSection value={`${tab} ${title}`}>{children}</InSection>
      </div>
    </section>
  );
}

/** `find`: more words it is found by. */
function Row({ label, hint, find = '', children }: { label: string; hint?: ReactNode; find?: string; children: ReactNode }) {
  const { words } = useContext(Shown);
  const section = useContext(InSection);
  if (!fits(words, section, label, typeof hint === 'string' ? hint : '', find)) return null;
  return (
    <div className="set-row">
      <div className="set-row__text">
        <div className="set-row__label">{label}</div>
        {hint && <div className="rt-small rt-ink-faint">{hint}</div>}
      </div>
      <div className="set-row__control">{children}</div>
    </div>
  );
}

/** A setting with a layout of its own, found by the words in `find`. */
function Block({ find, children }: { find: string; children: ReactNode }) {
  const { words } = useContext(Shown);
  const section = useContext(InSection);
  return fits(words, section, find) ? <div className="set-block">{children}</div> : null;
}

/** Explains its section; not there while something is looked for. */
function Foot({ children }: { children: ReactNode }) {
  return useContext(Shown).words.length > 0 ? null : <p className="rt-small rt-ink-faint set-foot">{children}</p>;
}

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={`rt-switch${on ? ' is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span className="rt-switch__knob" aria-hidden="true" />
      <span className="rt-switch__text">{on ? 'on' : 'off'}</span>
    </button>
  );
}

function NumberField({ value, min, max, label, onChange }: { value: number; min: number; max: number; label: string; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <input
      className="rt-input set-num"
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      max={max}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const typed = draft.trim() === '' ? NaN : Math.round(Number(draft));
        const next = Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value;
        setDraft(String(next));
        if (next !== value) onChange(next);
      }}
    />
  );
}

/** "HH:MM" from two lists, in steps of five minutes (and the minute it has). */
function TimeField({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (time: string) => void }) {
  const [hour, minute] = value.split(':');
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Array.from({ length: 24 }, (_, i) => two(i));
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => two(i * 5)), minute])].sort();
  const part = (label: string, now: string, all: string[], set: (v: string) => void) => (
    <select className="rt-input set-time" aria-label={label} value={now} disabled={disabled} onChange={(e) => set(e.target.value)}>
      {all.map((v) => (
        <option key={v} value={v}>
          {v}
        </option>
      ))}
    </select>
  );
  return (
    <div className="set-times">
      {part('Reminder hour', hour, hours, (h) => onChange(`${h}:${minute}`))}
      <span aria-hidden="true">:</span>
      {part('Reminder minute', minute, minutes, (m) => onChange(`${hour}:${m}`))}
    </div>
  );
}

function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="set-choice" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          className={`rt-btn rt-btn--sm${value === v ? ' rt-btn--primary' : ''}`}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function HotkeyRecorder({ value, onSave }: { value: string; onSave: (accelerator: string) => Promise<void> }) {
  const isMac = isMacPlatform();
  const [recording, setRecording] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLButtonElement>(null);

  async function start() {
    setError(null);
    setPreview('');
    // Release the current hotkey, or the OS swallows it before we see it.
    await suspendHotkey().catch(() => {});
    setRecording(true);
    ref.current?.focus();
  }

  async function stop(next?: string) {
    setRecording(false);
    if (!next) {
      await resumeHotkey().catch(() => {});
      return;
    }
    try {
      await onSave(next);
    } catch (err) {
      setError(asApiError(err).message);
      await resumeHotkey().catch(() => {});
    }
  }

  return (
    <div className="set-hotkey">
      <button
        ref={ref}
        type="button"
        className={`rt-btn rt-btn--sm set-hotkey__btn${recording ? ' is-recording' : ''}`}
        onClick={() => (recording ? void stop() : void start())}
        onBlur={() => recording && void stop()}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') return void stop();
          const chord = eventToChord(e.nativeEvent, isMac);
          setPreview(chord.accelerator);
          if (chord.complete) {
            if (!chord.hasModifier) {
              setError('Add Ctrl, Alt, Shift or ⌘ — a single key would fire while you type.');
              return;
            }
            void stop(chord.accelerator);
          }
        }}
      >
        {recording ? (preview ? formatHotkey(preview, isMac) : 'press keys…') : formatHotkey(value, isMac)}
      </button>
      {recording && <span className="rt-small rt-ink-faint">Esc cancels</span>}
      {error && <div className="rt-small rt-rust">{error}</div>}
    </div>
  );
}

export function SettingsScreen() {
  const { settings, save } = useSettings();
  const location = useLocation();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(latestUpdate());
  const [checking, setChecking] = useState(false);
  /** While an update downloads: percent, or -1 while the size is unknown. */
  const [installing, setInstalling] = useState<number | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string; at: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [query, setQuery] = useState('');
  const loaded = settings !== null;
  /** The web version: whether the browser promised to keep the sets. */
  const [kept, setKept] = useState<boolean | null>(null);

  useEffect(() => {
    appInfo().then(setInfo).catch(() => {});
    if (IS_WEB) {
      void storageKept().then(setKept);
    }
    autostartEnabled().then(setAutostart).catch(() => setAutostart(null));
    // A check that got through (the 12-hourly one too) ends "could not reach GitHub".
    return onUpdate((u) => {
      setUpdate(u);
      setNote((n) => (n?.at === 'update' ? null : n));
    });
  }, []);
  useEffect(() => setModel(settings?.aiModel ?? ''), [settings?.aiModel]);

  // A tab, or "updates" from the app bar, which is in the first one.
  const at = location.hash.replace('#', '');
  const tab = TABS.find((t) => t === at) ?? 'general';
  const words = wordsOf(query);
  // Not again after each save.
  useEffect(() => {
    if (at === 'updates' && loaded) document.getElementById(at)?.scrollIntoView({ block: 'start' });
  }, [at, loaded]);

  if (!settings) return <main className="rt-boot"><div className="fc-skel" style={{ height: 200 }} /></main>;
  const s = settings;

  async function patch(changes: Partial<Settings>, at = 'general') {
    try {
      await save({ ...s, ...changes });
    } catch (err) {
      setNote({ kind: 'err', text: asApiError(err).message, at });
    }
  }

  function say(at: string, kind: 'ok' | 'err', text: string) {
    setNote({ at, kind, text });
  }
  /** A new try starts clean: an old error under that section goes. */
  function clearNote(at: string) {
    setNote((n) => (n?.at === at ? null : n));
  }
  const noteFor = (at: string) =>
    note?.at === at ? <div className={`rt-note rt-note--${note.kind} set-note`}>{note.text}</div> : null;

  async function doImport() {
    setBusy('import');
    try {
      const text = await importFile('json');
      if (text === null) return;
      const file = parseExport(text);
      const cards = file.sets.reduce((n, x) => n + x.cards.length, 0);
      const yes = await ask.confirm(
        `Add ${file.sets.length} set${file.sets.length === 1 ? '' : 's'} with ${cards} cards? Your current sets stay as they are.`,
        { ok: 'import' },
      );
      if (!yes) return;
      const res = await importAll(file);
      announceDataChange();
      say('data', 'ok', `Imported ${res.sets} sets and ${res.cards} cards (${res.withProgress} with study progress).`);
    } catch (err) {
      say('data', 'err', asApiError(err, 'Could not import that file.').message);
    } finally {
      setBusy(null);
    }
  }

  async function doExport() {
    setBusy('export');
    try {
      const data = await exportAll();
      const where = await exportFile(JSON.stringify(data, null, 1), `flashcards-${stampNow().slice(0, 8)}.json`);
      if (where) say('data', 'ok', `Saved to ${where}`);
    } catch (err) {
      say('data', 'err', asApiError(err, 'Could not export.').message);
    } finally {
      setBusy(null);
    }
  }

  async function doBackup() {
    setBusy('backup');
    try {
      const where = await backupNow(stampNow());
      say('data', 'ok', `Backup written: ${where}`);
    } catch (err) {
      say('data', 'err', asApiError(err, 'Could not write a backup.').message);
    } finally {
      setBusy(null);
    }
  }

  async function doInstall() {
    setInstalling(-1);
    clearNote('update');
    const off = await listen<number>('update-progress', (e) => setInstalling(e.payload));
    try {
      // Restarts the app when it is done, so this only returns on a failure.
      await installUpdate();
    } catch (err) {
      say('update', 'err', `${asApiError(err).message} You can still get it from the download page.`);
      setInstalling(null);
    } finally {
      off();
    }
  }

  async function doCheck() {
    setChecking(true);
    clearNote('update');
    try {
      setUpdate(await checkUpdate());
    } catch (err) {
      say('update', 'err', asApiError(err).message);
    } finally {
      setChecking(false);
    }
  }

  // Rust remembers the choice too, so it can put the login item back after
  // installing a new version removes it.
  async function toggleAutostart(on: boolean) {
    try {
      setAutostart(await setLoginItem(on));
    } catch (err) {
      say('system', 'err', asApiError(err, 'Could not change the login item.').message);
    }
  }

  const isMac = info?.platform === 'macos';

  return (
    <main className="rt-boot settings">
      <Link href="/flashcards" className="rt-backlink">
        <IconChevronLeft />
        All sets
      </Link>
      <div className="rt-pagehead fc-pagehead">
        <h1>settings</h1>
      </div>
      <div className="set-head">
        <nav className="set-tabs" aria-label="Settings">
          {TABS.map((t) => {
            const isOpen = t === tab && words.length === 0;
            return (
              <Link
                key={t}
                href={`/settings#${t}`}
                replace
                className={`set-tab${isOpen ? ' is-active' : ''}`}
                aria-current={isOpen ? 'page' : undefined}
                onClick={() => setQuery('')}
              >
                {t === 'ai' ? 'AI cards' : t}
              </Link>
            );
          })}
        </nav>
        <Find label="Find a setting" value={query} onChange={setQuery} />
      </div>
      {noteFor('general')}

      <Shown value={{ tab, words }}>
      <div key={words.length > 0 ? 'found' : tab} className={`set-body fx-page${words.length > 0 ? ' is-found' : ''}`}>

      {!IS_WEB && (
      <Section tab="overlay" title="overlay">
        <Row label="Hotkey" find="shortcut keyboard" hint="Opens the study overlay from any app. Pressing it again hides it.">
          <HotkeyRecorder value={s.hotkey} onSave={async (hotkey) => void (await save({ ...s, hotkey }))} />
        </Row>
        <Row label="Size" hint="On top of the size it takes by itself, which follows the screen it opens on.">
          <Choice
            label="Overlay size"
            value={s.overlaySize ?? 'normal'}
            onChange={(v) => patch({ overlaySize: v })}
            options={[
              ['small', 'small'],
              ['normal', 'normal'],
              ['large', 'large'],
            ]}
          />
        </Row>
        <Row label="Hide when I click away">
          <Switch label="Hide when I click away" on={s.overlayHideOnBlur} onChange={(v) => patch({ overlayHideOnBlur: v })} />
        </Row>
        <Row label="Stay on top of fullscreen apps" hint="For games and videos that pull themselves back in front.">
          <Switch label="Stay on top of fullscreen apps" on={s.overlayTopmostWatch} onChange={(v) => patch({ overlayTopmostWatch: v })} />
        </Row>
        <Foot>
          The overlay runs the same Flashcards, Write, Learn and Test as this window. Flashcards, Write and Learn share their session: what you do in one carries on in the other. A test belongs to the window it was started in. Pick its set in the overlay, above your sets, or on a set&apos;s page.
        </Foot>
      </Section>
      )}

      <Section tab="study" title="answers">
        <Row
          label="Answers with alternatives"
          hint={'For cards that list several answers with , ; or / between them, like "Reaktion, Antwort" or "gut / lecker".'}
        >
          <Choice
            label="Answers with alternatives"
            value={s.answerCheck ?? 'exact'}
            onChange={(v) => patch({ answerCheck: v })}
            options={[
              ['exact', 'exact'],
              ['easier', 'easier'],
            ]}
          />
        </Row>
        <Foot>
          <strong>Exact:</strong> every alternative has to be typed, in any order. <strong>Easier:</strong> any one of
          them is enough, and all of them still count. Both modes, in Write and Learn: case, extra spaces and sentence
          marks (. ! ? „ &quot;) don&apos;t count, nor does a space next to a dot or quote mark (&quot;z.B.&quot; is
          &quot;z. B.&quot;). Spelling, accents, hyphens, apostrophes and the space between two words do. What is in
          brackets may be left out, but if you type it, it has to be right.
        </Foot>
      </Section>

      <Section tab="study" title="reviews">
        <Row
          label="Show cards to review"
          find="due today spaced repetition"
          hint="Above your sets. Learn works out by itself when a card should come back: after 1 day, then 6, then later and later while you get it right. Off only hides the list."
        >
          <Switch label="Show cards to review" on={s.dueReviews} onChange={(v) => patch({ dueReviews: v, dueHiddenOn: '' })} />
        </Row>
      </Section>

      {!IS_WEB && (
      <Section tab="study" title="reminders">
        <Row label="Remind me" hint="One notification, if you have not studied yet that day and cards are still to learn.">
          <Switch label="Remind me" on={s.reminders} onChange={(v) => patch({ reminders: v })} />
        </Row>
        <Row label="At" find="reminder time">
          <TimeField value={s.reminderTime} disabled={!s.reminders} onChange={(reminderTime) => patch({ reminderTime })} />
        </Row>
      </Section>
      )}

      <Section tab="general" title="look">
        <Row label="Theme" find="light dark mode colour">
          <Choice
            label="Theme"
            value={s.theme}
            onChange={(v) => patch({ theme: v })}
            options={[
              ['system', 'system'],
              ['light', 'paper'],
              ['dark', 'night'],
            ]}
          />
        </Row>
        <Row label="Eye comfort" hint="Warmer colours, less blue light and softer contrast.">
          <Switch label="Eye comfort" on={s.eyeComfort} onChange={(v) => patch({ eyeComfort: v })} />
        </Row>
        <Row label="Motion" find="animations" hint="Calm keeps the flip and the marks, without celebrations or screens sliding.">
          <Choice
            label="Motion"
            value={s.motion}
            onChange={(v) => patch({ motion: v })}
            options={[
              ['full', 'full'],
              ['calm', 'calm'],
              ['off', 'off'],
            ]}
          />
        </Row>
      </Section>

      <Section tab="ai" title="AI card generator">
        {!IS_WEB && (
          <Row label="Make cards with" hint="Your own OpenRouter key, or your Claude subscription through Claude Code on this computer.">
            <Choice
              label="Make cards with"
              value={s.aiSource}
              onChange={(v) => patch({ aiSource: v }, 'ai')}
              options={[
                ['openrouter', 'OpenRouter'],
                ['claude', 'Claude Code'],
              ]}
            />
          </Row>
        )}
        {s.aiSource === 'claude' && !IS_WEB ? (
          <>
            <Block find="claude code version account sign in login api settings environment">
              <ClaudePanel />
            </Block>
            <Row label="Model" hint="Sonnet is quick and enough for most material. Opus uses more of your Claude usage.">
              <Choice
                label="Claude model"
                value={s.claudeModel}
                onChange={(v) => patch({ claudeModel: v }, 'ai')}
                options={[
                  ['sonnet', 'sonnet'],
                  ['opus', 'opus'],
                ]}
              />
            </Row>
          </>
        ) : (
        <>
        <Block find="openrouter api key balance credits">
          <AiKeyPanel model={s.aiModel} />
        </Block>
        <Row label="Model" hint="Any OpenRouter model slug that reads images and answers in JSON.">
          <form
            className="set-model"
            onSubmit={(e) => {
              e.preventDefault();
              void patch({ aiModel: model.trim() || DEFAULT_MODEL }, 'ai');
            }}
          >
            <input className="rt-input" aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} />
            <button type="submit" className="rt-btn rt-btn--sm" disabled={model.trim() === s.aiModel}>
              save
            </button>
          </form>
        </Row>
        </>
        )}
        {noteFor('ai')}
        <Foot>
          {IS_WEB ? (
            <>
              The key is kept in this browser on this device and only ever sent to openrouter.ai, straight from this
              page. Nothing else leaves this browser.
            </>
          ) : s.aiSource === 'claude' ? (
            <>
              Claude Code gets only the text and screenshots you put in the generator, no tools and none of your files.
              An OpenRouter key you saved stays stored and is not used.
            </>
          ) : (
            <>
              The key is kept in {isMac ? 'the macOS Keychain' : 'Windows Credential Manager'} and only ever sent to
              openrouter.ai. Nothing else leaves this computer.
            </>
          )}
        </Foot>
      </Section>

      <Section tab="data" title="data">
        <Row
          label="Import"
          hint="A Flashcards export file. Adds the sets; nothing is overwritten."
        >
          <button type="button" className="rt-btn rt-btn--sm" disabled={busy !== null} onClick={doImport}>
            {busy === 'import' ? 'importing…' : 'import file…'}
          </button>
        </Row>
        <Row label="Export" hint="Every set, card and its study progress, as one JSON file.">
          <button type="button" className="rt-btn rt-btn--sm" disabled={busy !== null} onClick={doExport}>
            {busy === 'export' ? 'exporting…' : 'export…'}
          </button>
        </Row>
        {IS_WEB ? (
          <>
            <Row
              label="Where your sets are"
              hint={
                <>
                  In this browser on this device. Not on a server, not in
                  the desktop app, not on your other devices. Clearing this site&apos;s data deletes them: export now
                  and then to keep a copy.
                </>
              }
            >
              <span className={`rt-chip${kept ? ' rt-chip--ok' : ''}`}>{kept ? 'kept' : 'may be cleared'}</span>
            </Row>
            {!kept && (
              <Row
                label="Keep them safe from clean-up"
                hint="Asks the browser not to clear the sets when space runs low. Some browsers decide by themselves; installing the app (Add to Home Screen) helps."
              >
                <button
                  type="button"
                  className="rt-btn rt-btn--sm"
                  onClick={() =>
                    void askToKeep().then((yes) => {
                      setKept(yes);
                      if (!yes) say('data', 'err', 'The browser did not promise to keep them. Export a copy now and then.');
                    })
                  }
                >
                  ask the browser
                </button>
              </Row>
            )}
          </>
        ) : (
        <>
        <Row label="Daily backup" hint="A copy of the database once a day, in the app's backups folder.">
          <Switch label="Daily backup" on={s.autoBackup} onChange={(v) => patch({ autoBackup: v })} />
        </Row>
        <Row label="Backups to keep">
          <NumberField label="Backups to keep" value={s.backupsKept} min={1} max={90} onChange={(n) => patch({ backupsKept: n })} />
        </Row>
        <Row label="Back up now">
          <button type="button" className="rt-btn rt-btn--sm" disabled={busy !== null} onClick={doBackup}>
            {busy === 'backup' ? 'saving…' : 'back up'}
          </button>
        </Row>
        <Row label="Data folder" hint={<span className="rt-mono set-path">{info?.dataDir}</span>}>
          <button type="button" className="rt-btn rt-btn--sm" onClick={() => void openDataFolder()}>
            open
          </button>
        </Row>
        </>
        )}
        {noteFor('data')}
      </Section>

      {IS_WEB ? (
        <Section id="updates" tab="general" title="about">
          <Row
            label={`Version ${info?.version ?? ''}, web`}
            hint="Updates by itself: the newest version loads the next time you open it."
          >
            <span className="rt-chip">web</span>
          </Row>
          <Row
            label="The desktop app"
            hint="Windows and macOS, with the hotkey overlay, reminders and daily backups. A separate app with its own sets: move them with export and import."
          >
            <a className="rt-btn rt-btn--sm" href={DESKTOP_PAGE}>
              get it
            </a>
          </Row>
          <Block find="release history changelog what's new older versions">
            <ReleaseHistory version={info?.version ?? ''} />
          </Block>
        </Section>
      ) : (
      <Section id="updates" tab="general" title="system">
        <Row label="Start with the computer" find="autostart login" hint="Starts quietly in the tray, so the hotkey always works.">
          <Switch label="Start with the computer" on={autostart === true} disabled={autostart === null} onChange={toggleAutostart} />
        </Row>
        <Row label="Check for updates" hint="Asks GitHub for the newest version twice a day. Nothing is downloaded until you press install.">
          <Switch label="Check for updates" on={s.checkUpdates} onChange={(v) => patch({ checkUpdates: v })} />
        </Row>
        <Row
          label={`Version ${info?.version ?? ''}`}
          find="update install download"
          hint={
            update
              ? update.newer
                ? `Version ${update.latest} is available.`
                : 'You have the newest version.'
              : 'Not checked yet.'
          }
        >
          <div className="rt-btnrow">
            <button type="button" className="rt-btn rt-btn--sm" disabled={checking} onClick={doCheck}>
              {checking ? 'checking…' : 'check now'}
            </button>
            {update?.newer && (
              <>
                <button
                  type="button"
                  className="rt-btn rt-btn--sm rt-btn--primary"
                  disabled={installing !== null}
                  onClick={() => void doInstall()}
                >
                  {installing === null
                    ? `install ${update.latest}`
                    : installing < 0
                      ? 'downloading…'
                      : installing >= 100
                        ? 'installing…'
                        : `downloading ${installing}%`}
                </button>
                <button
                  type="button"
                  className="rt-linkbtn"
                  title="The release page on GitHub, to download the installer yourself"
                  onClick={() => void openDownloadPage()}
                >
                  download page
                </button>
              </>
            )}
          </div>
        </Row>
        {update?.newer && update.missed.some((m) => parseGroups(m.notes).length > 0) && (
          <div className="fc-news fc-news--update">
            <UpdateNotes missed={update.missed} current={update.current} />
            <p className="rt-small rt-ink-faint fc-news__foot">
              Installing downloads it from GitHub, checks it is signed by Flashcards, installs it and restarts the app.
              Your sets and progress stay.
            </p>
          </div>
        )}
        {noteFor('update')}
        <Block find="release history changelog what's new older versions">
          <ReleaseHistory version={info?.version ?? ''} />
        </Block>
        {noteFor('system')}
      </Section>
      )}
      </div>
      </Shown>
      <p className="rt-empty set-none" role="status">
        No setting found for “{query.trim()}”.
      </p>
      {import.meta.env.DEV && (
        <p className="rt-small" style={{ marginTop: 24 }}>
          <Link href="/dev/motion">Motion lab</Link> (development build only)
        </p>
      )}
    </main>
  );
}
