# check-versions

**Rule.** Never guess a version. Read it from the package registry, the lockfile or the release
page, and pin the latest stable release.

**Why.** A version from memory is often outdated or invented. A wrong pin either fails to
install or silently brings old bugs.

**Check.**

- Every version the change adds or bumps was looked up during the change, and the source is
  known.
- Pins are exact, not ranges, unless the repository's own rule says otherwise.
- Pre-releases are used only when the need requires them, and the report says so.
