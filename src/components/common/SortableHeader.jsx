import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

export const SortableHeader = ({ label, sortKey, sortConfig, handleSort, alignRight = false, className = '' }) => {
  const isSorted = sortConfig?.key === sortKey;
  const ariaSort = !isSorted ? 'none' : sortConfig.direction === 'asc' ? 'ascending' : 'descending';

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`px-4 py-4 font-medium whitespace-nowrap hover:bg-slate-50 transition-colors group select-none ${alignRight ? 'text-right' : 'text-left'} ${className}`}
    >
      <button
        type="button"
        onClick={() => handleSort(sortKey)}
        className={`w-full flex items-center gap-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-[var(--theme-main)] rounded ${alignRight ? 'justify-end' : ''}`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className="text-slate-300 group-hover:text-indigo-500 transition-colors">
          {isSorted ? (
            sortConfig.direction === 'asc' ? (
              <ArrowUp aria-hidden="true" className="w-3 h-3" />
            ) : (
              <ArrowDown aria-hidden="true" className="w-3 h-3" />
            )
          ) : (
            <ArrowUpDown aria-hidden="true" className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
          )}
        </span>
      </button>
    </th>
  );
};

export default SortableHeader;
