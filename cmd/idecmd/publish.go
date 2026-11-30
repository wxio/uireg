// POST /v1/drafts/{id}/publish: the page's door from the draft store
// to the immutable store — 002 sections 4 and 5, at the service
// altitude of 010 prd section 2. Publishing is one explicit operation,
// apart from the edit loop, and it goes out through the service's
// registry client: the page never holds the release right (010 prd
// section 4). The agent surface's door, POST /v1/drafts/{id}/release,
// shares releaseDraft below and adds the `--allow-release` gate;
// agent.go holds it.
//
// The draft's directory is a component directory, so go/pack packs it
// unchanged: uireg.json, dist/ (the last build this service wrote),
// and adl/. The route posts the tarball to the registry's existing
// POST /v1/publish, then binds the bare key of every type the
// manifest renders, with the range ^<major>.0.0 — the same two calls
// `uireg publish` makes, so the CLI and the builder are one protocol
// (002 section 5).
package idecmd

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/adl-lang/adl-go/adl/gojson"

	"github.com/wxio/uireg/registry/adl/uireg"
	"github.com/wxio/uireg/registry/client"
	"github.com/wxio/uireg/registry/keys"
	"github.com/wxio/uireg/registry/pack"
	"github.com/wxio/uireg/registry"
)

// draftPublishRequest is the route's body, and an empty body is the
// default of every field. NoBind is `uireg publish --no-bind`: post
// the package and write no binding.
type draftPublishRequest struct {
	NoBind bool `json:"noBind"`
}

// serveDraftPublish answers POST /v1/drafts/{id}/publish: the page's
// own door, which a person triggers with the publish button. The
// agent surface's door is POST /v1/drafts/{id}/release in agent.go —
// same work, behind `--allow-release` (003's publish-rights decision).
func (s *site) serveDraftPublish(w http.ResponseWriter, r *http.Request) {
	var (
		id  string
		ok  bool
		err error
	)
	if id, ok = s.draftID(w, r); !ok {
		return
	}
	if _, err = s.drafts.readMeta(id); err != nil {
		s.draftErr(w, r, id, err)
		return
	}
	s.releaseDraft(w, r, id)
}

// releaseDraft packs one draft, publishes it, and binds the bare key
// per rendered type — the work behind both doors. A draft the pack
// refuses — no built module, a manifest the registry would refuse —
// is a 400 with pack's own sentence. A registry that refuses the
// publish answers through: its status, its reason. A registry that
// does not answer is a 502, as the bindings proxy answers one.
func (s *site) releaseDraft(w http.ResponseWriter, r *http.Request, id string) {
	var (
		req  draftPublishRequest
		p    pack.Package
		m    uireg.Manifest
		bs   []uireg.Binding
		tgz  []byte
		body []byte
		err  error
	)
	r.Body = http.MaxBytesReader(w, r.Body, draftMaxBytes)
	if body, err = io.ReadAll(r.Body); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("reading the body: %w", err))
		return
	}
	if len(body) > 0 {
		if err = json.Unmarshal(body, &req); err != nil {
			s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the body is not a publish request: %w", err))
			return
		}
	}
	// The pack reads the draft's directory; the lock keeps a write
	// from replacing the set under it.
	s.drafts.mu.Lock()
	p, err = pack.Build(s.drafts.dir(id))
	s.drafts.mu.Unlock()
	if err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the draft %q does not pack: %w", id, err))
		return
	}
	if tgz, err = p.Tar(); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	if m, err = s.client.Publish(tgz); err != nil {
		s.failUpstream(w, r, err)
		return
	}
	if !req.NoBind {
		bs = bareBindings(m)
		for _, b := range bs {
			if err = s.client.Bind(b); err != nil {
				s.failUpstream(w, r, err)
				return
			}
		}
	}
	s.writeDraftPublish(w, r, m, bs)
}

// failUpstream answers a registry's refusal with the registry's own
// status and sentence, and a registry that did not answer as a 502.
func (s *site) failUpstream(w http.ResponseWriter, r *http.Request, err error) {
	var refusal *client.StatusError
	if errors.As(err, &refusal) {
		s.fail(w, r, refusal.Status, err)
		return
	}
	s.fail(w, r, http.StatusBadGateway, err)
}

// bareBindings is the bare binding of each type the manifest renders,
// with the range ^<major>.0.0 — `uireg publish`'s rule, prd section 9
// of the spike: a published version with no binding reaches nobody.
func bareBindings(m uireg.Manifest) []uireg.Binding {
	var out = make([]uireg.Binding, 0, len(m.Renders))
	for _, t := range m.Renders {
		out = append(out, registry.BindingOf(
			keys.Bare(t),
			m.Name,
			"^"+majorOf(m.Version)+".0.0",
		))
	}
	return out
}

// majorOf is a version's first part. The version went through the
// registry's check in the pack, so it has three parts here.
func majorOf(version string) string {
	var parts = strings.SplitN(version, ".", 2)
	return parts[0]
}

// writeDraftPublish answers what the publish did: the manifest the
// registry kept, and the bindings written. Each member is the ADL
// JSON of its own type, through the generated codec, so the route
// answers no second encoding of either — `uireg publish --json`'s
// shape.
func (s *site) writeDraftPublish(w http.ResponseWriter, r *http.Request, m uireg.Manifest, bs []uireg.Binding) {
	var (
		out  = map[string]json.RawMessage{}
		data []byte
		err  error
	)
	if bs == nil {
		bs = []uireg.Binding{}
	}
	if data, err = gojson.Marshal(&m, uireg.Encode_Manifest); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	out["manifest"] = data
	if data, err = gojson.Marshal(&bs, encodeBindings); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	out["bindings"] = data
	s.writeDraftJSON(w, r, http.StatusOK, out)
}
