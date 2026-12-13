#!/bin/bash
set -euo pipefail
umask 077
cd /opt/adam-live
exec 9>/run/meme-sync.lock
flock -n 9 || exit 1
file=server/meme/meme.cjs
base=https://raw.githubusercontent.com/HAkarblaa/lamsa-beauty/meme-release/server/meme.cjs
state=/var/lib/meme-sync
install -d -m700 "$state"
digest(){ sha256sum "$1" | cut -d' ' -f1; }
healthy(){ curl -fsS --max-time 4 http://127.0.0.1:18002/health | grep -Eq '"ok"[[:space:]]*:[[:space:]]*true'; }
api(){ docker compose ps -q api; }
[[ -f $file && ! -L $file ]]
old=$(digest "$file")
expected=a45221dbba72111b768e2ad232f10b84fcda5786b60c59f418f412c8fb1ccbc9
if [[ -f $state/current ]]; then expected=$(cat "$state/current"); fi
[[ $old == "$expected" ]] || { echo LOCAL_CHANGE_STOP; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl --proto '=https' -fsS --max-time 35 --max-filesize 524288 "$base" -o "$tmp/new.cjs"
new=$(digest "$tmp/new.cjs")
if [[ $1 == install ]]; then
  [[ $new == "$old" ]]
  [[ $(api) == "$(docker inspect -f '{{.Id}}' adam-live-api-1)" ]]
  healthy
  install -m700 "$0" /usr/local/sbin/meme-sync
  cat >/etc/systemd/system/meme-sync.service <<'UNIT'
[Unit]
Description=MEME release sync
After=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/meme-sync sync
TimeoutStartSec=15min
UNIT
  cat >/etc/systemd/system/meme-sync.timer <<'UNIT'
[Unit]
Description=Check MEME release branch
[Timer]
OnActiveSec=10min
OnUnitInactiveSec=10min
[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now meme-sync.timer
  systemctl is-active --quiet meme-sync.timer
  echo MEME_SYNC_READY
  exit 0
fi
[[ $1 == sync ]]
if [[ $new == "$old" ]]; then echo UNCHANGED; exit 0; fi
[[ ! -e "$state/failed-$new" ]] || { echo FAILED_RELEASE_BLOCKED; exit 1; }
id=$(api)
[[ -n $id && $id == "$(docker inspect -f '{{.Id}}' adam-live-api-1)" ]]
healthy
image=$(docker inspect -f '{{.Image}}' "$id")
tag=$(docker inspect -f '{{.Config.Image}}' "$id")
[[ $tag == adam-live-api || $tag == adam-live-api:latest ]]
docker exec -i "$id" node --check - <"$tmp/new.cjs"
grep -q createMeme "$tmp/new.cjs"
cp -p "$file" "$state/$old.cjs"
docker image tag "$image" meme-sync-backup:"$old"
touch "$state/failed-$new"
replace(){ install -m644 "$1" "$file.next" && mv -f "$file.next" "$file"; }
up(){ docker compose up -d --no-deps --no-build --pull never --force-recreate api; }
wait_api(){
  for i in {1..30}; do
    if healthy && [[ $(docker compose exec -T api sha256sum /app/meme/meme.cjs | cut -d' ' -f1) == "$1" ]]; then return 0; fi
    sleep 2
  done
  return 1
}
started=no
rollback(){
  trap - ERR INT TERM
  echo RESTORING_API
  replace "$state/$old.cjs"
  docker image tag "$image" "$tag"
  if [[ $started == yes ]]; then up; wait_api "$old"; fi
  echo ROLLED_BACK
  exit 1
}
trap rollback INT TERM
replace "$tmp/new.cjs" || rollback
docker compose build api || rollback
started=yes
up || rollback
wait_api "$new" || rollback
echo "$new" >"$state/next" || rollback
mv "$state/next" "$state/current" || rollback
trap - ERR INT TERM
rm -f "$state/failed-$new"
echo "DEPLOYED $new"
