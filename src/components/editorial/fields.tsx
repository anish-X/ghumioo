"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { type EditorialTarget } from "@/features/editorial/contract";
import { fieldsFor } from "@/features/editorial/fields";

export function EditorialFields({ target, initial }: { target: EditorialTarget; initial: Record<string, string> }) {
  const [values, setValues] = useState(initial);
  return <div className="grid gap-4 sm:grid-cols-2">
    {fieldsFor(target).map(({ name, label, max, multiline, optional, options }) => {
      const props = {
        name, value: values[name] ?? "", required: !optional,
        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
          setValues(current => ({ ...current, [name]: event.target.value })),
      };
      return <label key={name} className={`block min-w-0 space-y-1.5 text-label font-semibold ${multiline ? "sm:col-span-2" : ""}`}>
        <span>{label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</span>
        {options ? <select {...props} className="form-control h-control w-full">
          {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select> : multiline ? <textarea {...props} maxLength={max} rows={3} className="form-control block w-full p-3" />
          : <Input {...props} maxLength={max} />}
      </label>;
    })}
  </div>;
}
