#!/bin/sh
# shellcheck disable=SC2086,SC2046
set -eu

FLEET_VERSION=v3.31.12
HERDR_CORE_VERSION=0.1.22
NODE_VERSION=v26.13.1
NODE_MINIMUM=22.20
GH_VERSION=2.106.0
GLAB_VERSION=1.133.0
JQ_VERSION=1.8.2
THURVIEW_VERSION=0.43.1
SKILLS_CLI_VERSION=1.9.1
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

ORIGINAL_PATH=$PATH
PATH="$BIN_DIR:$PATH"
export PATH DEBIAN_FRONTEND=noninteractive DISABLE_TELEMETRY=1 DO_NOT_TRACK=1

assume_yes=""
allow_sudo=""
allow_config_edit=""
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
missing and is safe to run again.

  --yes, -y              take the recommended answers, ask nothing
  --agents LIST          coding agents to install the skills for, comma separated:
                         $(echo "$KNOWN_AGENTS" | tr ' ' ',')
  --forges LIST          forge CLIs to install and log in to: github,gitlab or none
  --thurbox, --no-thurbox  install thurbox, the terminal interface for Fleet
  --herdr, --no-herdr    install herdr-core and add Fleet's herdr runtime
  --service, --no-service  run fleet up as a user service
  --vega, --no-vega      install VEGA, the dispatcher session
  --ref REF              thurstack release or commit to install (default: the latest release)
  --sudo                 allow sudo for the system packages without asking
  --edit-config          allow changes to an existing Fleet config without asking

Answers are kept in $ANSWERS_FILE; a re-run does not ask again.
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
  archive=$1 program=$2
  unpacked="$WORK_DIR/unpacked-$program"
  mkdir -p "$unpacked" "$BIN_DIR"
  case $archive in
    *.zip) unzip -q -o "$archive" -d "$unpacked" ;;
    *.tar.gz) tar -xzf "$archive" -C "$unpacked" ;;
    *) cp "$archive" "$unpacked/$program" ;;
  esac || return 1
  binary=$(find "$unpacked" -name "$program" -type f | head -n 1)
  [ -n "$binary" ] && cp "$binary" "$BIN_DIR/$program" && chmod 755 "$BIN_DIR/$program" || return 1
  installed "$program"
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

node_ready() { has node && version_at_least "$(node --version)" "$NODE_MINIMUM"; }

node_library_package() {
  [ "$os" = linux ] && ! node_ready || return 0
  ldconfig -p 2>/dev/null | grep -q 'libatomic\.so\.1' && return 0
  case $1 in
    apt-get | zypper) echo libatomic1 ;;
    dnf | apk) echo libatomic ;;
  esac
}

system_packages() {
  missing=""
  for tool in git tmux curl; do
    if has "$tool"; then ok "$tool"; else missing="$missing $tool"; fi
  done
  manager=$(package_manager) || manager=""
  library=$(node_library_package "$manager")
  [ -n "$missing$library" ] || return 0
  [ -n "$manager" ] || { fail_step "install$missing; no package manager found"; return 0; }
  command="$(install_command "$manager")$missing${library:+ $library}"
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
  for tool in $missing; do
    if has "$tool"; then installed "$tool"; else fail_step "$tool is still missing after $manager"; fi
  done
  [ -z "$library" ] || installed "$library, which the Node.js release needs"
}

install_jq() {
  if has jq; then ok jq; return 0; fi
  base="https://github.com/jqlang/jq/releases/download/jq-$JQ_VERSION"
  archive=$(fetch_verified "$base/jq-$os-$arch" "$base/sha256sum.txt") || return 1
  install_binary_from "$archive" jq
}

