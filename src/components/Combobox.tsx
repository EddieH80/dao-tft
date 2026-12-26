"use client";

import { useMemo, useState } from "react";

export interface ComboOption {
  value: string;
  label: string;
}

/**
 * A text box that searches a list as you type, with the full list a click away (focus, or the arrow keys).
 * The first option is always "none" (`emptyLabel`), which clears the choice. Used for opponents' comps and
 * the galaxy.
 */
export function Combobox({
  id,
  options: all,
  value,
  onChange,
  emptyLabel,
  dropUp = false,
  className = "",
}: {
  id: string;
  /** In display order. */
  options: readonly ComboOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  emptyLabel: string;
  /** Open the list upward on wide screens, for a box near the bottom of the screen. */
  dropUp?: boolean;
  /** Width and layout for the wrapper. */
  className?: string;
}) {
  // While the box has focus this holds its text; otherwise it shows the chosen option.
  const [query, setQuery] = useState<string | null>(null);
  // The list stays unfiltered until something is typed, so focusing shows every option.
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(0);
  const open = query !== null;
  const labels = useMemo(() => new Map(all.map((o) => [o.value, o.label])), [all]);
  const name = value ? (labels.get(value) ?? "") : "";

  // Names that start with the search come first, then any that contain it.
  const options = useMemo(() => {
    const q = typed ? (query ?? "").trim().toLowerCase() : "";
    if (!q) return [null, ...all.map((o) => o.value)];
    const starts = all.filter((o) => o.label.toLowerCase().startsWith(q));
    const contains = all.filter((o) => !o.label.toLowerCase().startsWith(q) && o.label.toLowerCase().includes(q));
    return [...starts, ...contains].map((o) => o.value);
  }, [all, query, typed]);

  const choose = (next: string | null) => {
    onChange(next);
    setQuery(null);
  };

  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;

  return (
    <div className={`relative min-w-0 ${className}`}>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options.length ? optionId(active) : undefined}
        autoComplete="off"
        value={query ?? name}
        placeholder={emptyLabel}
        onFocus={(e) => {
          setQuery(name);
          setTyped(false);
          setActive(0);
          // Keep the chosen name visible but selected, so typing replaces it.
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setTyped(true);
          setActive(0);
        }}
        onBlur={() => {
          // Clearing the box marks the opponent unknown; a half-typed search is dropped.
          if (typed && query?.trim() === "") choose(null);
          else setQuery(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
              setQuery(name);
              setTyped(false);
            }
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => (options.length ? (i + step + options.length) % options.length : 0));
          } else if (e.key === "Enter" && open && options.length) {
            e.preventDefault();
            choose(options[active]);
          } else if (e.key === "Escape" && open) {
            // Closes the list only; a second Esc collapses the window.
            e.stopPropagation();
            setQuery(null);
          }
        }}
        className={`w-full rounded-md border bg-ink px-2 py-1.5 text-sm placeholder:text-muted ${
          value ? "border-gold/60 text-gold-bright" : "border-line"
        }`}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          // Keep focus in the box while clicking an option.
          onMouseDown={(e) => e.preventDefault()}
          className={`absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-line bg-panel-2 py-1 text-sm shadow-lg shadow-black/40 ${dropUp ? "sm:bottom-full sm:mt-0 sm:mb-1" : ""}`}
        >
          {options.map((option, i) => (
            <li
              key={option ?? "none"}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(option)}
              className={`cursor-pointer px-2 py-1 ${i === active ? "bg-gold/20 text-gold-bright" : ""} ${
                option === value ? "font-semibold text-gold" : option ? "" : "text-muted"
              }`}
            >
              {option ? labels.get(option) : emptyLabel}
            </li>
          ))}
          {!options.length && <li className="px-2 py-1 text-muted">No match.</li>}
        </ul>
      )}
    </div>
  );
}
