# Global Traffic Monitor on AI-02

The presentation service at [AI-02](https://192.168.5.230:8096/) started
the animated build at 2026-12-24 03:21:46 UTC. Compose reported healthy and
HTTPS checks passed by 03:21:53 UTC. Reload an existing tab to pick up the
new JavaScript. **Pause motion** returns to a still map while updates continue.
See [map behavior](../presentation/README.md#global-traffic-monitor) for timing and coverage.

## Release identity

The live Compose file and health endpoint retain version `0.6.1`. Identify
this build by image ID or its additional release tag. Only the main HTML,
JavaScript and CSS changed among the eight served files.

| Item | Value |
| --- | --- |
| Release tag | `visibility-console:noc-motion-fdedacbc955f` |
| Running image | `sha256:c8e4f0ae60b787262bfdaaf76e1447397a3a776d25475f23f9a93b4d4f859838` |
| Rollback tag | `visibility-console:rollback-before-motion-fdedacbc955f` |
| Prior image | `sha256:f94d83bf898f9527e185e0a0404b905c23016d075f1b550ba7cb9c087ccc4af7` |
| Presentation archive SHA-256 | `fdedacbc955fec9fa7d7575d1b21e063b611f1dab41d4ea05184a65742c6b349` |
| Asset manifest SHA-256 | `e916fd30517e74a655af1ea30393ee512888ebe731daf1d1a29968060b9edcac` |
| Live Compose SHA-256 | `42199ccc7353d21f4cf4941abdfba2ee1b545ba7893e9c2e954d83b72fcd8a3d` |

The deployment preceded Git publication. It used `6ec3a5e` plus the reviewed
frontend changes, tests and documentation. The release directory on AI-02
contains the frozen presentation archive, source and asset manifests, container
baselines and image IDs. After syncing the checkout, use these read-only
commands on AI-02 to compare the presentation files and running assets with
the release. Later changes to the presentation tree can produce differences.

```bash
release="$HOME/.local/share/visibility/backups/noc-motion-fdedacbc955f"
(cd "$HOME/codex/Visibility/presentation" && sha256sum --quiet -c "$release/source.sha256")
cd "$release"
sha256sum presentation.tar assets.sha256
sha256sum -c compose.sha256
docker inspect -f '{{.Image}} {{.State.Health.Status}} {{.RestartCount}}' visibility-presentation-console-1
docker exec -i visibility-presentation-console-1 sh -c 'cd /app/static && sha256sum -c -' < assets.sha256
```

## Checks

- The pinned Dockerfile built the frontend and passed 142 Python tests.
  The candidate matched the previous backend files, packaged configuration
  and Python package versions. Its eight static files matched the local build.
- From the workstation, TLS with the documented dashboard CA verified all eight
  served files, including the previous UI at `/legacy`. Health returned 200
  in live mode. Unauthenticated live traffic and alert requests returned 401.
- The signed-in browser showed the moving trails, motion control and changing
  live counts. The server reported fresh flow, DNS and firewall observations.
  Logged drops can include traffic without a public endpoint to map.
- Console Compose settings stayed identical. The logs, API, flow collector,
  telemetry collector, filterlog relay and alerter kept their container IDs,
  start times and restart counts.

## Rollback

For an authorized rollback on AI-02, first confirm there has been no intervening
deployment. The following checks stop on a changed image or Compose file.
The tag switch and recreation briefly interrupt the dashboard. Keep both tagged
images for recovery. If Compose reports an error, inspect the running image and
health before attempting another change.

```bash
(
  set -euo pipefail
  test "$(hostname -s)" = ai-02
  cd /home/klab/.local/share/visibility/backups/noc-motion-fdedacbc955f
  file="$HOME/.local/share/visibility/presentation-deploy/compose.live.yaml"
  console=visibility-presentation-console-1
  tag=visibility-console:0.6.1
  rollback=visibility-console:rollback-before-motion-fdedacbc955f
  current=sha256:c8e4f0ae60b787262bfdaaf76e1447397a3a776d25475f23f9a93b4d4f859838
  previous=sha256:f94d83bf898f9527e185e0a0404b905c23016d075f1b550ba7cb9c087ccc4af7
  sha256sum -c compose.sha256
  test "$(docker inspect -f '{{.Image}}' "$console")" = "$current"
  test "$(docker image inspect -f '{{.Id}}' "$tag")" = "$current"
  test "$(docker image inspect -f '{{.Id}}' "$rollback")" = "$previous"
  docker tag "$previous" "$tag"
  docker compose -p visibility-presentation -f "$file" up -d \
    --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 80 console
  test "$(docker inspect -f '{{.Image}}' "$console")" = "$previous"
  test "$(docker inspect -f '{{.State.Health.Status}}' "$console")" = healthy
)
```

Repeat the HTTPS health, sign-in enforcement and source freshness checks
and compare the six other services against `core.before`.
