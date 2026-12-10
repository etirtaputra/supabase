'use client';
/** A number field that keeps what is being typed ("12.") and hands up a number or null (Inbox review page). */
import React, { useState } from 'react';

export default function NumInput({ value, onChange, className, label }: { value: number | null; onChange: (n: number | null) => void; className: string; label: string }) {
  const [txt, setTxt] = useState(value == null ? '' : String(value));
  const [seen, setSeen] = useState(value);
  // A new value from above (Read again, a fix elsewhere) replaces the text;
  // the value this field itself handed up does not.
  if (seen !== value) {
    setSeen(value);
    if ((txt === '' ? null : Number(txt)) !== value) setTxt(value == null ? '' : String(value));
  }
  return (
    <input inputMode="decimal" aria-label={label} value={txt} className={`${className} tabular-nums text-right`}
      onChange={(e) => {
        const v = e.target.value.replace(/\s/g, '');
        if (!/^-?\d*\.?\d*$/.test(v)) return;
        setTxt(v);
        onChange(v === '' || v === '-' || v === '.' ? null : Number(v));
      }} />
  );
}
