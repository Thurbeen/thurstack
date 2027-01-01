#!/bin/sh
# shellcheck disable=SC2086,SC2046
set -eu

VEGA_COMMIT=99ae7d5b6d2e13ddaae8fc7154f2dbbbcdcdb126

THURSTACK_REPOSITORY=${THURSTACK_REPOSITORY:-https://github.com/Thurbeen/thurstack}
KNOWN_AGENTS="claude-code codex cursor gemini-cli opencode github-copilot"
KNOWN_FORGES="github gitlab"
CHOICES="agents forges thurbox herdr service vega"

BIN_DIR=$HOME/.local/bin
DATA_DIR=${XDG_DATA_HOME:-$HOME/.local/share}/thurstack
CHECKOUT=$DATA_DIR/checkout
ANSWERS_FILE=${XDG_CONFIG_HOME:-$HOME/.config}/thurstack/setup.toml
FLEET_CONFIG_FILE=${FLEET_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/fleet/config.toml}
TTY=${THURSTACK_SETUP_TTY:-/dev/tty}
SCRIPT_DIR=$(dirname "$0")

ORIGINAL_PATH=$PATH
PATH="$BIN_DIR:$PATH"
export PATH DEBIAN_FRONTEND=noninteractive DISABLE_TELEMETRY=1 DO_NOT_TRACK=1

assume_yes=""
allow_sudo=""
allow_config_edit=""
upgrade=""
thurstack_ref=""
failed=""
notes=""
config_created=""
config_changed=""
checkout_upgraded=""
WORK_DIR=""

usage() {
  cat <<EOF
Usage: setup.sh [options]

Brings this machine to a working thurstack: Fleet, the forge CLIs, thurview and the Fleet
plugin, and repairs or upgrades the skills the skills CLI installed. It installs only what is
missing and is safe to run again. A tool it installs is the latest stable release, looked up
at run time; an installed tool is kept unless it is older than thurstack needs or --upgrade.

  --yes, -y              take the recommended answers, ask nothing
  --agents LIST          coding agents to install the skills for, comma separated:
                         $(echo "$KNOWN_AGENTS" | tr ' ' ',')
  --forges LIST          forge CLIs to install and log in to: github,gitlab or none
  --thurbox, --no-thurbox  install thurbox, the terminal interface for Fleet
  --herdr, --no-herdr    install herdr-core and add Fleet's herdr runtime
  --service, --no-service  run fleet up as a user service
  --vega, --no-vega      install VEGA, the dispatcher session
  --ref REF              thurstack release or commit to install (default: the latest release)
  --upgrade              move installed tools and thurstack to their latest release
  --sudo                 allow sudo for the system packages without asking
  --edit-config          allow changes to an existing Fleet config without asking

Answers are kept in $ANSWERS_FILE; a re-run does not ask again.

Pin a tool with THURSTACK_<TOOL>_VERSION, for example THURSTACK_FLEET_VERSION=3.31.12; tools:
FLEET HERDR JQ NODE GH GLAB THURVIEW SKILLS. GITHUB_TOKEN, when set, lifts GitHub's lookup limit.
EOF
}

say() { printf '%s\n' "$*"; }
ok() { say "ok         $*"; }
installed() { say "installed  $*"; }
note() { say "note       $*"; notes="$notes
  $*"; }
fail_step() { say "failed     $*"; failed=1; }
die() { code=$1; shift; say "setup: $*" >&2; exit "$code"; }
has() { command -v "$1" >/dev/null 2>&1; }

cleanup() { [ -z "$WORK_DIR" ] || rm -rf "$WORK_DIR"; }
trap cleanup EXIT INT TERM

interactive() { [ -z "$assume_yes" ] && (true <"$TTY") 2>/dev/null; }

confirm() {
  interactive || return 1
  printf '%s [y/N] ' "$1"
  answer=""
  read -r answer <"$TTY" || true
  case $answer in y | Y | yes | Yes) return 0 ;; *) return 1 ;; esac
}

platform() {
  case "$(uname -s)" in
    Linux) os=linux ;;
    Darwin) os=macos ;;
    *) die 1 "this script runs on Linux and macOS; on Windows run setup.ps1" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=amd64 ;;
    arm64 | aarch64) arch=arm64 ;;
    *) die 1 "no release is built for $(uname -m)" ;;
  esac
}

