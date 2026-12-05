/**
 * Test-only API answers with 80-character unbroken strings, served through route interception
 * to prove that no layout depends on text being able to wrap at a space. Nothing here reaches
 * the application bundle or the database.
 */
import type { Page, Route } from '@playwright/test';

export type Role = 'ADMIN' | 'CLIENT' | 'FREELANCER';

const LONG_EMAIL = `${'a'.repeat(67)}@example.test`;
const TITLE = 'Τ'.repeat(80);
const TEXT = 'μ'.repeat(80);
const USER = 'u'.repeat(30);
const NOW = '2026-11-27T10:00:00';

const project = (id: number, projectStatus: string) => ({
  id,
  title: TITLE,
  description: TEXT,
  budget: 1234567,
  deadline: '2027-01-31',
  clientUsername: USER,
  client_username: USER,
  clientName: TITLE,
  clientAvatarUrl: null,
  projectStatus,
  posted_at: NOW,
  createdAt: NOW,
  imageUrl: null,
});

const statuses = ['PENDING', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'DENIED'];
const projects = statuses.map((s, i) => project(i + 1, s));

const applications = ['WAITING', 'APPROVED', 'REJECTED'].map((applicationStatus, i) => ({
  id: i + 1,
  projectTitle: TITLE,
  project_id: i + 1,
  cover_letter: TEXT,
  applicationStatus,
  freelancer: USER,
  created_at: NOW,
  cvFilePath: 'cv.pdf',
}));

const portfolio = [1, 2].map((id) => ({
  id,
  title: TITLE,
  description: TEXT,
  imageUrl: null,
  tags: [TEXT.slice(0, 30)],
  createdAt: NOW,
  freelancerUsername: USER,
  freelancerName: TITLE,
  freelancerTitle: TITLE,
  freelancerAvatarUrl: null,
}));

const card = {
  username: USER,
  displayName: TITLE,
  title: TITLE,
  city: TEXT,
  hourlyRate: 12345,
  avatarUrl: null,
  skills: [TEXT.slice(0, 30), 'React'],
  categories: [],
  averageRating: 4.5,
  reviewCount: 12,
  coverImageUrl: null,
};

const review = {
  id: 1,
  rating: 5,
  comment: TEXT,
  createdAt: NOW,
  authorName: TITLE,
  authorAvatarUrl: null,
  freelancerUsername: USER,
  freelancerName: TITLE,
  freelancerTitle: TITLE,
  freelancerAvatarUrl: null,
};

const detail = { ...card, bio: TEXT, portfolio, reviews: [review] };

const page = (items: unknown[]) => ({ items, page: 0, size: 12, total: items.length, totalPages: 1 });

const providers = [
  ['google', 'Google'],
  ['github', 'GitHub'],
  ['microsoft', 'Microsoft'],
].map(([id, name]) => ({ id, name }));

