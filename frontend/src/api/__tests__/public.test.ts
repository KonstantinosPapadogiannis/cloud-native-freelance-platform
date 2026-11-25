import { api, ApiError } from '../client';

// setupTests.js mocks axios globally; the client needs the real library.
vi.unmock('axios');
import { cleanParams, getFreelancer, getFreelancers, mediaUrl } from '../public';

afterEach(() => vi.restoreAllMocks());

test('getFreelancers drops empty params and keeps special characters for axios to encode', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [] } });
  await getFreelancers({ q: ' R&D #1 ', category: '', city: undefined, page: 0, size: 12 });
  expect(get).toHaveBeenCalledWith('/api/public/freelancers', { params: { q: 'R&D #1', page: 0, size: 12 } });
});

test('cleanParams keeps greek text intact', () => {
  expect(cleanParams({ q: 'μετάφραση', city: '  ' })).toEqual({ q: 'μετάφραση' });
});

test('getFreelancer encodes the username in the path', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: {} });
  await getFreelancer('a/b c');
  expect(get).toHaveBeenCalledWith('/api/public/freelancers/a%2Fb%20c');
});

test('a 404 surfaces as ApiError with status 404', async () => {
  vi.spyOn(api, 'get').mockRejectedValue(new ApiError('x', 404, 'NOT_FOUND', null));
  await expect(getFreelancer('nobody')).rejects.toMatchObject({ status: 404 });
});

test('mediaUrl returns null for missing paths', () => {
  expect(mediaUrl(null)).toBeNull();
  expect(mediaUrl('/api/public/media/img-1.jpg')).toBe('/api/public/media/img-1.jpg');
});