as_bool() {
  case $1 in
    true | yes | y | on) echo true ;;
    false | no | n | off) echo false ;;
    *) return 1 ;;
  esac
}

as_list() {
  words=$(printf '%s' "$1" | tr ',' ' ')
  [ "$words" = none ] && return 0
  for word in $words; do
    case " $2 " in *" $word "*) ;; *) return 1 ;; esac
  done
  echo $words
}

set_choice() {
  case $1 in
    agents) value=$(as_list "$2" "$KNOWN_AGENTS") || die 2 "agents: '$2' is not in: $KNOWN_AGENTS" ;;
    forges) value=$(as_list "$2" "$KNOWN_FORGES") || die 2 "forges: '$2' is not in: $KNOWN_FORGES none" ;;
    thurbox | herdr | service | vega) value=$(as_bool "$2") || die 2 "$1: '$2' is not yes or no" ;;
    *) die 2 "unknown answer '$1'; the answers are: $CHOICES" ;;
  esac
  eval "choice_$1=\$value"
}

choice() { eval "printf '%s' \"\${choice_$1-}\""; }
chosen() { [ "$(choice "$1")" = true ]; }
shown() { value=$(choice "$1" | tr ' ' ','); printf '%s' "${value:-none}"; }

recorded() {
  [ -f "$ANSWERS_FILE" ] || return 1
  line=$(grep "^$1 = " "$ANSWERS_FILE" | head -n 1) || return 1
  printf '%s' "${line#*= }" | sed 's/[][",]/ /g' | tr -s ' ' | sed 's/^ //; s/ $//'
}

service_supported() {
  [ "$os" = macos ] || systemctl --user show-environment >/dev/null 2>&1
}

default_answer() {
  case $1 in
    agents)
      found=""
      for pair in claude:claude-code codex:codex cursor-agent:cursor gemini:gemini-cli \
        opencode:opencode copilot:github-copilot; do
        has "${pair%%:*}" && found="$found ${pair#*:}"
      done
      echo ${found:-$KNOWN_AGENTS}
      ;;
    forges)
      found=""
      has gh && found="$found github"
      has glab && found="$found gitlab"
      echo ${found:-github}
      ;;
    thurbox) has thurbox && echo true || echo false ;;
    herdr) has hc && echo true || echo false ;;
    service) service_supported && echo true || echo false ;;
    vega) [ -d "$DATA_DIR/vega" ] && echo true || echo false ;;
  esac
}

ask_choices() {
  say "thurstack setup will use these answers. Press Enter to accept them, or type the ones"
  say "to change, for example: herdr=yes forges=github,gitlab"
  say "  agents  = $(shown agents)   coding agents to install the skills for ($(echo "$KNOWN_AGENTS" | tr ' ' ','))"
  say "  forges  = $(shown forges)   forge CLIs to install and log in to (github,gitlab or none)"
  say "  thurbox = $(choice thurbox)   thurbox, the terminal interface for Fleet"
  say "  herdr   = $(choice herdr)   herdr-core and Fleet's herdr runtime (Linux and macOS)"
  say "  service = $(choice service)   run fleet up as a user service"
  say "  vega    = $(choice vega)   VEGA, the dispatcher session"
  printf '> '
  reply=""
  read -r reply <"$TTY" || true
  for pair in $reply; do
    case $pair in *=*) set_choice "${pair%%=*}" "${pair#*=}" ;; *) die 2 "expected key=value, got '$pair'" ;; esac
  done
}

toml_list() {
  printf '['
  separator=""
  for item in "$@"; do printf '%s"%s"' "$separator" "$item"; separator=", "; done
  printf ']'
}

save_answers() {
  mkdir -p "$(dirname "$ANSWERS_FILE")"
  WORK_DIR=${WORK_DIR:-$(mktemp -d)}
  {
    printf 'agents = %s\n' "$(toml_list $(choice agents))"
    printf 'forges = %s\n' "$(toml_list $(choice forges))"
    for key in thurbox herdr service vega; do printf '%s = %s\n' "$key" "$(choice "$key")"; done
  } >"$WORK_DIR/setup.toml"
  cmp -s "$WORK_DIR/setup.toml" "$ANSWERS_FILE" || cp "$WORK_DIR/setup.toml" "$ANSWERS_FILE"
}

