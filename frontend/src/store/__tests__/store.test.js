import { store } from '../index';
import adminReducer from '../adminReducer';

test('the store exposes exactly the five slices', () => {
  expect(Object.keys(store.getState()).sort())
    .toEqual(['admin', 'applications', 'auth', 'projects', 'users']);
});

test('admin slice starts from the admin reducer initial state', () => {
  expect(store.getState().admin).toEqual(adminReducer(undefined, { type: '@@INIT' }));
});
