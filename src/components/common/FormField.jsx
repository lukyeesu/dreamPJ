import React, { useId } from 'react';

export function FormField({
  label,
  htmlFor,
  required = false,
  error,
  hint,
  className = '',
  children
}) {
  const generatedId = useId();
  const fieldId = htmlFor || generatedId;
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;

  const describedByParts = [
    hint ? hintId : null,
    error ? errorId : null
  ].filter(Boolean);
  const ariaDescribedBy = describedByParts.length > 0 ? describedByParts.join(' ') : undefined;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs sm:text-sm font-bold text-slate-700"
        >
          {label}
          {required && (
            <span aria-hidden="true" className="text-rose-600 ml-0.5">
              *
            </span>
          )}
        </label>
      )}

      {typeof children === 'function'
        ? children({
            id: fieldId,
            errorId,
            hintId,
            ariaDescribedBy,
            ariaInvalid: Boolean(error)
          })
        : children}

      {hint && (
        <p id={hintId} className="text-xs text-slate-500 leading-relaxed">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-rose-600 text-xs font-semibold leading-snug">
          {error}
        </p>
      )}
    </div>
  );
}

export default FormField;