resolve_choices() {
  unanswered=""
  for key in $CHOICES; do
    [ -n "$(eval "printf '%s' \"\${flag_$key-}\"")" ] && { set_choice "$key" "$(eval "printf '%s' \"\$flag_$key\"")"; continue; }
    if value=$(recorded "$key"); then
      set_choice "$key" "${value:-none}"
    else
      set_choice "$key" "$(default_answer "$key")"
      unanswered=1
    fi
  done
  [ -z "$unanswered" ] || ! interactive || ask_choices
  save_answers
}

sha256() {
  if has sha256sum; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

download() { curl -fsSL --retry 3 -o "$2" "$1"; }

fetch_verified() {
  asset=${1##*/}
  target="$WORK_DIR/$asset"
  download "$1" "$target" || return 1
  download "$2" "$WORK_DIR/sums" || return 1
  expected=$(grep " \*\{0,1\}$asset\$" "$WORK_DIR/sums" | cut -d' ' -f1)
  [ -n "$expected" ] && [ "$(sha256 "$target")" = "$expected" ] || {
    say "$asset: checksum mismatch, or missing from $2" >&2
    return 1
  }
  printf '%s' "$target"
}

install_binary_from() {
  archive=$1 program=$2 version=$3
  unpacked="$WORK_DIR/unpacked-$program"
  mkdir -p "$unpacked" "$BIN_DIR"
  case $archive in
    *.zip) unzip -q -o "$archive" -d "$unpacked" ;;
    *.tar.gz) tar -xzf "$archive" -C "$unpacked" ;;
    *) cp "$archive" "$unpacked/$program" ;;
  esac || return 1
  binary=$(find "$unpacked" -name "$program" -type f | head -n 1)
  [ -n "$binary" ] && cp "$binary" "$BIN_DIR/$program" && chmod 755 "$BIN_DIR/$program" || return 1
  installed "$program $version$below_floor"
}

package_manager() {
  for manager in brew apt-get dnf pacman apk zypper; do
    has "$manager" && { echo "$manager"; return 0; }
  done
  return 1
}

install_command() {
  case $1 in
    brew) echo "brew install" ;;
    apt-get) echo "apt-get install -y -qq" ;;
    dnf | zypper) echo "$1 install -y" ;;
    pacman) echo "pacman -S --noconfirm --needed" ;;
    apk) echo "apk add" ;;
  esac
}

node_library_package() {
  ldconfig -p 2>/dev/null | grep -q 'libatomic\.so\.1' && return 0
  case $1 in
    apt-get | zypper) echo libatomic1 ;;
    dnf | apk) echo libatomic ;;
  esac
}

install_packages() {
  [ -n "$1" ] || return 0
  manager=$(package_manager) || { fail_step "install$1; no package manager found"; return 0; }
  command="$(install_command "$manager") $1"
  sudo_prefix=""
  if [ "$manager" != brew ] && [ "$(id -u)" != 0 ]; then
    say "needs sudo: sudo $command"
    if [ -n "$allow_sudo" ] || confirm "Run it with sudo now?"; then
      sudo_prefix=sudo
    else
      fail_step "$missing: run 'sudo $command', or run setup again with --sudo"
      return 0
    fi
  fi
  [ "$manager" != apt-get ] || $sudo_prefix apt-get update -qq || return 1
  $sudo_prefix $command || return 1
}

system_packages() {
  missing=""
  for tool in git tmux curl; do
    if has "$tool"; then ok "$tool"; else missing="$missing $tool"; fi
  done
  install_packages "$missing" || return 1
  for tool in $missing; do
    if has "$tool"; then installed "$tool"; else fail_step "$tool is still missing"; fi
  done
}

version_of() { "$1" --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+(\.[0-9]+)?' | head -n 1; }

version_at_least() {
  awk -v have="${1#v}" -v want="${2#v}" 'BEGIN {
    split(have, h, "."); split(want, w, ".")
    for (i = 1; i <= 3; i++) if (h[i] + 0 != w[i] + 0) exit h[i] + 0 < w[i] + 0
  }'
}

