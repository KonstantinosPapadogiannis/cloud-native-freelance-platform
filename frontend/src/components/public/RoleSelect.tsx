import { useId } from 'react';
import { Select } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import el from '@/i18n/el';
import { authField } from '@/components/public/AuthShell';

const options = [
  ['CLIENT', el.auth.roleClient],
  ['FREELANCER', el.auth.roleFreelancer],
] as const;

/** Account type as a dropdown that looks like the other sign-up fields, open list included. */
export function RoleSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        {el.auth.role}
      </label>
      <Select.Root value={value} onValueChange={onChange}>
        <Select.Trigger id={id} className={`${authField} group flex cursor-pointer items-center justify-between gap-3 text-left`}>
          <Select.Value />
          <Select.Icon asChild>
            <ChevronDown className="size-5 text-ink-3 transition-transform group-data-[state=open]:rotate-180" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            position="popper"
            sideOffset={8}
            className="z-50 w-[var(--radix-select-trigger-width)] rounded-[28px] bg-surface p-1.5 shadow-float ring-1 ring-ink/10"
          >
            <Select.Viewport className="grid gap-1">
              {options.map(([option, name]) => (
                <Select.Item
                  key={option}
                  value={option}
                  className="flex h-11 cursor-pointer select-none items-center justify-between gap-3 rounded-full px-4 text-base text-ink outline-none data-[highlighted]:bg-bg data-[state=checked]:font-semibold"
                >
                  <Select.ItemText>{name}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check aria-hidden="true" className="size-4" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
