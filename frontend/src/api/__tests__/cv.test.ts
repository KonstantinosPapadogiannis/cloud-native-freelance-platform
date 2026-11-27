import { afterEach, describe, expect, it, vi } from 'vitest';

vi.unmock('axios');

import { fetchCv, saveFile } from '../app';
import { api } from '../client';

afterEach(() => vi.restoreAllMocks());

describe('CV download', () => {
  it('fetches the file of one application as bytes', async () => {
    const blob = new Blob(['x']);
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob });
    await expect(fetchCv(4)).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith('/api/application/4/download-cv', { responseType: 'blob' });
  });

  it('saves a file under the given name and releases its address', () => {
    URL.createObjectURL = vi.fn(() => 'blob:cv');
    URL.revokeObjectURL = vi.fn();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(`${this.download} ${this.href}`);
    });
    saveFile(new Blob(['x']), 'cv-maria.pdf');
    expect(saved).toEqual(['cv-maria.pdf blob:cv']);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cv');
  });
});