floor_from() { [ -f "$CHECKOUT/$1" ] && sed -n "s/.*\"$2\" *[=:] *\">= *\([0-9.]*\)\".*/\1/p; s/^$2 *= *\">= *\([0-9.]*\)\".*/\1/p" "$CHECKOUT/$1" | head -n 1; }
fleet_floor() { floor_from fleet-plugin.toml requires_fleet; }
node_floor() { floor_from package.json node; }

below_floor=""
keep_installed() {
  below_floor=""
  has "$1" || return 1
  current=$(version_of "$1")
  if [ -n "${2:-}" ] && ! version_at_least "$current" "$2"; then
    below_floor=" (was $current, below $2)"
    return 1
  fi
  [ -z "$upgrade" ] || return 1
  ok "$1${current:+ $current}"
}

already_latest() {
  current=$(version_of "$1")
  has "$1" && [ -n "$current" ] && version_at_least "$current" "$2" && ok "$1 $current"
}

GITHUB_API=https://api.github.com/repos

lookup() {
  token=${GITHUB_TOKEN:-${GH_TOKEN:-}}
  case $1 in
    "$GITHUB_API"/*) [ -z "$token" ] || { curl -fsSL --retry 3 -H "Authorization: Bearer $token" "$1"; return; } ;;
  esac
  curl -fsSL --retry 3 "$1"
}

json_field() { tr '{}' ',' | tr ',' '\n' | sed -n "s/^ *\"$1\": *\"\([^\"]*\)\".*/\1/p" | head -n 1; }

latest_url() {
  case $1 in
    JQ) echo "$GITHUB_API/jqlang/jq/releases/latest" ;;
    GH) echo "$GITHUB_API/cli/cli/releases/latest" ;;
    GLAB) echo "https://gitlab.com/api/v4/projects/gitlab-org%2Fcli/releases/permalink/latest" ;;
    FLEET) echo "$GITHUB_API/Thurbeen/thurbox/releases/latest" ;;
    NODE) echo "https://nodejs.org/dist/index.tab" ;;
    THURVIEW) echo "https://registry.npmjs.org/thurview/latest" ;;
    SKILLS) echo "https://registry.npmjs.org/skills/latest" ;;
  esac
}

latest_version() {
  case $1 in
    NODE) lookup "$2" | awk -F'\t' 'NR > 1 && $10 != "-" && !found { print $1; found = 1 }' ;;
    THURVIEW | SKILLS) lookup "$2" | json_field version ;;
    *) lookup "$2" | json_field tag_name ;;
  esac
}

