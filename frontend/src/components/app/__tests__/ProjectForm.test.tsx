import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@/api/appTypes';
import el from '@/i18n/el';

const updateProject = vi.fn();
vi.mock('@/api/app', async (orig) => ({
  ...(await orig<object>()),
  updateProject: (...a: unknown[]) => updateProject(...a),
}));

import { ProjectForm } from '../ProjectForm';

const underWay: Project = {
  id: 9,
  title: 'Ιστοσελίδα',
  description: 'Κατάλογος προϊόντων',
  budget: 900,
  deadline: '2020-01-15',
  client_username: 'maria',
  projectStatus: 'IN_PROGRESS',
};

describe('ProjectForm deadline', () => {
  beforeEach(() => updateProject.mockReset().mockResolvedValue({}));

  it('lets the admin save work under way with a deadline that has passed, unchanged', async () => {
    render(<ProjectForm project={underWay} withImage={false} onSaved={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: el.app.save }));
    expect(updateProject).toHaveBeenCalledWith(9, expect.objectContaining({ deadline: '2020-01-15' }));
  });

  it('still refuses a past deadline that was typed in', async () => {
    render(<ProjectForm project={underWay} withImage={false} onSaved={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.clear(screen.getByLabelText(/προθεσμία/i));
    await userEvent.type(screen.getByLabelText(/προθεσμία/i), '2020-01-10');
    await userEvent.click(screen.getByRole('button', { name: el.app.save }));
    expect(updateProject).not.toHaveBeenCalled();
  });
});