version_at_least() {
  have=${1#v}
  have_major=${have%%.*} have_minor=${have#*.}
  have_minor=${have_minor%%.*}
  want_major=${2%%.*} want_minor=${2#*.}
  [ "$have_major" -gt "$want_major" ] || { [ "$have_major" -eq "$want_major" ] && [ "$have_minor" -ge "$want_minor" ]; }
}

install_node() {
  if node_ready; then ok "node"; return 0; fi
  case $os in linux) node_os=linux ;; macos) node_os=darwin ;; esac
  case $arch in amd64) node_arch=x64 ;; arm64) node_arch=arm64 ;; esac
  name="node-$NODE_VERSION-$node_os-$node_arch"
  base="https://nodejs.org/dist/$NODE_VERSION"
  archive=$(fetch_verified "$base/$name.tar.gz" "$base/SHASUMS256.txt") || return 1
  mkdir -p "$DATA_DIR" "$BIN_DIR"
  tar -xzf "$archive" -C "$DATA_DIR" || return 1
  for program in node npm npx; do ln -sfn "$DATA_DIR/$name/bin/$program" "$BIN_DIR/$program"; done
  installed "node $NODE_VERSION"
}

install_forge_cli() {
  case $1 in
    github)
      has gh && { ok gh; return 0; }
      base="https://github.com/cli/cli/releases/download/v$GH_VERSION"
      case $os in linux) asset="gh_${GH_VERSION}_linux_$arch.tar.gz" ;; macos) asset="gh_${GH_VERSION}_macOS_$arch.zip" ;; esac
      archive=$(fetch_verified "$base/$asset" "$base/gh_${GH_VERSION}_checksums.txt") || return 1
      install_binary_from "$archive" gh
      ;;
    gitlab)
      has glab && { ok glab; return 0; }
      base="https://gitlab.com/gitlab-org/cli/-/releases/v$GLAB_VERSION/downloads"
      case $os in linux) glab_os=linux ;; macos) glab_os=darwin ;; esac
      archive=$(fetch_verified "$base/glab_${GLAB_VERSION}_${glab_os}_$arch.tar.gz" "$base/checksums.txt") || return 1
      install_binary_from "$archive" glab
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
  fleet_ready=""
  has fleet && fleet --version | grep -q ' 3\.' && has runtime-mux && fleet_ready=1
  if [ -n "$fleet_ready" ] && { ! chosen thurbox || has thurbox; }; then
    ok "fleet $(fleet --version | cut -d' ' -f2)"
    ! chosen thurbox || ok thurbox
    return 0
  fi
  installer_args=--fleet-only
  ! chosen thurbox || installer_args=""
  run_installer "https://raw.githubusercontent.com/Thurbeen/thurbox/$FLEET_VERSION/scripts/install.sh" \
    VERSION="$FLEET_VERSION" THURBOX_NO_SERVICE=1 INSTALL_DIR="$BIN_DIR" || return 1
  installed "fleet $FLEET_VERSION, runtime-mux, runtime-herdr$(chosen thurbox && echo ', thurbox' || true)"
}

install_herdr() {
  chosen herdr || return 0
  if has hc; then ok "herdr-core"; return 0; fi
  run_installer "https://releases.herdr.dev/core/install.sh" \
    HC_VERSION="$HERDR_CORE_VERSION" HC_INSTALL_DIR="$BIN_DIR" || return 1
  installed "herdr-core $HERDR_CORE_VERSION"
}

install_thurview() {
  if has thurview; then ok thurview; return 0; fi
  npm install --global --prefix "$HOME/.local" --no-fund --no-audit --loglevel=error \
    "thurview@$THURVIEW_VERSION" >/dev/null || return 1
  installed "thurview $THURVIEW_VERSION"
}

latest_release() {
  curl -fsSL https://api.github.com/repos/Thurbeen/thurstack/releases/latest \
    | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1
}

install_checkout() {
  if [ -d "$CHECKOUT/.git" ]; then
    if [ -z "$thurstack_ref" ]; then ok "thurstack $(git -C "$CHECKOUT" rev-parse HEAD)"; return 0; fi
    git -C "$CHECKOUT" fetch --quiet --tags origin || return 1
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
  (cd "$HOME" && npx --yes "skills@$SKILLS_CLI_VERSION" add "$CHECKOUT" --global --skill '*' \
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

install_vega() {
  chosen vega && has fleet || return 0
  if fleet get Task vega >/dev/null 2>&1; then ok "VEGA"; return 0; fi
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
  for step in system_packages install_jq install_node install_forge_clis install_fleet \
    install_herdr install_thurview install_checkout install_skills configure_fleet forge_logins \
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
