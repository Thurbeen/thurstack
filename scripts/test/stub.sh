#!/bin/sh
set -eu

name=$(basename "$0")
printf '%s %s\n' "$name" "$*" >>"$STUB_CALLS"

install_as() {
  directory=$1
  shift
  mkdir -p "$directory"
  for program in "$@"; do ln -sf "$STUB" "$directory/$program"; done
}

fixture() {
  file="$STUB_FIXTURES/$1"
  [ -f "$file" ] && return 0
  mkdir -p "$STUB_FIXTURES/build"
  case $1 in
    node-*.tar.gz)
      top="$STUB_FIXTURES/build/${1%.tar.gz}"
      install_as "$top/bin" node npm npx
      tar -czf "$file" -C "$STUB_FIXTURES/build" "${1%.tar.gz}"
      ;;
    *.tar.gz)
      install_as "$STUB_FIXTURES/build/${1%%_*}" "${1%%_*}"
      tar -czhf "$file" -C "$STUB_FIXTURES/build/${1%%_*}" "${1%%_*}"
      ;;
    *) cp "$STUB" "$file" ;;
  esac
}

fake_installer() {
  cat <<'EOF'
printf 'installer VERSION=%s HC_VERSION=%s\n' "${VERSION:-}" "${HC_VERSION:-}" >>"$STUB_CALLS"
if [ -n "${HC_INSTALL_DIR:-}" ]; then programs="herdr-core hc"
else
  programs="fleet runtime-mux runtime-herdr workspace-git"
  case " $* " in *" --fleet-only "*) ;; *) programs="$programs thurbox thurbox-cli" ;; esac
fi
mkdir -p "$HOME/.local/bin"
for program in $programs; do ln -sf "$STUB" "$HOME/.local/bin/$program"; done
EOF
}

fake_checkout() {
  mkdir -p "$1/.git" "$1/plugin/src"
  : >"$1/plugin/src/plugin.ts"
  for skill in thurstack setup publish; do
    mkdir -p "$1/skills/$skill"
    printf -- '---\nname: %s\n---\n' "$skill" >"$1/skills/$skill/SKILL.md"
  done
  printf 'requires_fleet = ">=%s"\n' "${STUB_FLEET_FLOOR:-3.31.12}" >"$1/fleet-plugin.toml"
  printf '{\n  "engines": {\n    "node": ">=%s"\n  }\n}\n' "${STUB_NODE_FLOOR:-22.20}" >"$1/package.json"
  printf '#!/bin/sh\nprintf %s | fleet apply -f -\n' "'{\"kind\":\"Task\",\"metadata\":{\"name\":\"vega\"}}'" >"$1/install.sh"
  chmod +x "$1/install.sh"
}

latest_tag() {
  case $1 in
    */jqlang/jq/*) echo jq-1.9.0 ;;
    */cli/cli/*) echo v2.200.0 ;;
    */gitlab-org%2Fcli/*) echo v1.200.0 ;;
    */Thurbeen/thurbox/*) echo v3.40.0 ;;
    */Thurbeen/thurstack/*) echo "${STUB_LATEST:-v9.9.9}" ;;
  esac
}

node_index() {
  printf 'version\tdate\tfiles\tnpm\tv8\tuv\tzlib\topenssl\tmodules\tlts\tsecurity\n'
  printf 'v27.0.0-alpha.1\t2026-11-25\tlinux-x64\t12.2.3\t15.6\t1.52\t1.4\t4.1.0\t153\t-\t-\n'
  printf 'v27.1.0\t2026-11-20\tlinux-x64\t12.2.2\t15.6\t1.52\t1.4\t4.1.0\t153\t-\tfalse\n'
  printf 'v26.20.0\t2026-11-18\tlinux-x64\t12.1.0\t14.9\t1.51\t1.3\t3.5.0\t147\tLithium\tfalse\n'
  printf 'v24.30.0\t2026-11-10\tlinux-x64\t11.9.0\t13.6\t1.50\t1.3\t3.5.0\t137\tKrypton\tfalse\n'
}

npm_latest() {
  case $1 in
    */thurview/latest) echo 0.50.0 ;;
    */skills/latest) echo 1.9.9 ;;
  esac
}

report_version() {
  [ "${1:-}" = --version ] || return 0
  version=""
  eval "version=\${STUB_VERSION_$(printf '%s' "$name" | tr -c 'a-zA-Z0-9\n' _):-1.0.0}"
  echo "$name version $version"
}

fleet_config() { printf '%s' "${FLEET_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/fleet/config.toml}"; }

state="$STUB_STATE"
mkdir -p "$state"

