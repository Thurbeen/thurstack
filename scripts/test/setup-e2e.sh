#!/usr/bin/env bash
set -euo pipefail

scenario=$1
shift
setup="$(cd "$(dirname "$0")/../../skills/setup/scripts" && pwd)/setup.sh"
config_home=${XDG_CONFIG_HOME:-$HOME/.config}
fleet_config=$config_home/fleet/config.toml
answers=$config_home/thurstack/setup.toml
log=$(mktemp)
export PATH="$HOME/.local/bin:$PATH"

fail() {
  echo "setup-e2e $scenario: $*" >&2
  exit 1
}

run_setup() {
  sh "$setup" "$@" </dev/null 2>&1 | tee "$log"
}

state() {
  cat "$fleet_config" "$answers"
  ls -l "$HOME/.local/bin" "$HOME/.agents/skills"
}

expect_working_thurstack() {
  for program in git tmux jq node gh fleet runtime-mux thurview; do
    command -v "$program" >/dev/null || fail "$program is not on PATH"
  done
  [ -f "$HOME/.agents/skills/thurstack/SKILL.md" ] || fail "the thurstack skill is not installed"
  [ -f "$HOME/.agents/skills/setup/SKILL.md" ] || fail "the setup skill is not installed"
  [ -x "$HOME/.agents/skills/setup/scripts/setup.sh" ] || fail "the setup skill has no executable setup.sh"
  grep -qx '\[plugins.thurstack\]' "$fleet_config" || fail "the plugin is not registered"
  fleet list plugins --json | jq -e '.[] | select(.name == "thurstack" and .available)' >/dev/null \
    || fail "Fleet does not list the thurstack plugin as available"
  fleet get EnvProvider thurstack-adapters >/dev/null || fail "no thurstack-adapters EnvProvider"
}

case $scenario in
  fresh)
    run_setup --yes "$@"
    expect_working_thurstack
    for answer in agents forges thurbox herdr service vega; do
      grep -q "^$answer = " "$answers" || fail "$answer is not recorded in $answers"
    done
    ;;
  rerun)
    before=$(state)
    run_setup "$@"
    ! grep -E 'installed|Press Enter' "$log" || fail "the re-run installed or asked something"
    [ "$(state)" = "$before" ] || fail "the re-run changed the machine"
    ;;
  partial)
    present=$1
    shift
    run_setup --yes "$@"
    expect_working_thurstack
    for program in $present; do
      grep -Eq "^ok +$program" "$log" || fail "$program was present but setup did not keep it"
      ! grep -Eq "^installed +$program" "$log" || fail "$program was present but setup installed it again"
    done
    grep -Eq '^installed +node' "$log" || fail "node was missing but setup did not install it"
    ;;
  *) fail "unknown scenario; use fresh, rerun or partial" ;;
esac
echo "setup-e2e $scenario: passed"
