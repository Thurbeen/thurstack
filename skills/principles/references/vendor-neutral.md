# vendor-neutral

**Rule.** Name the port, not the vendor: "the forge", "the tracker", "the paging system", "the
harness". Vendor names live only in adapter documents and adapter code.

**Why.** The same skills must run in any environment. A vendor name in a skill ties it to one
setup and silently breaks the others.

**Check.**

- The vocabulary check in CI passes.
- An action that differs per vendor is described by what it does, with the per-vendor command in
  an adapter reference.
- `fleet` and `git` are allowed: they are the platform, not a vendor choice.
