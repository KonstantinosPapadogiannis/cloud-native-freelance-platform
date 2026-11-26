import { Component, type ReactNode } from 'react';
import el from '@/i18n/el';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';

interface Props {
  children: ReactNode;
  className?: string;
  /** For floating parts that can be closed without reloading the page. */
  onClose?: () => void;
}

/** Catches render errors, including a lazy chunk that failed to load, and offers a page reload. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { children, className, onClose } = this.props;
    if (!this.state.failed) return children;
    return (
      // v2 root: the legacy index.css zeroes padding and margin outside one.
      <div data-ui="v2" className={className ?? 'p-4 md:p-10'}>
        <StateBlock
          kind="error"
          text={el.states.crashText}
          className="shadow-hairline"
          action={
            <div className="flex flex-wrap gap-3">
              <Button size="sm" onClick={() => window.location.reload()}>
                {el.states.reload}
              </Button>
              {onClose && (
                <Button variant="ghost" size="sm" onClick={onClose}>
                  {el.assistant.close}
                </Button>
              )}
            </div>
          }
        />
      </div>
    );
  }
}
