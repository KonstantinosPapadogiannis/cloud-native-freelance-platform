import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { authField } from './AuthShell';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & { toggleLabel: string };

/** A password field with a button that shows what was typed. Hidden until asked. */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput(
  { toggleLabel, ...input },
  ref,
) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOffIcon : EyeIcon;
  return (
    <div className="relative">
      <input
        {...input}
        ref={ref}
        type={shown ? 'text' : 'password'}
        // A revealed password is plain text to the browser: keep keyboards and spell checkers off it.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${authField} pr-14 [&::-ms-reveal]:hidden`}
      />
      <button
        type="button"
        aria-label={toggleLabel}
        aria-pressed={shown}
        aria-controls={input.id}
        onClick={() => setShown(!shown)}
        className="absolute right-0.5 top-0.5 grid size-11 place-items-center rounded-full text-ink-2 outline-none hover:text-ink focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <Icon aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
});
