import { useId, useSyncExternalStore } from 'react';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getTheme, setTheme, subscribeTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const options = [
  { value: 'system', Icon: MonitorIcon },
  { value: 'light', Icon: SunIcon },
  { value: 'dark', Icon: MoonIcon },
] as const;

/** Three-way theme choice. Native radios, so arrow keys and screen readers work as usual. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const name = useId();
  return (
    <fieldset className={cn('flex w-fit shrink-0 rounded-full bg-surface p-1 shadow-hairline', className)}>
      <legend className="sr-only">{el.theme.label}</legend>
      {options.map(({ value, Icon }) => (
        <label
          key={value}
          title={el.theme[value]}
          className="relative flex size-8 cursor-pointer items-center justify-center rounded-full text-ink-2 hover:text-ink has-checked:bg-solid has-checked:text-on-solid has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-bg"
        >
          <input
            type="radio"
            name={name}
            className="absolute inset-0 cursor-pointer appearance-none rounded-full"
            checked={theme === value}
            onChange={() => setTheme(value)}
            aria-label={el.theme[value]}
          />
          <Icon aria-hidden="true" className="pointer-events-none size-4" />
        </label>
      ))}
    </fieldset>
  );
}
