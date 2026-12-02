import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import el from '@/i18n/el';
import { ToolChip } from '../ToolChip';

const chip = (summary: string) =>
  render(
    <ul>
      <ToolChip
        tool={{ id: 't', name: 'set_user_approval', title: 'Έγκριση χρήστη', status: 'ok', summary, entities: [] }}
      />
    </ul>,
  );

describe('ToolChip', () => {
  it('shows a summary written for people', () => {
    chip('Δημοσιεύτηκε');
    expect(screen.getByRole('listitem')).toHaveTextContent('Έγκριση χρήστη · Δημοσιεύτηκε');
  });

  it.each(['{ "username": "maria", "approved": true }', '  [ { "id": 1 } ]', '{"username":"maria","appro…'])(
    'keeps raw data out of the line: %s',
    (summary) => {
      chip(summary);
      expect(screen.getByRole('listitem').textContent).toBe(`Έγκριση χρήστη${el.assistant.toolDone}`);
    },
  );
});