resolve() {
  url=$(latest_url "$1")
  eval "version=\${THURSTACK_$1_VERSION:-}"
  [ -n "$version" ] || version=$(latest_version "$1" "$url") || version=""
  version=${version#jq-}
  version=${version#v}
  [ -n "$version" ] && return 0
  token_hint=""
  case $url in "$GITHUB_API"/*) token_hint=", set GITHUB_TOKEN to lift GitHub's limit" ;; esac
  fail_step "$2: could not look up its latest release at $url (offline, or rate limited?); retry$token_hint, or pin one with THURSTACK_$1_VERSION=<version>"
  return 1
}

install_jq() {
  keep_installed jq && return 0
  resolve JQ jq || return 0
  already_latest jq "$version" && return 0
  base="https://github.com/jqlang/jq/releases/download/jq-$version"
  archive=$(fetch_verified "$base/jq-$os-$arch" "$base/sha256sum.txt") || return 1
  install_binary_from "$archive" jq "$version"
}

install_node() {
  keep_installed node "$(node_floor)" && return 0
  resolve NODE node || return 0
  already_latest node "$version" && return 0
  [ "$os" != linux ] || install_packages "$(node_library_package "$(package_manager)")" || return 1
  case $os in linux) node_os=linux ;; macos) node_os=darwin ;; esac
  case $arch in amd64) node_arch=x64 ;; arm64) node_arch=arm64 ;; esac
  name="node-v$version-$node_os-$node_arch"
  base="https://nodejs.org/dist/v$version"
  archive=$(fetch_verified "$base/$name.tar.gz" "$base/SHASUMS256.txt") || return 1
  mkdir -p "$DATA_DIR" "$BIN_DIR"
  tar -xzf "$archive" -C "$DATA_DIR" || return 1
  for program in node npm npx; do ln -sfn "$DATA_DIR/$name/bin/$program" "$BIN_DIR/$program"; done
  installed "node $version$below_floor"
}

install_forge_cli() {
  case $1 in
    github)
      keep_installed gh && return 0
      resolve GH gh || return 0
      already_latest gh "$version" && return 0
      base="https://github.com/cli/cli/releases/download/v$version"
      case $os in linux) asset="gh_${version}_linux_$arch.tar.gz" ;; macos) asset="gh_${version}_macOS_$arch.zip" ;; esac
      archive=$(fetch_verified "$base/$asset" "$base/gh_${version}_checksums.txt") || return 1
      install_binary_from "$archive" gh "$version"
      ;;
    gitlab)
      keep_installed glab && return 0
      resolve GLAB glab || return 0
      already_latest glab "$version" && return 0
      base="https://gitlab.com/gitlab-org/cli/-/releases/v$version/downloads"
      case $os in linux) glab_os=linux ;; macos) glab_os=darwin ;; esac
      archive=$(fetch_verified "$base/glab_${version}_${glab_os}_$arch.tar.gz" "$base/checksums.txt") || return 1
      install_binary_from "$archive" glab "$version"
      ;;
  esac
}

install_forge_clis() {
  for forge in $(choice forges); do install_forge_cli "$forge" || fail_step "install_forge_cli $forge"; done
}

run_installer() {
  download "$1" "$WORK_DIR/installer.sh" || return 1
  shift
  env "$@" sh "$WORK_DIR/installer.sh" ${installer_args:-}
}

install_fleet() {
  below_floor=""
  if has runtime-mux && { ! chosen thurbox || has thurbox; } && keep_installed fleet "$(fleet_floor)"; then
    ! chosen thurbox || ok thurbox
    return 0
  fi
  resolve FLEET fleet || return 0
  if has runtime-mux && { ! chosen thurbox || has thurbox; } && already_latest fleet "$version"; then return 0; fi
  installer_args=--fleet-only
  ! chosen thurbox || installer_args=""
  run_installer "https://raw.githubusercontent.com/Thurbeen/thurbox/v$version/scripts/install.sh" \
    VERSION="v$version" THURBOX_NO_SERVICE=1 INSTALL_DIR="$BIN_DIR" || return 1
  installed "fleet $version$below_floor, runtime-mux, runtime-herdr$(chosen thurbox && echo ', thurbox' || true)"
}

install_herdr() {
  chosen herdr || return 0
  keep_installed hc && return 0
  run_installer "https://releases.herdr.dev/core/install.sh" \
    ${THURSTACK_HERDR_VERSION:+HC_VERSION="$THURSTACK_HERDR_VERSION"} HC_INSTALL_DIR="$BIN_DIR" || return 1
  installed "herdr-core ${THURSTACK_HERDR_VERSION:-latest}"
}

install_thurview() {
  keep_installed thurview && return 0
  resolve THURVIEW thurview || return 0
  already_latest thurview "$version" && return 0
  npm install --global --prefix "$HOME/.local" --no-fund --no-audit --loglevel=error \
    "thurview@$version" >/dev/null || return 1
  installed "thurview $version"
}

latest_release() { lookup "$GITHUB_API/Thurbeen/thurstack/releases/latest" | json_field tag_name; }

install_checkout() {
  if [ -d "$CHECKOUT/.git" ]; then
    if [ -z "$thurstack_ref$upgrade" ]; then ok "thurstack $(git -C "$CHECKOUT" rev-parse HEAD)"; return 0; fi
    git -C "$CHECKOUT" fetch --quiet --tags origin || return 1
    thurstack_ref=${thurstack_ref:-$(latest_release)}
    [ -n "$thurstack_ref" ] || { fail_step "could not read thurstack's latest release; pass --ref"; return 1; }
    if [ "$(git -C "$CHECKOUT" rev-parse HEAD)" = "$(git -C "$CHECKOUT" rev-parse "$thurstack_ref^{commit}")" ]; then
      ok "thurstack $thurstack_ref"
      return 0
    fi
    checkout_upgraded=1
  else
    mkdir -p "$DATA_DIR"
    git clone --quiet "$THURSTACK_REPOSITORY" "$CHECKOUT" || return 1
  fi
  ref=${thurstack_ref:-$(latest_release)}
  [ -n "$ref" ] || { fail_step "could not read thurstack's latest release; pass --ref"; return 1; }
  git -C "$CHECKOUT" checkout --quiet --detach "$ref" || return 1
  installed "thurstack $ref in $CHECKOUT"
}

skills_present() {
  for skill in "$CHECKOUT"/skills/*/; do
    skill=$(basename "$skill")
    [ -f "$HOME/.agents/skills/$skill/SKILL.md" ] || return 1
    case " $(choice agents) " in *" claude-code "*) [ -e "$HOME/.claude/skills/$skill" ] || return 1 ;; esac
  done
}

skills_cli_links() {
  case " $(choice agents) " in *" claude-code "*) printf 'claude-code' ;; esac
}

