import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Feedback } from '../Feedback';

describe('Feedback', () => {
  it('announces a success politely', () => {
    render(<Feedback message={{ tone: 'success', text: 'Έγινε' }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Έγινε');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('announces a failure as an alert', () => {
    render(<Feedback message={{ tone: 'error', text: 'Απέτυχε' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Απέτυχε');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders nothing without a message', () => {
    const { container } = render(<Feedback message={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
