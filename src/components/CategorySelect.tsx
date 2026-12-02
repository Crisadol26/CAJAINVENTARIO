import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';

interface CategorySelectProps {
  value: string;
  options: string[];
  onChange: (nextCategory: string) => void;
  onAddCustomCategory: (newCategory: string) => Promise<void> | void;
  compact?: boolean;
  ariaLabel?: string;
}

const ADD_NEW_SENTINEL = '__ADD_NEW_CATEGORY__';

export const CategorySelect: React.FC<CategorySelectProps> = ({
  value,
  options,
  onChange,
  onAddCustomCategory,
  compact = false,
  ariaLabel = 'Categoría del producto',
}) => {
  const [addingNew, setAddingNew] = useState(false);
  const [draftCategory, setDraftCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (addingNew) {
      inputRef.current?.focus();
    }
  }, [addingNew]);

  const confirmAdd = async () => {
    const clean = draftCategory.trim();
    if (clean.length < 2) return;
    setSaving(true);
    try {
      await onAddCustomCategory(clean);
      onChange(clean);
      setDraftCategory('');
      setAddingNew(false);
    } finally {
      setSaving(false);
    }
  };

  if (addingNew) {
    return (
      <div className="flex items-center gap-1">
        <input
          ref={inputRef}
          type="text"
          value={draftCategory}
          onChange={(e) => setDraftCategory(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void confirmAdd();
            } else if (e.key === 'Escape') {
              setAddingNew(false);
              setDraftCategory('');
            }
          }}
          placeholder="Nueva categoría..."
          aria-label="Nombre de la nueva categoría"
          className={`w-full min-w-0 border border-[#0F766E] rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0F766E] ${
            compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-2 text-sm'
          }`}
        />
        <button
          type="button"
          disabled={saving || draftCategory.trim().length < 2}
          onClick={() => void confirmAdd()}
          title="Guardar categoría"
          aria-label="Guardar categoría"
          className={`shrink-0 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-40 text-white rounded-lg transition-colors cursor-pointer ${
            compact ? 'p-1' : 'p-2'
          }`}
        >
          <Check className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </button>
        <button
          type="button"
          onClick={() => {
            setAddingNew(false);
            setDraftCategory('');
          }}
          title="Cancelar"
          aria-label="Cancelar nueva categoría"
          className={`shrink-0 bg-white border border-slate-300 hover:bg-slate-50 text-slate-600 rounded-lg transition-colors cursor-pointer ${
            compact ? 'p-1' : 'p-2'
          }`}
        >
          <X className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </button>
      </div>
    );
  }

  // Ensure current value is always represented in options
  const effectiveOptions =
    value && !options.some((o) => o.toLowerCase() === value.toLowerCase())
      ? [value, ...options]
      : options;

  return (
    <select
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => {
        if (e.target.value === ADD_NEW_SENTINEL) {
          setAddingNew(true);
          setDraftCategory('');
        } else {
          onChange(e.target.value);
        }
      }}
      className={`w-full border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] ${
        compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-2 text-sm'
      }`}
    >
      {effectiveOptions.map((cat) => (
        <option key={cat} value={cat}>
          {cat}
        </option>
      ))}
      <option value={ADD_NEW_SENTINEL}>+ Agregar nueva categoría...</option>
    </select>
  );
};
