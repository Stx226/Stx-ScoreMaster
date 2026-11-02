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
- Live matches use `livePredict` (pre-match Poisson rates scaled by minutes remaining, added to the current score) so in-play projections never contradict goals already scored.
- Pre-match goal rates are fitted to the de-vigged 1X2 and over/under prices (Dixon-Coles adjusted Poisson); team record and last-five form are only the fallback when odds are missing, so the market stays the primary signal.
