import { render, screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';

test('buttons are pills by default', () => {
  render(<Button>Σύνδεση</Button>);
  expect(screen.getByRole('button', { name: 'Σύνδεση' })).toHaveClass('rounded-full', 'h-12');
});

test('brand variant uses the v2 accent with dark text', () => {
  render(<Button variant="brand">Ξεκίνα</Button>);
  expect(screen.getByRole('button')).toHaveClass('bg-brand', 'text-brand-foreground');
});

test('asChild renders the child element', () => {
  render(
    <Button asChild>
      <a href="/register">Εγγραφή</a>
    </Button>,
  );
  expect(screen.getByRole('link', { name: 'Εγγραφή' })).toHaveClass('rounded-full');
});
