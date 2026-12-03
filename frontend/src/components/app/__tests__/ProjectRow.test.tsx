import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Project } from '@/api/appTypes';
import { ProjectRow } from '../ProjectRow';

vi.unmock('react-router-dom');

const project: Project = {
  id: 7,
  title: 'Ηλεκτρονικό κατάστημα για εργαστήριο κεραμικής στη Θεσσαλονίκη',
  description: 'Κατάλογος με 60 προϊόντα, πληρωμή με κάρτα και αποστολή με courier.',
  budget: 1800,
  deadline: '2027-04-15',
  client_username: 'maria',
  projectStatus: 'APPROVED',
};

describe('ProjectRow', () => {
  it('titleIsBalanced', () => {
    render(
      <MemoryRouter>
        <ProjectRow project={project} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 3, name: project.title })).toHaveClass('text-balance');
  });
});
