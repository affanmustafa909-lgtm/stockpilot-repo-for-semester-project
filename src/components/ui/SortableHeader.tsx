import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

interface SortableHeaderProps<T extends string> {
  label: string;
  field: T;
  currentSortBy: T;
  currentSortOrder: 'asc' | 'desc';
  onSort: (field: T) => void;
  align?: 'left' | 'right' | 'center';
}

export function SortableHeader<T extends string>({
  label,
  field,
  currentSortBy,
  currentSortOrder,
  onSort,
  align = 'left',
}: SortableHeaderProps<T>) {
  const isActive = currentSortBy === field;
  const justifyClass =
    align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start';

  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={`inline-flex w-full items-center gap-1 text-xs font-semibold uppercase tracking-wider transition-colors hover:text-slate-900 ${justifyClass} ${
        isActive ? 'text-slate-900' : 'text-slate-500'
      }`}
    >
      <span>{label}</span>
      {isActive ? (
        currentSortOrder === 'asc' ? (
          <ArrowUp className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        ) : (
          <ArrowDown className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        )
      ) : (
        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" />
      )}
    </button>
  );
}
