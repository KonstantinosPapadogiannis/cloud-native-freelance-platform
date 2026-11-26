import type { ReactNode } from 'react';

/** The message under an invalid field. The field points to it with aria-describedby. */
export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <span id={id} className="text-sm font-normal text-red-700">
      {children}
    </span>
  );
}