install_skills() {
  if [ -z "$checkout_upgraded" ] && skills_present; then ok "thurstack skills"; return 0; fi
  [ -n "$(choice agents)" ] || { note "no coding agent chosen; the skills are not linked to any"; }
  resolve SKILLS "the skills CLI" || return 0
  (cd "$HOME" && npx --yes "skills@$version" add "$CHECKOUT" --global --skill '*' \
    --agent universal $(skills_cli_links) --yes) >/dev/null || return 1
  installed "thurstack skills for $(choice agents)"
}

config_has() { grep -Eq "$1" "$FLEET_CONFIG_FILE"; }

desired_config() {
  cp "$FLEET_CONFIG_FILE" "$1"
  for forge in $(choice forges); do
    case $forge in github) host=github.com cli=gh ;; gitlab) host=gitlab.com cli=glab ;; esac
    escaped=$(printf '%s' "$host" | sed 's/\./\\./g')
    config_has "^\\[forge\\.hosts\\.\"$escaped\"\\]|^ *\"$escaped\" *=" \
      || printf '\n[forge.hosts."%s"]\nkind = "%s"\ncli = "%s"\n' "$host" "$forge" "$cli" >>"$1"
  done
  if chosen herdr && ! config_has '^\[runtimes\.herdr\]'; then
    herdr_default=""
    if ! config_has '^default *= *true'; then
      if config_has '^\[runtimes\.mux\]$'; then
        awk '{ print } $0 == "[runtimes.mux]" { print "default = true" }' "$1" >"$1.next" && mv "$1.next" "$1"
      else
        herdr_default='default = true
'
      fi
    fi
    printf '\n[runtimes.herdr]\nprogram = "runtime-herdr"\n%s\n[runtimes.herdr.places.local]\n' "$herdr_default" >>"$1"
  fi
  if ! config_has '^\[plugins\.thurstack\]'; then
    printf '\n[plugins.thurstack]\nprogram = "%s"\nargs = ["%s"]\ncwd = "%s"\ntasks = "own"\nenvFrom = [{ name = "thurstack-adapters" }]\n' \
      "$(command -v node)" "$CHECKOUT/plugin/src/plugin.ts" "$CHECKOUT" >>"$1"
  fi
}

configure_fleet() {
  has fleet || { fail_step "fleet is missing; cannot configure it"; return 0; }
  if [ -f "$FLEET_CONFIG_FILE" ]; then
    ok "Fleet config $FLEET_CONFIG_FILE"
  else
    fleet init >/dev/null || return 1
    config_created=1
    installed "Fleet config $FLEET_CONFIG_FILE (fleet init)"
  fi
  candidate="$WORK_DIR/config.toml"
  desired_config "$candidate"
  if cmp -s "$FLEET_CONFIG_FILE" "$candidate"; then
    ok "Fleet config entries: thurstack plugin$(for forge in $(choice forges); do printf ', %s' "$forge"; done)"
  else
    say "Fleet config change:"
    diff -u "$FLEET_CONFIG_FILE" "$candidate" || true
    if [ -n "$config_created" ] || [ -n "$allow_config_edit" ] || confirm "Apply this change to $FLEET_CONFIG_FILE?"; then
      cp "$candidate" "$FLEET_CONFIG_FILE"
      config_changed=1
      installed "Fleet config entries"
    else
      fail_step "Fleet config left as it was; answer yes, or run setup again with --edit-config"
      return 0
    fi
  fi
  if fleet get EnvProvider thurstack-adapters >/dev/null 2>&1; then
    ok "EnvProvider thurstack-adapters"
  else
    printf '%s' '{"apiVersion": "fleet/v1alpha1", "kind": "EnvProvider", "metadata": {"name": "thurstack-adapters"}, "spec": {"data": {}}}' \
      | fleet apply -f - >/dev/null || return 1
    installed "EnvProvider thurstack-adapters"
  fi
}

