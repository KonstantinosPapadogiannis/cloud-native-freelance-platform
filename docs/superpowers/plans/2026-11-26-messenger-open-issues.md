# Messenger: open issues (handoff, 2026-11-26)

Messenger was committed as `a396063` on `redesign` (not pushed). The local backend was rebuilt with V9 and V10.
Found by reading the code. "Confirmed" means the code path shows it; "Verify" means reproduce it first.
None of it was exercised in a real browser during this review.

## Fix first

- [x] **1. Socket outlives the token (security, confirmed).** `ChatWebSocketHandler` checks the JWT and `isEnabled()` only on the `auth` frame. Store the expiry on the session, close with 4401 once it passes (check on inbound frames and before publishing), and re-check disabled accounts.
- [x] **2. New messages stay unread while the thread is open (confirmed).** In `Messenger.tsx` (`Thread`), the server sends the `read` event only to the author, so the reader's local incoming messages keep `readAt = null`. `hasUnreadIncoming` stays `true`, the effect does not run again, and later messages are never marked read (badge stays, sender sees no read ticks). `onRead` is stable (`useAsync.refresh`). Add a failing test with two incoming messages.
- [x] **3. Realtime breaks with more than one backend (confirmed design limit).** `ChatRealtime` keeps sessions in memory; `kubernetes/backend-deployment.yml` has `replicas: 2`. Events do not cross pods, and the polling fallback stays off because the socket is open. Options: one replica, or a shared broker (Postgres LISTEN/NOTIFY, Redis). Owner decides. Decided: Postgres LISTEN/NOTIFY, two replicas stay.
- [x] **4. Same-origin check behind proxies (verify).** `docker/nginx.conf` `/api/`, `nginx-config-fix.yaml` and the minikube Dockerfile send `Host $host`, which drops the port, so compose on `localhost:3000` would likely get 403 on the handshake (`$http_host` keeps it). `docker/nginx.conf` has no dedicated `/api/ws/` block. Behind TLS ingress check that forwarded headers give an `https` origin. Check the `VITE_API_URL` value in `kubernetes/frontend-deployment.yml`: a different origin is rejected.

## Behaviour

- [x] **5. Completed projects show the composer (confirmed).** `ConversationDTO` has no project status; sending returns 409 `CHAT_UNAVAILABLE`, which has no frontend message. Add the status, disable the composer, add Greek text (show it to the owner first).
- [x] **6. Only the newest 50 messages load (confirmed, old panel had the same).** Add "load older" using `page`/`size` and `X-Total-Count`. Make reload/polling merge instead of replace, so older pages and pending bubbles survive.
- [x] **7. One notification per message (confirmed).** `ChatController.sendMessage` always calls `notify`, and reading the chat does not mark them read. Consider one unread notification per project, cleared on read.
- [x] **8. Notification opens the list, not the conversation (confirmed).** `notificationRoute.ts` ignores `params.projectId`.
- [x] **9. No unread badge outside the Messages page (confirmed, missing feature).** The socket and counts live only inside `Messenger`; the sidebar nav shows nothing.
- [x] **10. After a 4401 close the banner says "reconnecting" forever (confirmed).** `useChatSocket` stops retrying. Send the user to login or show a session-expired message.
- [x] **11. No pong timeout (confirmed).** A half-open connection is not detected; close and reconnect when `pong` does not arrive.

## Minor

- [x] **12.** `ChatRealtime.register`/`unregister` race: a user's set can be removed from the map while a new session is being added to it. Use `compute`/`computeIfPresent`.
- [x] **13.** No limit on sockets per user or on `typing`/`read` frame rate; each `typing` frame hits the database.
- [x] **14.** The auth-timeout executor is never shut down.
- [x] **15.** Leftover strings from the removed chat panel in `el.app.tools` (check usage, then delete).
- [x] **16.** Missing tests: socket frames from a non-participant, token expiry, polling fallback, mark-read for later messages.

## Related, not Messenger

- `npx vitest run` reports one unhandled error from `src/App.test.jsx` (`framer-motion` without `matchMedia`), so the command exits non-zero.
- Uncommitted, unrelated changes are in the working tree: `PENDING` to `WAITING` application status, FindProjects search, freelancer profile fix, `CLAUDE.md`, phase 7 plan notes. `appTypes.ts`, `el.ts` and `Applications.tsx` contain such hunks: stage by hunk when committing Messenger fixes.

## After the fixes

Run `./mvnw -q test` and the frontend tests, check in a browser with two users (client and freelancer; credentials from the owner in chat), rebuild the backend keeping the running container's `JWT_SECRET`, compose files `docker/docker-compose.yml` and `../ergohub-local.yml`, project `ergohub`. No push without approval. Then continue with Phase B of `2026-11-26-phase7b-assistant-memory.md`.
