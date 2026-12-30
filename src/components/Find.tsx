// A field to find something by what is typed. Escape empties it.

import { IconClose, IconSearch } from './flashcards/FlashcardIcons';

export function Find({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  return (
    <div className="fi" role="search">
      <IconSearch />
      <input
        className="rt-input fi__input"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
        }}
      />
      {value !== '' && (
        <button type="button" className="fi__clear" aria-label="Clear" title="Clear (Esc)" onClick={() => onChange('')}>
          <IconClose size={14} />
        </button>
      )}
    </div>
  );
}
