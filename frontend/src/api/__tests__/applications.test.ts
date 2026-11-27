import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('axios');

import { applyToProject } from '../app';
import { api } from '../client';

describe('applyToProject', () => {
  const post = vi.spyOn(api, 'post');
  beforeEach(() => post.mockReset().mockResolvedValue({ data: {} }));

  it('sends JSON without a CV', async () => {
    await applyToProject(7, 'Hi');
    expect(post).toHaveBeenCalledWith('/api/projects/7/applications', { coverLetter: 'Hi' });
  });

  it('sends the cover letter and the CV as multipart and reports progress', async () => {
    const cv = new File(['%PDF'], 'cv.pdf');
    const progress = vi.fn();
    await applyToProject(7, 'Hi', cv, progress);
    const [url, body, config] = post.mock.calls[0] as [string, FormData, Parameters<typeof api.post>[2]];
    expect(url).toBe('/api/projects/7/applications');
    expect(body.get('coverLetter')).toBe('Hi');
    expect(body.get('cv')).toBe(cv);
    expect(config?.headers).toEqual({ 'Content-Type': 'multipart/form-data' });
    config?.onUploadProgress?.({ loaded: 1, total: 4, bytes: 1, lengthComputable: true });
    expect(progress).toHaveBeenCalledWith(25);
  });
});