forge_logins() {
  for forge in $(choice forges); do
    case $forge in github) cli=gh ;; gitlab) cli=glab ;; esac
    has "$cli" || continue
    if "$cli" auth status >/dev/null 2>&1; then
      ok "logged in to $forge"
    elif interactive; then
      "$cli" auth login <"$TTY" || note "$forge login did not finish: run '$cli auth login'"
    else
      note "not logged in to $forge: run '$cli auth login'"
    fi
  done
}

fleet_service() {
  chosen service && has fleet || return 0
  if fleet service status >/dev/null 2>&1; then
    if [ -n "$config_changed" ]; then fleet service restart >/dev/null && say "restarted  fleet up, to read the new config"
    else ok "fleet up user service"; fi
  elif service_supported; then
    fleet service install --now >/dev/null || return 1
    installed "fleet up user service"
  else
    note "no user service manager here (systemd user session or launchd); run 'fleet up' yourself"
  fi
}

find_vega() {
  tasks=$(fleet list tasks --json 2>/dev/null) || return 0
  printf '%s' "$tasks" | jq -r -f "$SCRIPT_DIR/vega-task.jq" 2>/dev/null || true
}

install_vega() {
  chosen vega && has fleet || return 0
  found=$(find_vega)
  case $found in
    "task "*) ok "VEGA, the Task ${found#task }"; return 0 ;;
    none) ;;
    *)
      note "VEGA not installed: could not tell whether one already runs here; look with 'fleet list tasks'"
      return 0
      ;;
  esac
  if [ ! -d "$DATA_DIR/vega/.git" ]; then
    git clone --quiet https://github.com/Thurbeen/vega "$DATA_DIR/vega" || return 1
    git -C "$DATA_DIR/vega" checkout --quiet --detach "$VEGA_COMMIT" || return 1
  fi
  (cd "$DATA_DIR/vega" && ./install.sh) || return 1
  installed "VEGA"
}

doctor() {
  has fleet || return 1
  say "fleet doctor:"
  fleet doctor
}

parse_arguments() {
  while [ $# -gt 0 ]; do
    case $1 in
      -y | --yes) assume_yes=1 ;;
      --sudo) allow_sudo=1 ;;
      --edit-config) allow_config_edit=1 ;;
      --upgrade) upgrade=1 ;;
      --agents | --forges | --ref)
        [ $# -ge 2 ] || die 2 "$1 needs a value"
        case $1 in --ref) thurstack_ref=$2 ;; *) eval "flag_${1#--}=\$2" ;; esac
        shift
        ;;
      --thurbox | --herdr | --service | --vega) eval "flag_${1#--}=true" ;;
      --no-thurbox | --no-herdr | --no-service | --no-vega) eval "flag_${1#--no-}=false" ;;
      -h | --help) usage; exit 0 ;;
      *) die 2 "unknown option '$1'; see --help" ;;
    esac
    shift
  done
}

main() {
  parse_arguments "$@"
  platform
  WORK_DIR=$(mktemp -d)
  resolve_choices
  system_packages || fail_step system_packages
  has git && has curl || die 1 "setup needs git and curl, and could not install them; install them, then run setup again"
  for step in install_checkout install_jq install_node install_forge_clis \
    install_fleet install_herdr install_thurview install_skills configure_fleet forge_logins \
    fleet_service install_vega; do
    "$step" || fail_step "$step"
  done
  case ":$ORIGINAL_PATH:" in *":$BIN_DIR:"*) ;; *) note "add $BIN_DIR to your PATH" ;; esac
  doctor_status=0
  doctor || doctor_status=$?
  [ -z "$notes" ] || say "To finish by hand:$notes"
  [ -z "$failed" ] || die 1 "some steps failed; fix them and run setup again"
  [ "$doctor_status" -eq 0 ] || die 1 "fleet doctor reported a failure"
  say "thurstack is set up. Answers: $ANSWERS_FILE"
}

main "$@"
