/** The people, work and numbers drawn in design/v2.html, served to the landing so the two can be compared. */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const colours = ['#c9a27e', '#8fa6a0', '#d98b6a', '#9c93b8', '#a8b36b', '#7f9cc0'];

/** A flat picture per name: the mockup's remote photos and the landing's media show the same colour. */
function picture(name: string) {
  const colour = colours[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % colours.length];
  return {
    contentType: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="420"><rect width="700" height="420" fill="${colour}"/></svg>`,
  };
}

const media = (name: string) => `/api/public/e2e-media/${name}`;

const people = [
  ['maria', 'Μαρία Κ.', 'Product designer', 'Αθήνα', 35, 'brand7', '44'],
  ['giorgos', 'Γιώργος Α.', 'Full-stack', 'Θεσσαλονίκη', 40, 'code21', '32'],
] as const;

const works = [
  ['Ελένη Λ.', 'Φωτογραφία', ['Lightroom', 'Product'], 'arch3', '68'],
  ['Νίκος Π.', 'Backend', ['Python', 'FastAPI'], 'desk9', '75'],
  ['Σοφία Μ.', 'Branding', ['Logo', 'Identity'], 'paper5', '12'],
  ['Δημήτρης Ρ.', 'Mobile', ['React Native'], 'sea2', '9'],
] as const;

const categories = ['Web development', 'Branding', 'AI & automation', 'Μετάφραση'];

const answers: Record<string, unknown> = {
  freelancers: {
    items: people.map(([username, displayName, title, city, hourlyRate, cover, avatar]) => ({
      username,
      displayName,
      title,
      city,
      hourlyRate,
      skills: [],
      categories: [],
      averageRating: 4.9,
      reviewCount: 60,
      avatarUrl: media(avatar),
      coverImageUrl: media(cover),
    })),
    page: 0,
    size: 8,
    total: people.length,
    totalPages: 1,
  },
  'portfolio/recent': works.map(([freelancerName, freelancerTitle, tags, image, avatar], i) => ({
    id: i + 1,
    title: freelancerTitle,
    description: null,
    imageUrl: media(image),
    tags,
    createdAt: '2026-11-01T10:00:00Z',
    freelancerUsername: `work${i}`,
    freelancerName,
    freelancerTitle,
    freelancerAvatarUrl: media(avatar),
  })),
  'reviews/recent': [],
  categories: categories.map((name, i) => ({ id: i + 1, slug: `c${i}`, name, freelancerCount: 1 })),
  stats: { freelancers: 2, completedProjects: 0, reviews: 120, averageRating: 4.9 },
};

export async function serveV2Data(page: Page): Promise<void> {
  await page.route('**/api/public/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/public/', '');
    if (path.startsWith('e2e-media/')) return route.fulfill(picture(path.split('/')[1]));
    return path in answers ? route.fulfill({ json: answers[path] }) : route.fulfill({ status: 404, json: {} });
  });
}

/** design/v2.html asks the network for photos and fonts: answer both locally, with the app's own font files. */
export async function serveV2Assets(page: Page): Promise<void> {
  const fonts = ['Commissioner', 'Inter']
    .map((family) => {
      const dir = `node_modules/@fontsource-variable/${family.toLowerCase()}`;
      return readFileSync(`${dir}/wght.css`, 'utf8')
        .replaceAll(`'${family} Variable'`, `'${family}'`)
        .replace(
          /url\(\.\/files\/([^)]+)\)/g,
          (_, file) => `url(data:font/woff2;base64,${readFileSync(`${dir}/files/${file}`, 'base64')})`,
        );
    })
    .join('\n');
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: fonts }),
  );
  await page.route(/https:\/\/(picsum\.photos|randomuser\.me)\//, (route) => {
    const parts = new URL(route.request().url()).pathname.split('/');
    // /seed/<name>/700/420 and /api/portraits/<sex>/<n>.jpg
    return route.fulfill(picture(parts[1] === 'seed' ? parts[2] : parts[4].replace('.jpg', '')));
  });
}
