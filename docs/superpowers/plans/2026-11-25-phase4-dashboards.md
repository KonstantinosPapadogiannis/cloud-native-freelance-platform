# Phase 4: role dashboards in the v2 design

**Goal:** Rebuild the freelancer, client and admin dashboards on `AppLayout` with the v2 look, keeping every existing feature.
**Architecture:** One typed API layer (`api/app.ts`), shared app components (`components/app/*`), one `RoleShell` (sidebar + topbar with notifications and logout), one route tree per role under `/freelancer/*`, `/client/*`, `/admin/*`. Data only from the backend.
**Spec:** `design/PROMPT-redesign.md`, `design/v2-reference.png`.

## Checklist
- [x] A1 Shared layer: `api/app.ts`, `api/appTypes.ts`, `components/app/*`, `RoleShell`, `el.app`
- [x] A2 Freelancer: overview (stats), find projects + apply, applications, my work (complete, review, chat) (review and chat arrive with A4)
- [x] A3 Freelancer: profile edit, avatar upload, portfolio create/edit/delete with images
- [ ] A4 Notifications bell + chat (conversations) shared by all roles
- [ ] A5 Client: overview, my projects (create/edit/delete), applications approve/reject, complete/review
- [ ] A6 Admin: stats, users verify/delete, projects approve/deny with reason, reports
- [ ] A7 Remove legacy dashboards, services, styles; wire `App.jsx`; full test run; screenshots 1440/375
