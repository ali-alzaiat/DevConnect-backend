import {
  activityStart,
  avatarPath,
  detectImageType,
  normalizeSkills,
  readSkills,
  toUtcDay,
} from './profile.utils';

describe('profile utils', () => {
  it('normalizes skills: trims, collapses spaces, drops blanks and duplicates', () => {
    expect(
      normalizeSkills([' TypeScript ', 'typescript', '', 'Node  JS', 'React']),
    ).toEqual(['TypeScript', 'Node JS', 'React']);
  });

  it('caps skills at 20', () => {
    const many = Array.from({ length: 30 }, (_, i) => `skill ${i}`);
    expect(normalizeSkills(many)).toHaveLength(20);
  });

  it('reads only string skills from the JSON column', () => {
    expect(readSkills(['Go', 3, null, 'Rust'])).toEqual(['Go', 'Rust']);
    expect(readSkills({ not: 'an array' })).toEqual([]);
    expect(readSkills(null)).toEqual([]);
  });

  it('detects PNG, JPEG and WebP from their first bytes', () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]);
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('WEBPVP8 '),
    ]);
    expect(detectImageType(png)).toBe('image/png');
    expect(detectImageType(jpeg)).toBe('image/jpeg');
    expect(detectImageType(webp)).toBe('image/webp');
  });

  it('rejects anything else, such as SVG or GIF', () => {
    expect(detectImageType(Buffer.from('<svg xmlns="..."></svg>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a......'))).toBeNull();
  });

  it('starts the activity window 370 days before today, at UTC midnight', () => {
    const start = activityStart(new Date('2026-12-18T15:30:00Z'));
    expect(start.toISOString()).toBe('2025-12-13T00:00:00.000Z');
    expect(toUtcDay(start)).toBe('2025-12-13');
  });

  it('builds a versioned avatar path', () => {
    expect(avatarPath(7, new Date(1000))).toBe('/v1/user/7/avatar?v=1000');
  });
});
