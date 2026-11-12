# Free-launch presentation: approved step 4

Implemented locally on 11 November 2026. No app release or live database change was made.

The Settings profile card no longer shows a fixed paid-plan badge. The Account section no longer has a billing row or an invented renewal date. The unused badge styles were removed. The old plan-selection screen had already become a guarded compatibility redirect in step 2, and Circle's membership promotion was removed in step 3.

The README now describes current free access and the allowances of two caregivers and two stored secret messages. Its old free, yearly, and lifetime pricing table is gone. The historical UI audit retains its original finding and now links to this resolution.

The repository audit found no commercial subscription, trial, billing, pricing, membership, or renewal presentation in current app source or README. Remaining `subscription` identifiers in `AuthContext.tsx` and `_layout.tsx` are handles for authentication, app-state, and notification listeners. The safety plan route and `full_plan` message timing remain in use.

## Verification

- `CI=1 EXPO_OFFLINE=1 npx --no-install expo lint`: exit 0, with the pre-existing unused `Image` warning in Messages.
- `npx --no-install tsc --noEmit`: passed.
- `npm run test:onboarding`: 17 passing tests.
- `npm run test:limits`: 4 passing tests.
- Source search: only event-listener identifiers match commercial subscription terms in app source; no matches remain in README.

The two-message usage and composer controls were completed in [step 5](MESSAGE_ALLOWANCE_FREE_LAUNCH.md). The step-1 capacity migration has not been deployed. The earlier iOS simulator launch issue was left untouched at the user's request.
