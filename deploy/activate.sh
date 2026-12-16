#!/usr/bin/env bash
# 仅用于公司内网验收站（硬编码了 192.168.1.69:8080，由 publish.sh 远程执行）。
# 公网部署直接托管 `npm run build` 生成的 `dist/` 静态目录即可。
set -euo pipefail
umask 022

site=/srv/dutifly-tools
origin=http://192.168.1.69:8080
unit=dutifly-tools.service
install -d -m 0755 "$site/releases"
exec 9>"$site/.publish.lock"
flock 9

point() {
  local name=$1 target=$2 temp="$site/.$1.$$"
  ln -s -- "$target" "$temp"
  mv -Tf -- "$temp" "$site/$name"
}
current=$(readlink "$site/current" || true)

verify_site() {
  local target=$1 page path
  for _ in {1..25}; do
    if curl -fsS --noproxy '*' --max-time 2 "$origin/release-id.txt" 2>/dev/null |
      cmp -s "$site/$target/release-id.txt" -; then
      break
    fi
    sleep 0.2
  done
  curl -fsS --noproxy '*' --max-time 3 "$origin/release-id.txt" |
    cmp -s "$site/$target/release-id.txt" - || return 1
  while IFS= read -r -d '' page; do
    path=${page#"$site/$target/"}
    curl -fsS --noproxy '*' --max-time 3 "$origin/${path%index.html}" |
      cmp -s "$page" - || return 1
  done < <(find "$site/$target/" -type f -name index.html -print0)
}

if [[ ${1:-} == publish && $# == 3 ]]; then
  id=$2 staging=$3
  [[ $id =~ ^[0-9]{8}T[0-9]{6}Z-[0-9a-f]+-[0-9a-f]+$ ]]
  [[ $staging =~ ^/tmp/dutifly-tools\.[A-Za-z0-9]+$ ]]
  [[ -s "$staging/dist/index.html" ]]
  next="releases/$id"
  for f in httpd.conf "$unit"; do
    dest="$site/$f"
    [[ $f == "$unit" ]] && dest="/etc/systemd/system/$f"
    if [[ -e $dest ]]; then
      cmp -s "$staging/deploy/$f" "$dest" || {
        echo "Existing service configuration differs: $dest" >&2
        exit 1
      }
    else
      install -m 0644 "$staging/deploy/$f" "$dest"
    fi
  done
  mkdir -- "$site/$next"
  cp -a -- "$staging/dist/." "$site/$next/"
  # Cached pages or still-open imports can reference the preceding build's chunks.
  # Keep those immutable files reachable without carrying over old pages.
  if [[ "$current" == releases/* && -d "$site/$current/assets" ]]; then
    install -d -m 0755 "$site/$next/assets"
    cp -an -- "$site/$current/assets/." "$site/$next/assets/"
  fi
  printf '%s\n' "$id" > "$site/$next/release-id.txt"
elif [[ ${1:-} == rollback && $# == 1 ]]; then
  next=$(readlink "$site/previous" || true)
  [[ -n "$next" && "$next" != "$current" && -s "$site/$next/index.html" ]] || {
    echo "No previous release to roll back to." >&2
    exit 1
  }
else
  exit 2
fi

point current "$next"
if ! {
  if ! systemctl is-active --quiet "$unit"; then
    systemctl daemon-reload && systemctl enable --now "$unit"
  else
    true
  fi && verify_site "$next"
}; then
  echo "Health check failed for $next." >&2
  if [[ -n "$current" ]]; then
    point current "$current"
    echo "Restored $current." >&2
  else
    systemctl disable --now "$unit" || true
    rm -f "$site/current"
  fi
  journalctl -u "$unit" -n 20 --no-pager >&2 || true
  tail -n 20 /var/log/dutifly-tools/error.log >&2 || true
  exit 1
fi
if [[ -n "$current" ]]; then point previous "$current"; fi
printf 'Active release: %s\nSite: %s/\n' "${next#releases/}" "$origin"
