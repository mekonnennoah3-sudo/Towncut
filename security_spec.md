# TownCut Firestore Security Specification

## Data Invariants
1. All documents under `/users/{userId}` and `/users/{userId}/episodes/{episodeId}` are strictly private to the owning authenticated user (`request.auth.uid == userId`).
2. User profiles containing email PII can never be read or listed by other authenticated or unauthenticated users.
3. All write operations (`create`, `update`) require `request.auth.token.email_verified == true`.
4. All document IDs (`userId`, `episodeId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `uid` on `UserProfile`, `ownerId` and `id` on `SavedEpisode`, and `createdAt` on both entities are immutable after creation.
6. All `createdAt` / `updatedAt` timestamps must equal `request.time`.
7. No shadow/ghost fields are allowed on create (`hasAll` + `hasOnly`) or update (`affectedKeys().hasOnly`).
8. Unbounded arrays are blocked: `characters.size() <= 16`, `scenes.size() <= 20`, with first-element map type guards when non-empty.

## Dirty Dozen Adversarial Payloads (all must return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `get /users/userA`.
2. **Profile list scraping**: Any user attempts `list /users`.
3. **Unverified email write**: User with `email_verified: false` attempts `create /users/userA`.
4. **UID spoofing on profile create**: User A creates `/users/userA` with `{ uid: "userB", ... }`.
5. **Shadow/ghost field injection**: User A creates `/users/userA` with extra `{ isAdmin: true }`.
6. **Immutable field mutation**: User A updates `/users/userA` attempting to change `uid` or `createdAt`.
7. **Forged client timestamp**: User A creates `/users/userA` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Cross-user episode list**: User B attempts `list /users/userA/episodes`.
9. **Episode owner spoofing**: User A creates `/users/userA/episodes/ep1` with `ownerId: "userB"`.
10. **ID poisoning**: User A creates `/users/userA/episodes/${"a".repeat(200)}`.
11. **Value poisoning on update**: User A updates `/users/userA/episodes/ep1` with `{ title: 12345 }` or `title` > 120 chars.
12. **Array flooding**: User A writes an episode with `scenes` containing 50 items (> max 20).
