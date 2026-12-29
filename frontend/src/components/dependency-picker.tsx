import { Plus, X } from "lucide-react";

import { Select } from "@/components/ui/select";

export type DependencyOption = { id: string; title: string };

type DependencyPickerProps = {
  disabled?: boolean;
  id: string;
  label: string;
  onChange: (ids: string[]) => void;
  /** Tasks that can be chosen; must already exclude those creating a loop. */
  options: DependencyOption[];
  value: string[];
};

export function DependencyPicker({
  disabled = false,
  id,
  label,
  onChange,
  options,
  value,
}: DependencyPickerProps) {
  const titles = new Map(options.map((option) => [option.id, option.title]));
  const available = options.filter((option) => !value.includes(option.id));

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((dependencyId) => {
            const title = titles.get(dependencyId) ?? "Tâche indisponible";
            return (
              <li
                className="bg-surface-sunken flex max-w-full items-center gap-1 rounded-md border py-1 pr-1 pl-2 text-sm"
                key={dependencyId}
              >
                <span className="truncate">{title}</span>
                <button
                  aria-label={`Retirer le prérequis ${title}`}
                  className="text-muted-foreground hover:bg-accent hover:text-foreground shrink-0 cursor-pointer rounded-sm p-1"
                  disabled={disabled}
                  onClick={() => {
                    onChange(value.filter((item) => item !== dependencyId));
                  }}
                  type="button"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="relative">
        <Plus
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Select
          className="pl-9"
          disabled={disabled || available.length === 0}
          id={id}
          onChange={(event) => {
            if (event.target.value) onChange([...value, event.target.value]);
          }}
          value=""
        >
          <option value="">
            {available.length === 0
              ? "Aucune autre tâche disponible"
              : "Ajouter une tâche à terminer avant"}
          </option>
          {available.map((option) => (
            <option key={option.id} value={option.id}>
              {option.title}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
