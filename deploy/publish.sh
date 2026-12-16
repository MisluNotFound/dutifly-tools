#!/usr/bin/env bash
set -euo pipefail

destination=root@192.168.1.69
ssh_opts=(-o BatchMode=yes -o ConnectTimeout=10)
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.."

if [[ ${1:-} == --rollback && $# == 1 ]]; then
  ssh "${ssh_opts[@]}" "$destination" 'bash -s -- rollback' < "$here/activate.sh"
  exit
fi
if [[ $# != 0 ]]; then
  echo "Usage: npm run deploy:lan [-- --rollback]" >&2
  exit 2
fi

npm test
npm run build
id="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)-$(openssl rand -hex 3)"
staging=$(ssh "${ssh_opts[@]}" "$destination" 'mktemp -d /tmp/dutifly-tools.XXXXXXXX')
[[ $staging =~ ^/tmp/dutifly-tools\.[A-Za-z0-9]+$ ]]
trap 'ssh "${ssh_opts[@]}" "$destination" "rm -rf -- $staging" || true' EXIT

# Copy only built pages and service definitions, never source or uploaded files.
LC_ALL=C COPYFILE_DISABLE=1 tar --format=ustar -czf - dist deploy/httpd.conf deploy/dutifly-tools.service |
  ssh "${ssh_opts[@]}" "$destination" "tar --no-same-owner -xzf - -C $staging"
ssh "${ssh_opts[@]}" "$destination" "bash -s -- publish $id $staging" < "$here/activate.sh"
