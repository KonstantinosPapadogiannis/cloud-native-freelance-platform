import { describe, expect, it } from 'vitest';
import { cvFileName, cvKind } from '../media';

describe('cvKind', () => {
  it.each([
    ['cv.pdf', 'pdf'],
    ['Βιογραφικό.DOCX', 'docx'],
    ['a.jpg', 'image'],
    ['a.JPEG', 'image'],
    ['a.png', 'image'],
    ['a.exe', null],
    ['pdf', null],
  ])('reads %s as %s', (name, kind) => expect(cvKind(name)).toBe(kind));
});

describe('cvFileName', () => {
  it('names the stored CV after its freelancer and keeps the extension', () => {
    expect(cvFileName({ freelancer: 'maria', cvFilePath: 'maria/7/ab.DOCX' })).toBe('cv-maria.docx');
  });
});