case $name in
  uname)
    case ${1:-} in
      -m) echo "${STUB_ARCH:-x86_64}" ;;
      *) echo "${STUB_OS:-Linux}" ;;
    esac
    ;;
  id) echo "${STUB_UID:-0}" ;;
  sudo) exec "$@" ;;
  apt-get | brew | dnf | pacman | apk)
    [ -z "${STUB_PACKAGES_FAIL:-}" ] || exit 100
    case " $* " in
      *" install "* | *" -S "* | *" add "*)
        packages=$(printf '%s\n' "$@" | grep -v -e '^-' -e '^install$' -e '^add$' || true)
        for package in $packages; do install_as "$STUB_SYS_BIN" "$package"; done
        ;;
    esac
    ;;
  systemctl) exit "${STUB_SYSTEMD:-1}" ;;
  curl)
    out=""
    url=""
    body=""
    while [ $# -gt 0 ]; do
      case $1 in
        -o | -H) [ "$1" = -H ] || out=$2; shift ;;
        -*) ;;
        *) url=$1 ;;
      esac
      shift
    done
    case $url in *"${STUB_CURL_FAIL:-no stub failure}"*) exit 22 ;; esac
    base=${url##*/}
    case $url in
      https://api.github.com/*/releases/latest | https://gitlab.com/api/*/permalink/latest)
        body=$(printf '{\n  "tag_name": "%s",\n  "prerelease": false\n}' "$(latest_tag "$url")") ;;
      https://registry.npmjs.org/*) body=$(printf '{"name":"x","version":"%s","engines":{"version":"0.0.1"}}' "$(npm_latest "$url")") ;;
      */core/latest.json) body='{"version": "0.2.5", "generation": 1}' ;;
      */dist/index.tab) body=$(node_index) ;;
    esac
    case ${body:+set}$base in
      set*) ;;
      install.sh) body=$(fake_installer) ;;
      *sum* | *SUMS*) body=$(cd "$STUB_FIXTURES" && find . -maxdepth 1 -type f | sed 's|^\./||' | xargs sha256sum) ;;
      *) fixture "$base"; [ -n "$out" ] && cp "$STUB_FIXTURES/$base" "$out"; exit 0 ;;
    esac
    if [ -n "$out" ]; then printf '%s\n' "$body" >"$out"; else printf '%s\n' "$body"; fi
    ;;
  git)
    if [ "${1:-}" = -C ]; then dir=$2; shift 2; else dir=.; fi
    case ${1:-} in
      clone) for target in "$@"; do :; done; fake_checkout "$target" ;;
      checkout) for ref in "$@"; do :; done; printf '%s\n' "$ref" >"$dir/.git/STUB_HEAD" ;;
      rev-parse)
        case $2 in
          HEAD) cat "$dir/.git/STUB_HEAD" ;;
          *) printf '%s\n' "${2%^\{commit\}}" ;;
        esac
        ;;
      --version) echo "git version 2.50.0" ;;
    esac
    ;;
  node) [ "${1:-}" = --version ] && echo "${STUB_NODE_VERSION:-v26.20.0}" ;;
  npm)
    prefix=$(printf '%s\n' "$@" | sed -n '/^--prefix$/{n;p;}')
    install_as "$prefix/bin" thurview
    ;;
  npx)
    source_dir=$(printf '%s\n' "$@" | sed -n '/^add$/{n;p;}')
    for skill in "$source_dir"/skills/*/; do
      skill=$(basename "$skill")
      mkdir -p "$HOME/.agents/skills/$skill"
      cp "$source_dir/skills/$skill/SKILL.md" "$HOME/.agents/skills/$skill/"
      case " $* " in
        *" claude-code "*) mkdir -p "$HOME/.claude/skills" && ln -sfn "$HOME/.agents/skills/$skill" "$HOME/.claude/skills/$skill" ;;
      esac
    done
    ;;
  gh | glab) [ "${1:-}" = auth ] && exit "${STUB_FORGE_AUTH:-0}"; report_version "$@" ;;
  fleet)
    case ${1:-} in
      --version) echo "fleet ${STUB_FLEET_VERSION:-3.40.0}" ;;
      init)
        config=$(fleet_config)
        if [ ! -f "$config" ]; then
          mkdir -p "$(dirname "$config")"
          printf 'version = 1\n\n[runtimes.mux]\nprogram = "runtime-mux"\n' >"$config"
        fi
        ;;
      doctor) exit "${STUB_DOCTOR_EXIT:-0}" ;;
      service)
        case $2 in
          status) [ -f "$state/service" ] || exit 3 ;;
          install) : >"$state/service" ;;
        esac
        ;;
      get) [ -f "$state/$2-$3" ] || exit 3 ;;
      list)
        printf '['
        separator=""
        for task in "$state"/Task-*; do
          [ -f "$task" ] || continue
          printf '%s%s' "$separator" "$(cat "$task")"
          separator=,
        done
        printf ']\n'
        exit "${STUB_FLEET_LIST_EXIT:-0}"
        ;;
      apply)
        body=$(cat)
        kind=$(printf '%s' "$body" | sed -n 's/.*"kind": *"\([^"]*\)".*/\1/p')
        resource=$(printf '%s' "$body" | sed -n 's/.*"name": *"\([^"]*\)".*/\1/p')
        printf '%s\n' "$body" >"$state/$kind-$resource"
        ;;
    esac
    ;;
  jq) if [ "${1:-}" = --version ]; then report_version "$@"; else exec "$STUB_REAL_JQ" "$@"; fi ;;
  *) report_version "$@" ;;
esac
exit 0
