# 012-source-modules: register a component by its source

This feature specifies **registering a UI component by pointing at
its source** — a repository on GitHub, for example — instead of
publishing a packed archive to a registry by hand. **The model is the
Go module system**: the design to copy, piece by piece —

- **the path names the source**: a component's name is where its
  source lives, as `github.com/acme/forms-ui/datepicker`, so there is
  no separate namespace to administer;
- **a version is a tag**: semver tags on the source repository name
  the versions, and a pseudo-version names an untagged commit;
- **a checksum pins the bytes**: the registry records the hash of
  each version it has seen, as the `go.sum` line does, so a tag that
  moves is caught, not served;
- **a proxy caches the fetch**: the registry fetches the source,
  builds the component, and serves the result from its store — the
  module-proxy role — so a build is one-time and a source outage does
  not break a resolve.

**The open questions to settle when it starts**: who builds — the
registry builds from source (a toolchain on the server), or the
source ships a built artifact the registry verifies; what of the
checksum database role is one registry's and what needs a shared log;
and how a binding names a source version against today's immutable
version records.

**Status.** Reserved 2026-11-27, as a stub, from the note of the same
day. Not started, and not scheduled: the implementation order is 005,
then 009, then the host repository's embedding work; this feature
follows on demand. It builds on 005's store interface and is likely
to lean on [007](../007-registry-service/prd.md) as the service that
hosts it.