const answers: Array<[RegExp, unknown]> = [
  [/^\/api\/public\/auth\/providers$/, providers],
  [
    /^\/api\/oauth\/session$/,
    { status: 'REGISTRATION_REQUIRED', provider: 'microsoft', email: LONG_EMAIL, emailLocked: false },
  ],
  [
    /^\/api\/account\/security$/,
    {
      hasPassword: false,
      canLinkProviders: true,
      recentSignIn: false,
      identities: ['google', 'github'].map((provider) => ({
        provider,
        email: LONG_EMAIL,
        createdAt: NOW,
        lastUsedAt: NOW,
      })),
      // Sixty characters without a space, the longest name the server keeps.
      passkeys: [USER, TITLE].map((name, i) => ({
        id: i + 1,
        name: name.slice(0, 60),
        createdAt: NOW,
        lastUsedAt: i ? NOW : null,
      })),
    },
  ],
  [/^\/api\/session$/, { idleTimeoutSeconds: 1800, expiresInSeconds: 1800 }],
  [/^\/api\/session\/activity$/, { idleTimeoutSeconds: 1800, expiresInSeconds: 1800 }],
  [/^\/api\/logout$/, {}],
  [/^\/api\/public\/freelancers\/[^/]+$/, detail],
  [/^\/api\/public\/freelancers$/, page([card, { ...card, username: `${USER}2` }])],
  [/^\/api\/public\/portfolio\/recent$/, portfolio],
  [/^\/api\/public\/reviews\/recent$/, [review]],
  [/^\/api\/public\/categories$/, [{ id: 1, slug: 'dev', name: TEXT.slice(0, 40), freelancerCount: 3 }]],
  [/^\/api\/public\/stats$/, { freelancers: 12, completedProjects: 3, reviews: 4, averageRating: 4.5 }],
  [/^\/api\/public\/projects$/, page(projects)],
  [
    /^\/api\/admin\/stats$/,
    {
      totalUsers: 1234,
      clients: 600,
      freelancers: 630,
      admins: 4,
      pendingUsers: 99,
      totalProjects: 5,
      projectsByStatus: Object.fromEntries(statuses.map((s) => [s, 1])),
      reportsByStatus: { PENDING: 1 },
      openReports: 1,
      reviews: 4,
    },
  ],
  [
    /^\/api\/user\/all$/,
    [false, true].map((verified, i) => ({
      id: i + 1,
      username: USER + i,
      displayName: USER + i,
      avatarUrl: null,
      email: LONG_EMAIL,
      role: i ? 'CLIENT' : 'FREELANCER',
      verified,
    })),
  ],
  [/^\/api\/project\/client\/stats$/, { activeProjects: 1, completedProjects: 2, pendingApplications: 3 }],
  [
    /^\/api\/freelancer\/stats$/,
    {
      activeProjects: 1,
      completedProjects: 2,
      pendingApplications: 3,
      acceptedApplications: 4,
      rejectedApplications: 5,
      successRate: 0.444,
      totalEarnings: 12345678,
      averageRating: 4.5,
      reviewCount: 12,
    },
  ],
  [/^\/api\/project\/(allProjects|available|my-projects|freelancer\/my-projects)$/, projects],
  [/^\/api\/me\/(applications|project-applications)$/, applications],
  [/^\/api\/me\/client-profile$/, { username: USER, email: LONG_EMAIL, avatarUrl: null }],
  [/^\/api\/me\/profile$/, detail],
  [/^\/api\/me\/portfolio$/, portfolio],
  [
    /^\/api\/report$/,
    ['PENDING', 'RESOLVED'].map((status, i) => ({
      id: i + 1,
      projectId: 1,
      projectTitle: TITLE,
      reporterUsername: USER,
      description: TEXT,
      status,
      createdAt: NOW,
      adminResponse: i ? TEXT : null,
    })),
  ],
  [
    /^\/api\/mail$/,
    page(
      [true, false].map((sent, i) => ({
        id: i + 1,
        recipient: LONG_EMAIL,
        subject: TITLE,
        mailType: 'PASSWORD_RESET',
        sentAt: `${NOW}Z`,
        sent,
      })),
    ),
  ],
  [/^\/api\/projects\/\d+\/reviews$/, []],
  [/^\/api\/notifications\/unread-count$/, { count: 120 }],
  [/^\/api\/me\/notification-settings$/, { chatEmail: true }],
  [
    /^\/api\/notifications$/,
    [1, 2, 3, 4, 5, 6].map((id) => ({
      id,
      type: 'NEW_MESSAGE',
      params: { projectTitle: TITLE, sender: USER, projectId: '3' },
      timestamp: NOW,
      read: id > 2,
    })),
  ],
  [
    /^\/api\/conversations$/,
    [
      {
        projectId: 3,
        projectTitle: TITLE,
        projectStatus: 'IN_PROGRESS',
        counterpartUsername: USER,
        freelancerUsername: USER,
        canSend: true,
        sendBlock: null,
        lastMessage: TEXT,
        lastMessageAt: NOW,
        lastMessageSender: USER,
        unreadCount: 2,
      },
    ],
  ],
  [
    /^\/api\/chat\/\d+\/messages$/,
    Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      content: TEXT,
      sender: i % 2 ? 'e2e' : USER,
      timestamp: NOW,
      readAt: null,
    })),
  ],
  [/^\/api\/chat\/\d+\/read$/, {}],
  [/^\/api\/assistant\/conversations$/, [{ id: 'c1', title: TITLE, updatedAt: NOW }]],
  [/^\/api\/assistant\/conversations\/c1$/, { id: 'c1', title: TITLE, updatedAt: NOW, messages: [], actions: [] }],
  [/^\/assistant\//, []],
];

/** Answers every API call from the table above; an unlisted path fails the test that asked for it. */
export async function serveLongData(target: Page, unknown: string[]) {
  // The real backend would reject the unsigned token on the chat socket and end the session.
  await target.routeWebSocket(/\/api\/ws\/chat/, (ws) => {
    ws.onMessage((message) => {
      const { type } = JSON.parse(String(message));
      if (type === 'auth') ws.send(JSON.stringify({ type: 'ready' }));
      if (type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
    });
  });
  await target.route(
    (url) => /^\/(api|assistant)\//.test(url.pathname),
    (route: Route) => {
      const { pathname } = new URL(route.request().url());
      const found = answers.find(([pattern]) => pattern.test(pathname));
      if (!found) unknown.push(pathname);
      return route.fulfill({ status: found ? 200 : 404, json: found ? found[1] : {} });
    },
  );
}

/** An unsigned token the frontend can decode. It opens the role routes only while the API is intercepted. */
export function fakeToken(role: Role): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'none' })}.${part({ sub: 'e2e', role, isVerified: true, exp: 4102444800 })}.x`;
}
