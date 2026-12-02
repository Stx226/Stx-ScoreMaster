<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Resolve competition names using official ESPN league IDs, not seasonal slugs, to avoid misidentifying tournaments.
- Keep the analytical Poisson engine independent of decorative 3D rendering; the modal exact score must never be forced to match the 1X2 pick.
- Lazy-load the decorative React Three Fiber scene behind ClientOnly to preserve server rendering and prediction performance.
- Never claim simulations or independent AI votes were executed without stored, verifiable execution results.
- Freeze the pre-match prediction at kickoff (last pre-match version) and derive live projections separately from it; live data must never overwrite the base prediction.
- Keep global ranking and cautious live-watch criteria in the pure match-insights module; gate comeback signals on a pre-kickoff observation so unverified baselines never trigger them.
- Resolve competition logos from ESPN's league catalogue by official league ID; a missing emblem must not block match data or masquerade as another competition.
- Keep radar eligibility and feed freshness in the pure match-monitor module; stale/offline/partial feeds and unverified live baselines suppress signals to avoid false opportunity claims.
- Automatic monitoring is browser-scoped with connection-aware polling and bounded backoff; never describe it as a persistent background worker or a verified profitable betting service.
- Keep Masterclass eligibility and ranking in match-insights; show every qualifying market without treating exact-score probability as market confidence.
- Use one client-only decorative canvas with a bundled typeface and bounded objects; motion preferences pause animation without affecting predictions.
- Persist pre-match predictions server-side in `prediction_snapshots` (service role only, merged by the pure `snapshots` module) so the kickoff freeze and archived history are identical for every visitor; storage failures must never block match data.
