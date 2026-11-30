// GET /v1/scaffold.json: the blank door of 002 section 2. It answers
// the scaffold's editable four — the source, its styles, the sample
// ADL and the manifest — rendered server-side by the same templates
// `uireg new` writes, so the builder's blank component and the CLI's
// are one sample. The page puts the set straight into its virtual
// file set.
//
// The route renders into memory and writes nothing: the draft store
// is phase 4's, and a blank that is never edited should cost nothing.
package idecmd

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/wxio/uireg/registry/scaffold"
)

// scaffoldPath is the blank door's route.
const scaffoldPath = "/v1/scaffold.json"

// defaultScaffoldName is the component the blank door scaffolds when
// the page names none. It is a placeholder on purpose, as the host
// package is: the person renames it in the manifest pane.
const defaultScaffoldName = "ui_sample.Sample"

// scaffoldResponse is the route's answer: the file set the page edits,
// and the name it was rendered for.
type scaffoldResponse struct {
	// Name is the component's name, so the page can say what it opened.
	Name string `json:"name"`
	// Files is the editable four, a clean slash path to its text.
	Files map[string]string `json:"files"`
}

// serveScaffold answers the blank door. `?name=` renders another
// component name; a name the registry would refuse is a 400 with the
// store's own sentence, so the door and `uireg new` refuse alike.
func (s *site) serveScaffold(w http.ResponseWriter, r *http.Request) {
	var (
		name  = r.URL.Query().Get("name")
		p     scaffold.Params
		files map[string]string
		data  []byte
		err   error
	)
	if name == "" {
		name = defaultScaffoldName
	}
	if p, err = scaffold.NewParams(name, "", "", s.hostPackage); err != nil {
		s.fail(w, r, http.StatusBadRequest, fmt.Errorf("the name %q: %w", name, err))
		return
	}
	if files, err = scaffold.Sample(p); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	if data, err = json.Marshal(scaffoldResponse{
		Name:  name,
		Files: files,
	}); err != nil {
		s.fail(w, r, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}
